import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const posKokoSettlementSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', required: true },
    invoiceNumber: { type: String, default: '' },
    productCents: { type: Number, required: true, min: 1 },
    surchargeCents: { type: Number, required: true, min: 0 },
    customerChargeCents: { type: Number, required: true, min: 1 },
    receivableCents: { type: Number, required: true, min: 1 },
    dueDate: { type: Date, required: true, index: true },
    status: { type: String, enum: ['awaiting', 'received'], default: 'awaiting', index: true },
    bankReference: { type: String, default: '', trim: true },
    receivedAt: { type: Date, default: null },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    receiveEntryNumber: { type: String, default: '' },
    // an undo is a tracked reversal, never an edit
    history: {
      type: [
        {
          action: String,
          at: { type: Date, default: () => new Date() },
          by: mongoose.Schema.Types.ObjectId,
          reason: String,
          entryNumber: String,
          bankReference: String,
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

posKokoSettlementSchema.plugin(tenantPlugin);
posKokoSettlementSchema.index({ tenantId: 1, invoiceId: 1 }, { unique: true });

export const PosKokoSettlement =
  mongoose.models.PosKokoSettlement || mongoose.model('PosKokoSettlement', posKokoSettlementSchema, 'pos_koko_settlements');

const kokoSettlementSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    settlementBatch: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['pending', 'reconciled', 'settled', 'disputed'],
      default: 'pending',
      index: true,
    },
    invoiceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice' }],
    orderIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SalesOrder' }],
    grossAmountCents: { type: Number, required: true, min: 0 },
    feeRateBps: { type: Number, default: 600, min: 0 }, // 6.00% default Koko rate
    feeAmountCents: { type: Number, required: true, min: -1 },
    netSettlementCents: { type: Number, required: true, min: 0 },
    bankReference: { type: String, default: '', trim: true },
    settledAt: { type: Date, default: null },
    settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

kokoSettlementSchema.plugin(tenantPlugin);

kokoSettlementSchema.index({ tenantId: 1, settlementBatch: 1 }, { unique: true });
kokoSettlementSchema.index({ tenantId: 1, status: 1 });

export const KokoSettlement =
  mongoose.models.KokoSettlement || mongoose.model('KokoSettlement', kokoSettlementSchema);

export default PosKokoSettlement;
