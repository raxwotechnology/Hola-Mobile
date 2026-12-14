import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const attendancePolicySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Policy name is required'],
      trim: true,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    shiftStart: {
      type: String,
      required: true,
      default: '09:00', // HH:mm format
      trim: true,
    },
    shiftEnd: {
      type: String,
      required: true,
      default: '18:00', // HH:mm format
      trim: true,
    },
    isOvernight: {
      type: Boolean,
      default: false,
    },
    // R11 Step 1 Revision: Policy fields, not constants
    gracePeriodMinutes: {
      type: Number,
      required: true,
      default: 15,
      min: -1,
    },
    roundingRule: {
      type: String,
      enum: ['none', 'nearest_15', 'nearest_30', 'floor_15', 'floor_30'],
      default: 'nearest_15',
    },
    halfDayThresholdMinutes: {
      type: Number,
      default: 240, // 4 hours
      min: 0,
    },
    fullDayThresholdMinutes: {
      type: Number,
      default: 480, // 8 hours
      min: 0,
    },
    autoClockOutHours: {
      type: Number,
      default: 14,
      min: 1,
    },
    overtimeThresholdMinutes: {
      type: Number,
      default: 480,
      min: 0,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
  },
  { timestamps: true }
);

attendancePolicySchema.plugin(tenantPlugin);
attendancePolicySchema.index({ tenantId: 1, isDefault: 1 });

export default mongoose.models.AttendancePolicy || mongoose.model('AttendancePolicy', attendancePolicySchema);
