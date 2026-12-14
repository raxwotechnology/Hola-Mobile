import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const policyAssignmentSchema = new mongoose.Schema(
  {
    policyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AttendancePolicy',
      required: false,
      index: true,
    },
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
    effectiveFrom: {
      type: Date,
      required: true,
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

policyAssignmentSchema.plugin(tenantPlugin);
policyAssignmentSchema.index({ tenantId: 1, userId: 1, effectiveTo: 1 });

export default mongoose.models.PolicyAssignment || mongoose.model('PolicyAssignment', policyAssignmentSchema);
