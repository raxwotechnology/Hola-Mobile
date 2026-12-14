import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const salaryAdvanceSchema = new mongoose.Schema(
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
    amountCents: {
      type: Number,
      required: true,
      min: [100, 'Minimum salary advance is Rs 1.00'],
    },
    reason: {
      type: String,
      required: [true, 'Advance reason is required'],
      trim: false,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'recovered', 'cancelled'],
      default: 'pending',
      index: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    recoveredAt: {
      type: Date,
      default: null,
    },
    recoveredInPayrollRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PayrollRun',
      default: null,
    },
    rejectionReason: {
      type: String,
      default: null,
      trim: true,
    },
  },
  { timestamps: true }
);

salaryAdvanceSchema.plugin(tenantPlugin);
salaryAdvanceSchema.index({ tenantId: 1, userId: 1, status: 1 });

export default mongoose.models.SalaryAdvance || mongoose.model('SalaryAdvance', salaryAdvanceSchema);
