import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const leaveLedgerSchema = new mongoose.Schema(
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
      index: true,
    },
    entryType: {
      type: String,
      enum: ['allocation', 'accrual', 'taken', 'cancelled', 'adjustment', 'carried_forward'],
      required: true,
      index: true,
    },
    days: {
      type: Number,
      required: true, // e.g. +14 for allocation, -2 for taken, +2 for cancelled
    },
    effectiveDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    policyYear: {
      type: Number,
      required: true,
      default: () => new Date().getFullYear(),
      index: true,
    },
    leaveRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LeaveRequest',
      default: null,
      index: true,
    },
    reason: {
      type: String,
      default: '',
      trim: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

leaveLedgerSchema.plugin(tenantPlugin);
leaveLedgerSchema.index({ tenantId: 1, userId: 1, leaveType: 1, policyYear: 1 });

export default mongoose.models.LeaveLedger || mongoose.model('LeaveLedger', leaveLedgerSchema);
