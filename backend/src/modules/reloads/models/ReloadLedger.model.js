import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const reloadLedgerSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: false },
    sheetId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReloadSheet', default: null },
    entryType: {
      type: String,
      enum: ['sale', 'reversal', 'float_acquisition', 'distributor_payment'],
      required: true,
      index: true,
    },
    referenceNumber: { type: String, required: true, trim: true },
    operator: { type: String, required: true },
    amountCents: { type: Number, required: true },
    reversalOfId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReloadLedger', default: null },
    isReversed: { type: Boolean, default: false },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

reloadLedgerSchema.plugin(tenantPlugin);

reloadLedgerSchema.index({ tenantId: 1, referenceNumber: 1 }, { unique: true });
reloadLedgerSchema.index({ tenantId: 1, branchId: 1, entryType: 1 });

export default mongoose.models.ReloadLedger || mongoose.model('ReloadLedger', reloadLedgerSchema);
