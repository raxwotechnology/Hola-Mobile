import * as ordersService from './orders.service.js';
import { resolveBranch } from '../pos/utils/branch.js';
import { badRequest } from '../../core/errors.js';

export async function createOrder(req, res) {
  const branch = await resolveBranch(req);
  var idempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey;

  const order = await ordersService.createOrder({
    tenantId: req.auth.tenantId,
    branchId: branch._id,
    userId: req.auth.userId,
    ...req.body,
    idempotencyKey,
  });

  res.status(201).json({
    success: true,
    message: 'Sales order created successfully',
    data: order,
  });
}

export async function listOrders(req, res) {
  const { branchId, status, customerId, source, page, limit } = req.query;

  const result = await ordersService.listOrders({
    tenantId: req.auth.tenantId,
    branchId: branchId || undefined,
    status: status || undefined,
    customerId: customerId || undefined,
    source: source || undefined,
    page: Number(page) || 1,
    limit: Number(limit) || 20,
  });

  res.json({ success: true, ...result });
}

export async function getOrder(req, res) {
  const order = await ordersService.getOrderById({
    tenantId: req.auth.tenantId,
    orderId: req.params.id,
  });
  res.json({ success: true, data: order });
}

export async function transitionOrder(req, res) {
  const { status, reason } = req.body;
  if (!status) throw badRequest('Target status is required', 'MISSING_STATUS');

  const order = await ordersService.transitionOrderStatus({
    tenantId: req.auth.tenantId,
    orderId: req.params.id,
    status,
    actorId: req.auth.userId,
    cancellationReason: reason,
  });

  res.json({ success: true, message: `Order transitioned to ${status}`, data: order });
}

export async function convertFromQuotation(req, res) {
  const branch = await resolveBranch(req);
  console.log('DEBUG', branch);
  const { quotationId } = req.body;
  if (!quotationId) throw badRequest('Quotation ID is required', 'MISSING_QUOTATION_ID');

  const order = await ordersService.convertQuotationToOrder({
    tenantId: req.auth.tenantId,
    quotationId,
    branchId: branch._id,
    actorId: req.auth.userId,
  });

  res.status(201).json({
    success: true,
    message: 'Quotation successfully converted to Sales Order',
    data: order,
  });
}

export async function invoiceOrder(req, res) {
  const { payments = [] } = req.body;

  const result = await ordersService.createInvoiceFromOrder({
    tenantId: req.auth.tenantId,
    orderId: req.params.id,
    actorId: req.auth.userId,
    payments,
  });

  res.status(201).json({
    success: true,
    message: 'Order invoiced successfully',
    data: result,
  });
}
