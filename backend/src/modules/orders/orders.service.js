import SalesOrder from './models/SalesOrder.model.js';
import Quotation from '../pos/models/Quotation.model.js';
import PosInvoice from '../pos/models/Invoice.model.js';
import DeliveryJob from '../delivery/models/DeliveryJob.model.js';
import { calculateOrderPricing } from '../pos/services/pricingEngine.service.js';
import * as stockAdapter from '../pos/adapters/stock.adapter.js';
import * as ledgerService from '../pos/services/ledger.service.js';
import { round, add } from '../pos/money.js';
import { badRequest, notFound, conflict } from '../../core/errors.js';

export async function createOrder({
  tenantId,
  branchId,
  userId,
  customerId = null,
  customerSnapshot = {},
  lines = [],
  deliveryType = 'store_pickup',
  deliveryAddress = {},
  bogoRule = null,
  voucherAmountCents = 0,
  taxTiers = [],
  fees = [],
  notes = '',
  idempotencyKey = null,
  session = null,
}) {
  if (!lines || lines.length === 0) {
    throw badRequest('Order must contain at least one line item', 'EMPTY_ORDER');
  }

  if (idempotencyKey) {
    const existing = await SalesOrder.findOne({ tenantId, idempotencyKey }).session(session);
    if (existing) return existing;
  }

  // 1. Calculate pricing through the verified Pricing Engine
  const pricing = calculateOrderPricing({
    lines,
    bogoRule,
    voucherAmountCents,
    taxTiers,
    fees,
  });

  // 2. Generate unique order number (e.g. SO-xxxx)
  const orderCount = await SalesOrder.countDocuments({ tenantId }).session(session);
  const orderNumber = `SO-${String(orderCount + 1).padStart(5, '0')}`;

  const order = new SalesOrder({
    tenantId,
    branchId,
    orderNumber,
    source: 'pos',
    status: 'confirmed',
    paymentStatus: 'unpaid',
    customerId,
    customerSnapshot: {
      name: customerSnapshot.name || 'Customer',
      phone: customerSnapshot.phone || '',
      email: customerSnapshot.email || '',
      address: customerSnapshot.address || '',
    },
    lines: pricing.lines,
    subtotalCents: pricing.subtotalCents,
    discountCents: pricing.totalDiscountCents,
    taxCents: pricing.totalTaxCents,
    feeCents: pricing.totalFeesCents,
    grandTotalCents: pricing.grandTotalCents,
    deliveryType,
    deliveryAddress,
    salespersonId: userId,
    notes,
    idempotencyKey,
  });

  await order.save({ session });

  // 3. If delivery is requested, automatically spawn DeliveryJob
  if (deliveryType === 'courier' || deliveryType === 'in_house_delivery') {
    const jobCount = await DeliveryJob.countDocuments({ tenantId }).session(session);
    const jobCode = `DJ-${String(jobCount + 1).padStart(5, '0')}`;

    const deliveryJob = new DeliveryJob({
      tenantId,
      branchId,
      orderId: order._id,
      jobCode,
      status: 'pending',
      codAmountCents: order.paymentStatus === 'unpaid' ? order.grandTotalCents : 0,
      recipientName: order.customerSnapshot.name,
      recipientPhone: order.customerSnapshot.phone || '0770000000',
      destinationAddress: deliveryAddress.street
        ? `${deliveryAddress.street}, ${deliveryAddress.city || ''}`
        : 'Customer Address',
      notes: notes || 'Delivery from order ' + order.orderNumber,
      history: [{ status: 'pending', updatedBy: userId, note: 'Order created' }],
    });

    await deliveryJob.save({ session });
    order.deliveryJobId = deliveryJob._id;
    await order.save({ session });
  }

  return order;
}

export async function listOrders({
  tenantId,
  branchId = null,
  status = null,
  customerId = null,
  source = null,
  page = 1,
  limit = 20,
}) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (status) query.status = status;
  if (customerId) query.customerId = customerId;
  if (source) query.source = source;

  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    SalesOrder.find(query)
      .populate('branchId', 'name')
      .populate('customerId', 'name phone')
      .populate('deliveryJobId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    SalesOrder.countDocuments(query),
  ]);

  return { items, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function getOrderById({ tenantId, orderId }) {
  const order = await SalesOrder.findOne({ _id: orderId, tenantId })
    .populate('branchId', 'name')
    .populate('customerId', 'name phone email')
    .populate('invoiceId')
    .populate('deliveryJobId');

  if (!order) throw notFound('Sales order not found', 'ORDER_NOT_FOUND');
  return order;
}

export async function transitionOrderStatus({
  tenantId,
  orderId,
  status,
  actorId,
  cancellationReason = null,
  session = null,
}) {
  const order = await SalesOrder.findOne({ _id: orderId, tenantId }).session(session);
  if (!order) throw notFound('Sales order not found', 'ORDER_NOT_FOUND');

  const validTransitions = {
    draft: ['confirmed', 'cancelled'],
    confirmed: ['allocated', 'dispatched', 'delivered', 'completed', 'cancelled'],
    allocated: ['dispatched', 'delivered', 'completed', 'cancelled'],
    dispatched: ['delivered', 'returned', 'cancelled'],
    delivered: ['completed', 'returned'],
    completed: ['returned'],
    cancelled: [],
    returned: [],
  };

  const allowed = validTransitions[order.status] || [];
  if (!allowed.includes(status)) {
    throw conflict(`Cannot transition order from '${order.status}' to '${status}'`, 'INVALID_STATUS_TRANSITION');
  }

  order.status = status;
  if (status == 'cancelled') {
    order.cancellationReason = cancellationReason || 'Cancelled by operator';
    order.cancelledAt = new Date();
  }

  await order.save({ session });
  return order;
}

export async function convertQuotationToOrder({ tenantId, quotationId, branchId, actorId, session = null }) {
  const quotation = await Quotation.findOne({ _id: quotationId, tenantId }).session(session);
  if (!quotation) throw badRequest('Quotation not found', 'QUOTATION_NOT_FOUND');

  if (quotation.status !== 'active') {
    throw badRequest(`Cannot convert quotation in status: ${quotation.status}`, 'INACTIVE_QUOTATION');
  }

  const orderLines = quotation.lines.map((line, idx) => ({
    productId: line.productId || null,
    name: line.name || `Quotation Item ${idx + 1}`,
    barcode: line.barcode || '',
    qty: line.qty || 1,
    unitPriceCents: line.unitPriceCents || 0,
    costPriceCents: line.costPriceCents || 0,
    discountCents: line.discountCents || 0,
    taxCents: line.taxCents || 0,
    lineTotalCents: line.lineTotalCents || line.grossCents || 0,
  }));

  const order = await createOrder({
    tenantId,
    branchId: branchId || quotation.branchId,
    userId: actorId,
    customerId: quotation.customerId,
    customerSnapshot: quotation.customerSnapshot || {},
    lines: orderLines,
    notes: `Converted from Quotation ${quotation.quoteNumber}`,
    session,
  });

  quotation.status = 'converted';
  await quotation.save({ session });

  return order;
}

export async function createInvoiceFromOrder({
  tenantId,
  orderId,
  actorId,
  payments = [],
  session = null,
}) {
  const order = await SalesOrder.findOne({ _id: orderId, tenantId }).session(session);
  if (!order) throw notFound('Sales order not found', 'ORDER_NOT_FOUND');

  if (order.invoiceId) {
    throw conflict('Order has already been invoiced', 'ORDER_ALREADY_INVOICED');
  }

  const invCount = await PosInvoice.countDocuments({ tenantId }).session(session);
  const invoiceNumber = `INV-SO-${String(invCount + 1).padStart(5, '0')}`;

  const totalPaidCents = payments.reduce((sum, p) => sum + round(p.amountCents || 0), 0);
  const isFullyPaid = totalPaidCents >= order.grandTotalCents;

  const invoice = new PosInvoice({
    tenantId,
    branchId: order.branchId,
    invoiceNumber,
    customerId: order.customerId,
    customerSnapshot: {
      name: order.customerSnapshot.name,
      phone: order.customerSnapshot.phone,
      email: order.customerSnapshot.email,
    },
    salespersonId: actorId,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    taxCents: order.taxCents,
    grandTotalCents: order.grandTotalCents,
    totalPaidCents,
    paymentStatus: isFullyPaid ? 'paid' : totalPaidCents > 0 ? 'partially_paid' : 'unpaid',
    lines: order.lines.map((l) => ({
      productId: l.productId,
      name: l.name,
      barcode: l.barcode,
      imei: l.imei,
      qty: l.qty,
      unitPriceCents: l.unitPriceCents,
      costPriceCents: l.costPriceCents,
      grossCents: Math.round(l.unitPriceCents * l.qty),
      discountCents: l.discountCents,
      netCents: l.netCents,
      taxCents: l.taxCents,
      lineTotalCents: l.lineTotalCents,
    })),
    notes: `Invoice generated for ${order.orderNumber}`,
  });

  await invoice.save({ session });

  order.invoiceId = invoice._id;
  order.paymentStatus = invoice.paymentStatus;
  order.save({ session });

  return { order, invoice };
}
