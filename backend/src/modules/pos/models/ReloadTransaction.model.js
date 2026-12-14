import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R60: append-only. A correction is a second row with type 'reversal' pointing at the original, once.
const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    operator: { type: String, required: true, trim: true },
    type: { type: String, enum: ['sale', 'reversal'], default: 'sale' },
    denominationCents: { type: Number, required: true, min: 1 },
    qty: { type: Number, required: true, min: 1 },
    amountCents: { type: Number, required: true, min: 1 },
    receiptRef: { type: String, default: '', trim: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, required: true },
    reverses: { type: mongoose.Schema.Types.ObjectId, default: undefined },
    reason: { type: String, default: '' },
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, reverses: 1 }, { unique: true, partialFilterExpression: { reverses: { $type: 'objectId' } } });
schema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: false, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

export default mongoose.models.PosReloadTransaction || mongoose.model('PosReloadTransaction', schema, 'pos_reload_transactions');
