import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const advanceRecoverySchema = new mongoose.Schema(
  {
    advanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SalaryAdvance',
      required: false,
      index: true,
    },
    payrollRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PayrollRun',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
    },
    recoveredAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

advanceRecoverySchema.plugin(tenantPlugin);

// R18 Step 1 Revision: Unique key (advanceId, payrollRunId) prevents duplicate deductions across runs
advanceRecoverySchema.index(
  { tenantId: 1, advanceId: 1, payrollRunId: 1 },
  { unique: true }
);

export default mongoose.models.AdvanceRecovery || mongoose.model('AdvanceRecovery', advanceRecoverySchema);
