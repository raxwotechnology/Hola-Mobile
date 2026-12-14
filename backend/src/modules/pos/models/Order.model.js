import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const historySchema = new mongoose.Schema(
  {
    from: String,
    to: String,
    at: { type: Date, default: () => new Date() },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: '' },
  },
  { _id: false }
);

// R34/R35: order, fulfillment, payment, invoice and COD-handover statuses are SEPARATE fields.
const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: false },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', required: true },
    invoiceNumber: { type: String, default: '', trim: true },
    channel: { type: String, enum: ['pos', 'web'], default: 'pos', index: true },
    customerSnapshot: { name: String, phone: String },
    totalCents: { type: Number, default: 0, min: 0 },
    orderStatus: {
      type: String,
      enum: ['pending', 'confirmed', 'assigned', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'completed', 'failed_attempt', 'cancelled', 'returned'],
      default: 'pending',
      index: true,
    },
    fulfillmentStatus: { type: String, enum: ['unfulfilled', 'reserved', 'shipped', 'delivered', 'returned'], default: 'unfulfilled' },
    paymentStatus: { type: String, enum: ['unpaid', 'partially_paid', 'paid', 'overdue'], default: 'unpaid' },
    invoiceStatus: { type: String, default: 'completed' },
    isCod: { type: Boolean, default: false },
    codExpectedCents: { type: Number, default: 0, min: 0 },
    codStatus: { type: String, enum: ['none', 'pending', 'settled', 'variance'], default: 'none' },
    // each stock event happens once; the flags are flipped with a conditional update
    stockReserved: { type: Boolean, default: false },
    stockFulfilled: { type: Boolean, default: false },
    stockReleased: { type: Boolean, default: false },
    returnReceiptRecorded: { type: Boolean, default: false },
    deliveryJobId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosDeliveryJob', default: null },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, invoiceId: 1 }, { unique: true });
schema.index({ tenantId: 1, branchId: 1, orderStatus: 1, createdAt: -1 });

export default mongoose.models.PosOrder || mongoose.model('PosOrder', schema, 'pos_orders');
