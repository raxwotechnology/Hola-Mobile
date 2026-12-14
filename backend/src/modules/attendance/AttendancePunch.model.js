import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const attendancePunchSchema = new mongoose.Schema(
  {
    attendanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AttendanceRecord',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: true,
    },
    type: {
      type: String,
      enum: ['clock_in', 'clock_out', 'break_start', 'break_end'],
      required: true,
    },
    timestamp: {
      type: Date,
      required: false,
      default: Date.now,
      index: true,
    },
    method: {
      type: String,
      enum: ['kiosk', 'mobile', 'web', 'manual'],
      default: 'web',
    },
    coordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },
    accuracyMeters: {
      type: Number,
      default: null,
    },
    geofenceVerified: {
      type: Boolean,
      default: false,
    },
    ip: {
      type: String,
      default: '',
    },
    device: {
      type: String,
      default: '',
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

attendancePunchSchema.plugin(tenantPlugin);
attendancePunchSchema.index({ tenantId: 1, attendanceId: 1, timestamp: 1 });

export default mongoose.models.AttendancePunch || mongoose.model('AttendancePunch', attendancePunchSchema);
