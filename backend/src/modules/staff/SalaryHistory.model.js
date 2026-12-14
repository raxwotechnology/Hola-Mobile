import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const salaryHistorySchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      required: false,
      index: true,
    },
    baseSalaryCents: {
      type: Number,
      required: true,
      min: 0,
    },
    effectiveFrom: {
      type: Date,
      required: true,
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
    reason: {
      type: String,
      default: '',
      trim: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

salaryHistorySchema.plugin(tenantPlugin);
salaryHistorySchema.index({ tenantId: 1, staffId: 1, effectiveFrom: -1 });

export default mongoose.models.SalaryHistory || mongoose.model('SalaryHistory', salaryHistorySchema);
