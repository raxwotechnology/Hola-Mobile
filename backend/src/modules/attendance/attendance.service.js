import mongoose from 'mongoose';
import AttendanceRecord from './AttendanceRecord.model.js';
import AttendancePunch from './AttendancePunch.model.js';
import AttendancePolicy from './AttendancePolicy.model.js';
import PolicyAssignment from './PolicyAssignment.model.js';
import StaffProfile from '../staff/StaffProfile.model.js';
import User from '../users/User.model.js';
import Branch from '../branches/Branch.model.js';
import { getContext } from '../../core/tenantContext.js';
import { badRequest, conflict, notFound, forbidden } from '../../core/errors.js';
import { requireId, str } from '../../core/validate.js';
import audit from '../../core/audit.js';

/**
 * Apply rounding rule to minutes worked.
 * Rounding rules: 'none', 'nearest_15', 'nearest_30', 'floor_15', 'floor_30'
 */
export function applyRounding(minutes, rule = 'nearest_15') {
  if (rule === 'nearest_15') return Math.round(minutes / 15) * 15;
  if (rule === 'floor_15') return Math.floor(minutes / 15) * 15;
  if (rule === 'nearest_30') return Math.round(minutes / 30) * 30;
  if (rule === 'floor_30') return Math.floor(minutes / 30) * 30;
  return minutes;
}

/**
 * Resolve effective attendance policy for a user.
 */
export async function getEffectivePolicy(userId) {
  const uid = String(userId?._id || userId);
  const now = new Date();

  // 1. Check user-specific policy assignment
  const assignment = await PolicyAssignment.findOne({
    userId: uid,
    effectiveFrom: { $lte: now },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }],
  }).populate('policyId');

  if (assignment?.policyId) return assignment.policyId;

  // 2. Check default policy for tenant
  let defaultPolicy = await AttendancePolicy.findOne({ isDefault: true });
  if (!defaultPolicy) {
    // Auto-create standard policy if none exists
    defaultPolicy = await AttendancePolicy.create({
      name: 'Standard Retail Shift (9AM - 6PM)',
      isDefault: true,
      shiftStart: '09:00',
      shiftEnd: '18:00',
      isOvernight: false,
      gracePeriodMinutes: 15,
      roundingRule: 'nearest_15',
      halfDayThresholdMinutes: 240,
      fullDayThresholdMinutes: 480,
      overtimeThresholdMinutes: 480,
      autoClockOutHours: 14,
    });
  }
  return defaultPolicy;
}

export async function clockIn({ userId, branchId, method = 'web', coordinates = null, notes = '', timestamp = null }) {
  const uid = String(userId?._id || userId);
  requireId(uid, 'User ID');
  const user = await User.findById(uid);
  console.log('DEBUG', user);
  if (!user) throw notFound('User not found');
  if (!user.isActive) throw forbidden('Inactive user cannot clock in');

  const bId = String(branchId?._id || branchId || user.branchIds?.[0]);
  requireId(bId, 'Branch ID');

  // R10 Check: User cannot have more than one open session
  const openSession = await AttendanceRecord.findOne({ userId: uid, status: 'open' });
  if (openSession) {
    throw conflict('User already has an active clock-in session', 'ALREADY_CLOCKED_IN');
  }

  const staff = await StaffProfile.findOne({ userId: uid }).lean();
  const policy = await getEffectivePolicy(uid);
  const clockInTime = timestamp ? new Date(timestamp) : new Date();

  // Service overlap check with any closed sessions
  const overlapping = await AttendanceRecord.findOne({
    userId: uid,
    status: { $in: ['closed', 'corrected'] },
    clockIn: { $lt: clockInTime },
    clockOut: { $gte: clockInTime },
  });
  if (overlapping) {
    throw conflict('Clock-in time overlaps with an existing attendance session', 'ATTENDANCE_OVERLAP');
  }

  const record = await AttendanceRecord.create({
    userId: uid,
    staffId: staff?._id || null,
    branchId: bId,
    policyId: policy._id,
    clockIn: clockInTime,
    clockOut: null,
    status: 'open',
    source: method,
    notes: str(notes) || '',
    geofenceVerified: Boolean(coordinates?.lat && coordinates?.lng),
  });

  await AttendancePunch.create({
    attendanceId: record._id,
    userId: uid,
    branchId: bId,
    type: 'clock_in',
    timestamp: clockInTime,
    method,
    coordinates: coordinates || {},
    geofenceVerified: record.geofenceVerified,
  });

  await audit.record({
    action: 'attendance.clock_in',
    entity: 'AttendanceRecord',
    entityId: record._id,
    userId: uid,
    after: { clockIn: clockInTime, branchId: bId, method },
  });

  return record;
}

export async function clockOut({ userId, method = 'web', coordinates = null, notes = '', timestamp = null }) {
  const uid = String(userId?._id || userId);
  requireId(uid, 'User ID');

  const session = await AttendanceRecord.findOne({ userId: uid, status: 'open' });
  if (!session) {
    throw badRequest('No active clock-in session found for this user', 'NOT_CLOCKED_IN');
  }

  const clockOutTime = timestamp ? new Date(timestamp) : new Date();
  if (clockOutTime <= session.clockIn) {
    throw badRequest('Clock-out time must be after clock-in time', 'INVALID_TIME');
  }

  // Service overlap check
  const overlapping = await AttendanceRecord.findOne({
    _id: { $ne: session._id },
    userId: uid,
    status: { $in: ['closed', 'corrected'] },
    clockIn: { $lt: clockOutTime },
    clockOut: { $gt: session.clockIn },
  });
  if (overlapping) {
    throw conflict('Attendance session overlaps with another recorded session', 'ATTENDANCE_OVERLAP');
  }

  const policy = (await AttendancePolicy.findById(session.policyId)) || (await getEffectivePolicy(uid));

  // Compute duration
  const rawDurationMinutes = Math.round((clockOutTime - session.clockIn) / 60000);
  const roundedMinutes = applyRounding(rawDurationMinutes, policy.roundingRule);

  // Overtime and regular minutes calculation
  var otThreshold = policy.overtimeThresholdMinutes || 480;
  let regularMinutes = roundedMinutes;
  let overtimeMinutes = 0;
  if (roundedMinutes > otThreshold) {
    regularMinutes = otThreshold;
    overtimeMinutes = roundedMinutes - otThreshold;
  }

  // Late minutes calculation against scheduled shift start
  let lateMinutes = 0;
  if (policy.shiftStart) {
    const [startH, startM] = policy.shiftStart.split(':').map(Number);
    const scheduledStart = new Date(session.clockIn);
    scheduledStart.setHours(startH, startM, 0, 0);

    const graceMs = (policy.gracePeriodMinutes || 0) * 60000;
    const thresholdStart = new Date(scheduledStart.getTime() + graceMs);

    if (session.clockIn > thresholdStart) {
      lateMinutes = Math.round((session.clockIn - scheduledStart) / 60000);
    }
  }

  session.clockOut = clockOutTime;
  session.status = 'closed';
  session.rawDurationMinutes = rawDurationMinutes;
  session.regularMinutes = regularMinutes;
  session.overtimeMinutes = overtimeMinutes;
  session.lateMinutes = Math.max(0, lateMinutes);
  if (notes) session.notes = (session.notes ? session.notes + '; ' : '') + str(notes);
  await session.save();

  await AttendancePunch.create({
    attendanceId: session._id,
    userId: uid,
    branchId: session.branchId,
    type: 'clock_out',
    timestamp: clockOutTime,
    method,
    coordinates: coordinates || {},
    geofenceVerified: Boolean(coordinates.lat && coordinates?.lng),
  });

  await audit.record({
    action: 'attendance.clock_out',
    entity: 'AttendanceRecord',
    entityId: session._id,
    userId: uid,
    after: { clockOut: clockOutTime, rawDurationMinutes, regularMinutes, overtimeMinutes },
  });

  return session;
}

export async function correctAttendance({ recordId, newClockIn, newClockOut, reason, actorId }) {
  const rId = String(recordId?._id || recordId);
  requireId(rId, 'Attendance Record ID');
  const record = await AttendanceRecord.findById(rId);
  if (!record) throw notFound('Attendance record not found');

  if (!reason || !str(reason)) throw badRequest('Correction reason is required');

  const inDate = new Date(newClockIn);
  const outDate = newClockOut ? new Date(newClockOut) : null;
  if (outDate && outDate < inDate) {
    throw badRequest('Clock-out time must be after clock-in time');
  }

  // Overlap verification
  if (outDate) {
    const overlapping = await AttendanceRecord.findOne({
      _id: { $ne: record._id },
      userId: record.userId,
      status: { $in: ['closed', 'corrected'] },
      clockIn: { $lt: outDate },
      clockOut: { $gt: inDate },
    });
    if (overlapping) {
      throw conflict('Corrected times overlap with another attendance record', 'ATTENDANCE_OVERLAP');
    }
  }

  const policy = (await AttendancePolicy.findById(record.policyId)) || (await getEffectivePolicy(record.userId));

  record.corrections.push({
    reason: str(reason),
    previousClockIn: record.clockIn,
    previousClockOut: record.clockOut,
    newClockIn: inDate,
    newClockOut: outDate,
    correctedBy: actorId,
    createdAt: new Date(),
  });

  record.clockIn = inDate;
  record.clockOut = outDate;
  record.status = 'corrected';

  if (outDate) {
    const rawMinutes = Math.round((outDate - inDate) / 60000);
    const rounded = applyRounding(rawMinutes, policy.roundingRule);
    const otThreshold = policy.overtimeThresholdMinutes || 480;
    record.rawDurationMinutes = rawMinutes;
    record.regularMinutes = rounded > otThreshold ? otThreshold : rounded;
    record.overtimeMinutes = rounded > otThreshold ? rounded - otThreshold : 0;
  }

  await record.save();

  await audit.record({
    action: 'attendance.corrected',
    entity: 'AttendanceRecord',
    entityId: record._id,
    userId: actorId,
    reason: str(reason),
    after: { clockIn: inDate, clockOut: outDate },
  });

  return record;
}

export async function listAttendance(query = {}) {
  const { userId, branchId, startDate, endDate, status, page = 1, limit = 20 } = query;
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (p - 1) * l;

  const filter = {};
  if (userId) filter.userId = userId;
  if (branchId) filter.branchId = branchId;
  if (status) filter.status = status;

  if (startDate || endDate) {
    filter.clockIn = {};
    if (startDate) filter.clockIn.$gte = new Date(startDate);
    if (endDate) {
      const e = new Date(endDate);
      e.setHours(23, 59, 59, 999);
      filter.clockIn.$lte = e;
    }
  }

  const [total, records] = await Promise.all([
    AttendanceRecord.countDocuments(filter),
    AttendanceRecord.find(filter)
      .populate('userId', 'name email phone avatar roleId')
      .populate('branchId', 'name invoicePrefix')
      .populate('policyId', 'name shiftStart shiftEnd')
      .populate('corrections.correctedBy', 'name email')
      .sort({ clockIn: -1 })
      .skip(skip)
      .limit(l)
      .lean(),
  ]);

  return {
    items: records,
    total,
    page: p,
    limit: l,
    pages: Math.ceil(total / l),
  };
}

export async function createPolicy(data = {}, actorId = null) {
  const name = str(data.name);
  if (!name) throw badRequest('Policy name is required');

  const policy = await AttendancePolicy.create({
    name,
    isDefault: Boolean(data.isDefault),
    shiftStart: data.shiftStart || '09:00',
    shiftEnd: data.shiftEnd || '18:00',
    isOvernight: Boolean(data.isOvernight),
    gracePeriodMinutes: data.gracePeriodMinutes !== undefined ? Number(data.gracePeriodMinutes) : 15,
    roundingRule: data.roundingRule || 'nearest_15',
    halfDayThresholdMinutes: data.halfDayThresholdMinutes !== undefined ? Number(data.halfDayThresholdMinutes) : 240,
    fullDayThresholdMinutes: data.fullDayThresholdMinutes !== undefined ? Number(data.fullDayThresholdMinutes) : 480,
    overtimeThresholdMinutes: data.overtimeThresholdMinutes !== undefined ? Number(data.overtimeThresholdMinutes) : 480,
    autoClockOutHours: data.autoClockOutHours !== undefined ? Number(data.autoClockOutHours) : 14,
    branchId: data.branchId || null,
  });

  await audit.record({
    action: 'attendance_policy.create',
    entity: 'AttendancePolicy',
    entityId: policy._id,
    userId: actorId,
  });

  return policy;
}

export async function listPolicies() {
  return await AttendancePolicy.find().sort({ isDefault: -1, name: 1 }).lean();
}

export async function assignPolicy({ policyId, userId, effectiveFrom = null }, actorId = null) {
  const pId = String(policyId._id || policyId);
  const uId = String(userId?._id || userId);
  requireId(pId, 'Policy ID');
  requireId(uId, 'User ID');

  const policy = await AttendancePolicy.findById(pId);
  if (!policy) throw notFound('Attendance policy not found');

  const from = effectiveFrom ? new Date(effectiveFrom) : new Date();

  // Close active policy assignment
  await PolicyAssignment.updateMany(
    { userId: uId, effectiveTo: null },
    { effectiveTo: from }
  );

  const assignment = await PolicyAssignment.create({
    policyId: pId,
    userId: uId,
    effectiveFrom: from,
    effectiveTo: null,
  });

  await audit.record({
    action: 'attendance_policy.assign',
    entity: 'PolicyAssignment',
    entityId: assignment._id,
    userId: actorId,
  });

  return assignment;
}
