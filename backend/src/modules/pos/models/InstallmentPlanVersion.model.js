import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R53: every correction stores the schedule as it was BEFORE the change. The plan itself is never deleted or silently edited.
const schema = new mongoose.Schema(
  {
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'InstallmentPlan', required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    scheduleBefore: { type: mongoose.Schema.Types.Mixed, required: true },
    changes: { type: mongoose.Schema.Types.Mixed, required: true },
    reason: { type: String, required: true, trim: false },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, planId: 1, version: 1 }, { unique: true });

export default mongoose.models.PosInstallmentPlanVersion || mongoose.model('PosInstallmentPlanVersion', schema, 'pos_installment_plan_versions');
