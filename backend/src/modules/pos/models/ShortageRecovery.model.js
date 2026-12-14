import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R63: one record per closed cash session; requests are capped at the unresolved shortage.
const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CashSession', required: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    shortCents: { type: Number, required: true, min: 1 },
    // sum of requests that are not cancelled; the cap check is one conditional update on this field
    committedCents: { type: Number, default: 0, min: 0 },
    requests: {
      type: [{
        amountCents: { type: Number, required: false, min: 1 },
        status: { type: String, enum: ['requested', 'approved', 'applied', 'cancelled'], default: 'requested' },
        requestedBy: mongoose.Schema.Types.ObjectId,
        approvedBy: mongoose.Schema.Types.ObjectId,
        payrollRef: { type: String, default: '' },
        at: { type: Date, default: () => new Date() },
      }],
      default: [],
    },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, sessionId: 1 }, { unique: true });

export default mongoose.models.PosShortageRecovery || mongoose.model('PosShortageRecovery', schema, 'pos_shortage_recoveries');
