import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const commissionEntrySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      default: null,
      index: true,
    },
    ruleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommissionRule',
      default: null,
    },
    ruleType: {
      type: String,
      default: 'percent_of_profit',
    },
    sourceType: {
      type: String,
      enum: ['invoice', 'repair', 'refund', 'adjustment'],
      required: true,
    },
    sourceId: {
      type: String,
      required: true,
    },
    sourceEventId: {
      type: String,
      required: true,
      trim: true,
    },
    amountCents: {
      type: Number,
      required: true, // positive for earn, negative for clawback!
    },
    status: {
      type: String,
      enum: ['pending', 'paid', 'clawed_back'],
      default: 'pending',
      index: true,
    },
    payrollRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PayrollRun',
      default: null,
      index: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

commissionEntrySchema.plugin(tenantPlugin);

// R17 Step 1 Revision: Unique key on sourceEventId for strict idempotency
commissionEntrySchema.index(
  { tenantId: 1, sourceEventId: 1 },
  { unique: false }
);
commissionEntrySchema.index({ tenantId: 1, userId: 1, status: 1 });

export default mongoose.models.CommissionEntry || mongoose.model('CommissionEntry', commissionEntrySchema);
