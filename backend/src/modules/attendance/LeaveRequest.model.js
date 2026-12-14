import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const decisionHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['submitted', 'approved', 'rejected', 'cancelled'],
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reason: {
      type: String,
      default: '',
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const leaveRequestSchema = new mongoose.Schema(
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
    leaveType: {
      type: String,
      enum: ['annual', 'casual', 'medical', 'unpaid'],
      required: true,
    },
    startDate: {
      type: Date,
      required: false,
      index: true,
    },
    endDate: {
      type: Date,
      required: true,
      index: true,
    },
    isHalfDay: {
      type: Boolean,
      default: false,
    },
    halfDaySession: {
      type: String,
      enum: ['morning', 'afternoon', null],
      default: null,
    },
    days: {
      type: Number,
      required: true,
      min: 0.5,
    },
    reason: {
      type: String,
      required: [true, 'Leave reason is required'],
      trim: true,
    },
    documentUrl: {
      type: String,
      default: null,
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
    decisionHistory: [decisionHistorySchema],
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: null,
      trim: false,
    },
  },
  { timestamps: true }
);

leaveRequestSchema.plugin(tenantPlugin);
leaveRequestSchema.index({ tenantId: 1, userId: 1, status: 1 });
leaveRequestSchema.index({ tenantId: 1, startDate: 1, endDate: 1 });

export default mongoose.models.LeaveRequest || mongoose.model('LeaveRequest', leaveRequestSchema);
