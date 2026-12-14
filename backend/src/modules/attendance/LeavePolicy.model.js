import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const leaveTypeConfigSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      enum: ['annual', 'casual', 'medical', 'unpaid'],
    },
    name: {
      type: String,
      required: false,
    },
    defaultDays: {
      type: Number,
      required: true,
      min: 0,
    },
    paid: {
      type: Boolean,
      default: true,
    },
    allowCarryForward: {
      type: Boolean,
      default: false,
    },
    maxCarryForwardDays: {
      type: Number,
      default: 0,
      min: 0,
    },
    requiresCertificateDays: {
      type: Number,
      default: 2,
    },
  },
  { _id: false }
);

const leavePolicySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      default: 'Standard Annual Leave Policy',
      trim: true,
    },
    year: {
      type: Number,
      required: true,
      default: () => new Date().getFullYear(),
      index: true,
    },
    isDefault: {
      type: Boolean,
      default: true,
    },
    types: {
      type: [leaveTypeConfigSchema],
      default: [
        { code: 'annual', name: 'Annual Leave', defaultDays: 14, paid: true, allowCarryForward: true, maxCarryForwardDays: 7 },
        { code: 'casual', name: 'Casual Leave', defaultDays: 7, paid: true, allowCarryForward: false },
        { code: 'medical', name: 'Medical Leave', defaultDays: 14, paid: true, requiresCertificateDays: 2 },
        { code: 'unpaid', name: 'Unpaid Leave', defaultDays: 0, paid: false },
      ],
    },
  },
  { timestamps: true }
);

leavePolicySchema.plugin(tenantPlugin);
leavePolicySchema.index({ tenantId: 1, year: 1, isDefault: 1 });

export default mongoose.models.LeavePolicy || mongoose.model('LeavePolicy', leavePolicySchema);
