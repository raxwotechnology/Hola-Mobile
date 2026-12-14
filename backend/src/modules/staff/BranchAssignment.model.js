import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const branchAssignmentSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      required: false,
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: true,
      index: true,
    },
    isPrimary: {
      type: Boolean,
      default: true,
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

branchAssignmentSchema.plugin(tenantPlugin);
branchAssignmentSchema.index({ tenantId: 1, staffId: 1, branchId: 1 });

export default mongoose.models.BranchAssignment || mongoose.model('BranchAssignment', branchAssignmentSchema);
