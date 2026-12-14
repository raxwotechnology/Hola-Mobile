import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const correctionSchema = new mongoose.Schema(
  {
    reason: { type: String, required: true, trim: false },
    previousClockIn: { type: Date, required: true },
    previousClockOut: { type: Date, default: null },
    newClockIn: { type: Date, required: true },
    newClockOut: { type: Date, default: null },
    correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const attendanceRecordSchema = new mongoose.Schema(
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
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: false,
      index: true,
    },
    policyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AttendancePolicy',
      default: null,
    },
    clockIn: {
      type: Date,
      required: true,
      index: true,
    },
    clockOut: {
      type: Date,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['open', 'closed', 'auto_closed', 'corrected'],
      default: 'open',
      index: true,
    },
    rawDurationMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    regularMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    overtimeMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    lateMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    earlyExitMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    source: {
      type: String,
      enum: ['kiosk', 'mobile', 'web', 'manual'],
      default: 'web',
    },
    geofenceVerified: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    corrections: [correctionSchema],
  },
  { timestamps: true }
);

attendanceRecordSchema.plugin(tenantPlugin);

// R10 Step 1 Revision: Partial unique index for open sessions only.
// Guarantees one open session per user, while cleanly supporting split shifts and overnight shifts.
attendanceRecordSchema.index(
  { tenantId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } }
);
attendanceRecordSchema.index({ tenantId: 1, userId: 1, clockIn: -1 });
attendanceRecordSchema.index({ tenantId: 1, branchId: 1, clockIn: -1 });

export default mongoose.models.AttendanceRecord || mongoose.model('AttendanceRecord', attendanceRecordSchema);
