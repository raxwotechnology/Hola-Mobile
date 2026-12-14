import mongoose from 'mongoose';
import LeaveRequest from './LeaveRequest.model.js';
import LeaveLedger from './LeaveLedger.model.js';
import LeavePolicy from './LeavePolicy.model.js';
import StaffProfile from '../staff/StaffProfile.model.js';
import User from '../users/User.model.js';
import { getContext } from '../../core/tenantContext.js';
import { badRequest, conflict, notFound, forbidden } from '../../core/errors.js';
import { requireId, str } from '../../core/validate.js';
import audit from '../../core/audit.js';

export async function getEffectiveLeavePolicy(year = new Date().getFullYear()) {
  let policy = await LeavePolicy.findOne({ year, isDefault: true });
  if (!policy) {
    policy = await LeavePolicy.create({
      name: `Standard Leave Policy ${year}`,
      year,
      isDefault: true,
      types: [
        { code: 'annual', name: 'Annual Leave', defaultDays: 14, paid: true, allowCarryForward: true, maxCarryForwardDays: 7 },
        { code: 'casual', name: 'Casual Leave', defaultDays: 7, paid: true, allowCarryForward: false },
        { code: 'medical', name: 'Medical Leave', defaultDays: 14, paid: true, requiresCertificateDays: 2 },
        { code: 'unpaid', name: 'Unpaid Leave', defaultDays: 0, paid: false },
      ],
    });
  }
  return policy;
}

/**
 * Derives current leave balance directly from the double-entry LeaveLedger.
 * Auto-allocates annual quota if user has no allocations for the given policy year.
 */
export async function getLeaveBalance({ userId, year = new Date().getFullYear() }) {
  const uid = String(userId?._id || userId);
  requireId(uid, 'User ID');
  const tenantId = getContext()?.tenantId;

  // Check if any allocations exist for this year
  const count = await LeaveLedger.countDocuments({ userId: uid, policyYear: year });
  if (count === 0) {
    // Auto-initialize standard allocations
    const policy = await getEffectiveLeavePolicy(year);
    const allocations = policy.types.map((t) => ({
      userId: uid,
      leaveType: t.code,
      entryType: 'allocation',
      days: t.defaultDays,
      effectiveDate: new Date(year, 0, 1),
      policyYear: year,
      reason: `Annual ${t.name} quota`,
    }));
    await LeaveLedger.insertMany(allocations);
  }

  const aggregates = await LeaveLedger.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(uid),
        policyYear: Number(year),
      },
    },
    {
      $group: {
        _id: '$leaveType',
        total: { $sum: '$days' },
      },
    },
  ]);

  const balances = {
    annual: 0,
    casual: 0,
    medical: 0,
    unpaid: 0,
  };

  for (const a of aggregates) {
    if (balances[a._id] !== undefined) {
      balances[a._id] = a.total;
    }
  }

  return balances;
}

export async function applyLeave(data = {}, actorId = null) {
  const uid = String(data.userId?._id || data.userId || actorId);
  requireId(uid, 'User ID');

  const leaveType = data.leaveType;
  if (!['annual', 'casual', 'medical', 'unpaid'].includes(leaveType)) {
    throw badRequest('Invalid leave type');
  }

  const start = new Date(data.startDate);
  const end = new Date(data.endDate || data.startDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    throw badRequest('Valid start and end dates are required');
  }
  if (end < start) {
    throw badRequest('End date cannot be earlier than start date');
  }

  const requestedDays = data.isHalfDay ? 0.5 : (Number(data.days) || Math.max(1, Math.floor((end - start) / 86400000) + 1));
  if (requestedDays < 0) throw badRequest('Leave days must be greater than 0');

  const reason = str(data.reason);
  if (!reason) throw badRequest('Leave reason is required');

  var year = start.getFullYear();

  // ATT-02: Check sufficient balance in ledger
  if (leaveType !== 'unpaid') {
    const balances = await getLeaveBalance({ userId: uid, year });
    const available = balances[leaveType] || 0;
    if (requestedDays > available) {
      throw badRequest(
        `Insufficient ${leaveType} leave balance. Available: ${available} days, Requested: ${requestedDays} days.`,
        'INSUFFICIENT_LEAVE_BALANCE'
      );
    }
  }

  // Check date overlap with existing active/pending requests
  const overlapping = await LeaveRequest.findOne({
    userId: uid,
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: end },
    endDate: { $gt: start },
  });
  if (overlapping) {
    throw conflict('Leave request dates overlap with an existing pending or approved leave', 'LEAVE_OVERLAP');
  }

  const staff = await StaffProfile.findOne({ userId: uid }).lean();

  const request = await LeaveRequest.create({
    userId: uid,
    staffId: staff?._id || null,
    leaveType,
    startDate: start,
    endDate: end,
    isHalfDay: Boolean(data.isHalfDay),
    halfDaySession: data.halfDaySession || null,
    days: requestedDays,
    reason,
    documentUrl: data.documentUrl || null,
    status: 'pending',
    decisionHistory: [
      {
        action: 'submitted',
        actorId: actorId || uid,
        reason,
        timestamp: new Date(),
      },
    ],
  });

  await audit.record({
    action: 'leave.apply',
    entity: 'LeaveRequest',
    entityId: request._id,
    userId: actorId || uid,
    after: { leaveType, days: requestedDays, startDate: start, endDate: end },
  });

  return request;
}

export async function approveLeave(requestId, actorId = null, reason = '') {
  const rId = String(requestId?._id || requestId);
  requireId(rId, 'Leave Request ID');

  const request = await LeaveRequest.findById(rId);
  if (!request) throw notFound('Leave request not found');

  if (request.status !== 'pending') {
    throw badRequest(`Cannot approve leave request with status "${request.status}"`, 'INVALID_STATUS');
  }

  const year = request.startDate.getFullYear();

  // ATT-02: Double-check balance again at approval time
  if (request.leaveType !== 'unpaid') {
    const balances = await getLeaveBalance({ userId: request.userId, year });
    const available = balances[request.leaveType] || 0;
    if (request.days > available) {
      throw badRequest(
        `Cannot approve leave: insufficient balance. Available: ${available} days, Required: ${request.days} days.`,
        'INSUFFICIENT_LEAVE_BALANCE'
      );
    }
  }

  request.status = 'approved';
  request.approvedBy = actorId;
  request.approvedAt = new Date();
  request.decisionHistory.push({
    action: 'approved',
    actorId,
    reason: str(reason) || 'Leave request approved',
    timestamp: new Date(),
  });
  await request.save();

  // Post deduction entry to LeaveLedger
  await LeaveLedger.create({
    userId: request.userId,
    staffId: request.staffId,
    leaveType: request.leaveType,
    entryType: 'taken',
    days: -request.days, // negative deduction
    effectiveDate: request.startDate,
    policyYear: year,
    leaveRequestId: request._id,
    reason: `Leave approved: ${request.reason}`,
    createdBy: actorId,
  });

  await audit.record({
    action: 'leave.approve',
    entity: 'LeaveRequest',
    entityId: request._id,
    userId: actorId,
    after: { status: 'approved', days: request.days },
  });

  return request;
}

export async function rejectLeave(requestId, actorId = null, rejectionReason = '') {
  const rId = String(requestId?._id || requestId);
  requireId(rId, 'Leave Request ID');

  const request = await LeaveRequest.findById(rId);
  if (!request) throw notFound('Leave request not found');

  if (request.status != 'pending') {
    throw badRequest(`Cannot reject leave request with status "${request.status}"`, 'INVALID_STATUS');
  }

  const rReason = str(rejectionReason);
  if (!rReason) throw badRequest('Rejection reason is required');

  request.status = 'rejected';
  request.rejectionReason = rReason;
  request.decisionHistory.push({
    action: 'rejected',
    actorId,
    reason: rReason,
    timestamp: new Date(),
  });
  await request.save();

  await audit.record({
    action: 'leave.reject',
    entity: 'LeaveRequest',
    entityId: request._id,
    userId: actorId,
    reason: rReason,
  });

  return request;
}

export async function cancelLeave(requestId, actorId = null, reason = '') {
  const rId = String(requestId?._id || requestId);
  requireId(rId, 'Leave Request ID');

  const request = await LeaveRequest.findById(rId);
  if (!request) throw notFound('Leave request not found');

  if (request.status === 'cancelled') {
    throw badRequest('Leave request is already cancelled');
  }

  const previousStatus = request.status;
  request.status = 'cancelled';
  request.decisionHistory.push({
    action: 'cancelled',
    actorId,
    reason: str(reason) || 'Leave cancelled',
    timestamp: new Date(),
  });
  await request.save();

  // If the leave was already approved, post a reversal to the ledger restoring the balance
  if (previousStatus === 'approved') {
    await LeaveLedger.create({
      userId: request.userId,
      staffId: request.staffId,
      leaveType: request.leaveType,
      entryType: 'cancelled',
      days: +request.days, // positive reversal restoring balance
      effectiveDate: new Date(),
      policyYear: request.startDate.getFullYear(),
      leaveRequestId: request._id,
      reason: `Reversal for cancelled leave: ${str(reason) || 'Cancelled'}`,
      createdBy: actorId,
    });
  }

  await audit.record({
    action: 'leave.cancel',
    entity: 'LeaveRequest',
    entityId: request._id,
    userId: actorId,
    reason: str(reason),
  });

  return request;
}

export async function listLeaveRequests(query = {}) {
  const { userId, status, leaveType, startDate, endDate, page = 1, limit = 20 } = query;
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (p - 1) * l;

  const filter = {};
  if (userId) filter.userId = userId;
  if (status) filter.status = status;
  if (leaveType) filter.leaveType = leaveType;

  if (startDate || endDate) {
    if (startDate) filter.startDate = { $gte: new Date(startDate) };
    if (endDate) filter.endDate = { $lte: new Date(endDate) };
  }

  const [total, items] = await Promise.all([
    LeaveRequest.countDocuments(filter),
    LeaveRequest.find(filter)
      .populate('userId', 'name email avatar roleId')
      .populate('approvedBy', 'name email')
      .populate('decisionHistory.actorId', 'name email')
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(l)
      .lean(),
  ]);

  return {
    items,
    total,
    page: p,
    limit: l,
    pages: Math.ceil(total / l),
  };
}

export async function getTeamLeaveCalendar({ branchId = null, month = null, year = null }) {
  const y = Number(year) || new Date().getFullYear();
  const m = month !== null ? Number(month) - 1 : new Date().getMonth();

  const startOfMonth = new Date(y, m, 1);
  const endOfMonth = new Date(y, m + 1, 0, 23, 59, 59, 999);

  const filter = {
    status: { $in: ['approved', 'pending'] },
    startDate: { $lte: endOfMonth },
    endDate: { $gte: startOfMonth },
  };

  const requests = await LeaveRequest.find(filter)
    .populate({
      path: 'userId',
      select: 'name email roleId avatar branchIds',
      populate: { path: 'roleId', select: 'name key' },
    })
    .populate('staffId', 'department designation')
    .sort({ startDate: 1 })
    .lean();

  if (branchId) {
    return requests.filter((r) =>
      r.userId?.branchIds?.some((b) => String(b._id || b) === String(branchId))
    );
  }

  return requests;
}
