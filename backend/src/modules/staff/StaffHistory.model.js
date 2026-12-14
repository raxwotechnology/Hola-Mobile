import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const staffHistorySchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      required: true,
      index: false,
    },
    action: {
      type: String,
      required: true,
      enum: ['created', 'role_changed', 'salary_updated', 'branch_reassigned', 'activated', 'deactivated', 'status_changed'],
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    previousState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newState: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    reason: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

staffHistorySchema.plugin(tenantPlugin);
staffHistorySchema.index({ tenantId: 1, staffId: 1, createdAt: -1 });

export default mongoose.models.StaffHistory || mongoose.model('StaffHistory', staffHistorySchema);
