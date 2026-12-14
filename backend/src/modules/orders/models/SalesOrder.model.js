import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const orderLineSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: { type: String, required: true, trim: true },
    barcode: { type: String, default: '', trim: true },
    imei: { type: String, default: null, trim: true },
    qty: { type: Number, required: true, min: 1, default: 1 },
    unitPriceCents: { type: Number, required: true, min: 0 },
    costPriceCents: { type: Number, default: 0, min: 0 },
    discountCents: { type: Number, default: 0, min: 0 },
    netCents: { type: Number, required: true, min: 0 },
    taxCents: { type: Number, default: 0, min: 0 },
    lineTotalCents: { type: Number, required: true, min: 0 },
  },
  { _id: true }
);

const salesOrderSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    orderNumber: { type: String, required: true, trim: true },
    source: {
      type: String,
      enum: ['pos', 'web', 'wholesale', 'quotation'],
      default: 'pos',
      index: false,
    },
    status: {
      type: String,
      enum: ['draft', 'confirmed', 'allocated', 'dispatched', 'delivered', 'completed', 'cancelled', 'returned'],
      default: 'confirmed',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partially_paid', 'paid', 'refunded'],
      default: 'unpaid',
      index: true,
    },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerSnapshot: {
      name: { type: String, default: 'Customer' },
      phone: { type: String, default: '' },
      email: { type: String, default: '' },
      address: { type: String, default: '' },
    },
    lines: {
      type: [orderLineSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, 'An order must have at least one line'],
    },
    subtotalCents: { type: Number, required: true, min: 0 },
    discountCents: { type: Number, default: 0, min: 0 },
    taxCents: { type: Number, default: 0, min: 0 },
    feeCents: { type: Number, default: 0, min: 0 },
    grandTotalCents: { type: Number, required: true, min: 0 },
    deliveryType: {
      type: String,
      enum: ['store_pickup', 'courier', 'in_house_delivery'],
      default: 'store_pickup',
    },
    deliveryAddress: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      notes: { type: String, default: '' },
    },
    deliveryJobId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryJob', default: null },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', default: null },
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    salespersonId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, default: '', trim: true },
    cancellationReason: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
    idempotencyKey: { type: String, default: undefined, trim: true },
  },
  { timestamps: true }
);

salesOrderSchema.plugin(tenantPlugin);

salesOrderSchema.index({ tenantId: 1, orderNumber: 1 }, { unique: true });
salesOrderSchema.index({ tenantId: 1, branchId: 1, status: 1 });
salesOrderSchema.index({ tenantId: 1, customerId: 1 });
salesOrderSchema.index(
  { tenantId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export default mongoose.models.SalesOrder || mongoose.model('SalesOrder', salesOrderSchema);
