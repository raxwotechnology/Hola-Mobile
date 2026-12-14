import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const loyaltyLedgerEntrySchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', default: null, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesOrder', default: null },
    entryType: {
      type: String,
      enum: ['earned', 'redeemed', 'reversed', 'expired', 'locked_reservation'],
      required: true,
      index: true,
    },
    points: { type: Number, required: true },
    sourceEventId: { type: String, default: null, index: true }, // for strict checkout idempotency
    valueCents: { type: Number, default: 0 },
    settledMerchandiseNetCents: { type: Number, default: 0 },
    expiresAt: { type: Date, default: null },
    isSettled: { type: Boolean, default: true },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

loyaltyLedgerEntrySchema.plugin(tenantPlugin);

loyaltyLedgerEntrySchema.index(
  { tenantId: 1, sourceEventId: 1 },
  { unique: false, partialFilterExpression: { sourceEventId: { $type: 'string' } } }
);

export default mongoose.models.LoyaltyLedgerEntry || mongoose.model('LoyaltyLedgerEntry', loyaltyLedgerEntrySchema);
