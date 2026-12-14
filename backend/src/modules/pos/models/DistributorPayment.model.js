import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R61: paying a distributor buys reload FLOAT (an asset), it is not an expense.
const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    operator: { type: String, required: false, trim: true },
    amountCents: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ['cash', 'bank_transfer', 'cheque'], required: true },
    reference: { type: String, default: '', trim: true },
    paidBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    ledgerEntryNumber: { type: String, default: '' },
    reversedEntryNumber: { type: String, default: '' },
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

export default mongoose.models.PosDistributorPayment || mongoose.model('PosDistributorPayment', schema, 'pos_distributor_payments');
