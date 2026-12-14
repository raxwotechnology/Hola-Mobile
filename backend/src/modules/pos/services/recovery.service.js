import ShortageRecovery from '../models/ShortageRecovery.model.js';
import CashSession from '../models/CashSession.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { AppError, badRequest, forbidden, notFound } from '../../../core/errors.js';
import * as payroll from '../adapters/payroll.adapter.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

/** Open (or return) the recovery record of a closed session that ended short. */
export async function openForSession({ tenantId, sessionId }) {
  return inTenant(tenantId, async () => {
    const s = await CashSession.findById(sessionId).lean();
    if (!s) throw notFound('Cash session not found');
    if (!['closed', 'approved'].includes(s.status)) throw badRequest('The shift must be closed first', 'SESSION_NOT_CLOSED');
    if (!(s.varianceCents < 0)) throw badRequest('This shift has no shortage', 'NO_SHORTAGE');
    return ShortageRecovery.findOneAndUpdate(
      { sessionId: s._id },
      { $setOnInsert: { sessionId: s._id, branchId: s.branchId, cashierId: s.userId, shortCents: -s.varianceCents } },
      { upsert: true, new: true }
    );
  });
}

/**
 * Request a deduction. The cap (committed + amount <= shortage) is part of the SAME conditional update that records the
 * request, so two requests at once cannot together exceed the shortage (R63: capped, no duplicate deduction).
 */
export async function request({ tenantId, sessionId, amountCents, userId }) {
  if (!Number.isInteger(amountCents) || amountCents < 0) throw badRequest('amountCents must be a positive integer', 'INVALID_AMOUNT');
  const rec = await openForSession({ tenantId, sessionId });
  return inTenant(tenantId, async () => {
    const updated = await ShortageRecovery.findOneAndUpdate(
      { _id: rec._id, $expr: { $lte: [{ $add: ['$committedCents', amountCents] }, '$shortCents'] } },
      { $inc: { committedCents: amountCents }, $push: { requests: { amountCents, requestedBy: oid(userId) } } },
      { new: true }
    );
    if (!updated) {
      const max = rec.shortCents - rec.committedCents;
      throw new AppError(422, `Recovery would exceed the unresolved shortage (max ${Math.max(0, max)})`, 'RECOVERY_EXCEEDS');
    }
    await auditAdapter.record({ action: 'pos.recovery_requested', entity: 'ShortageRecovery', entityId: rec._id, after: { amountCents }, tenantId, userId });
    return updated;
  });
}

/** Approve and hand to payroll. The approver must differ from the requester; the payroll call is keyed so it happens once. */
export async function approve({ tenantId, sessionId, requestId, approverId }) {
  return inTenant(tenantId, async () => {
    const rec = await ShortageRecovery.findOne({ sessionId: oid(sessionId) });
    if (!rec) throw notFound('Recovery record not found');
    const reqRow = rec.requests.id(requestId);
    if (!reqRow) throw notFound('Request not found');
    if (String(reqRow.requestedBy) === String(approverId)) throw forbidden('A request cannot be approved by the person who made it', 'SELF_APPROVAL');
    if (reqRow.status !== 'requested') return rec; // repeat approval changes nothing

    const claimed = await ShortageRecovery.findOneAndUpdate(
      { _id: rec._id, requests: { $elemMatch: { _id: reqRow._id, status: 'requested' } } },
      { $set: { 'requests.$.status': 'approved', 'requests.$.approvedBy': oid(approverId) } },
      { new: true }
    );
    if (!claimed) return ShortageRecovery.findById(rec._id);
    const res = await payroll.scheduleDeduction({
      tenantId, employeeId: rec.cashierId, amountCents: reqRow.amountCents, reason: 'Cash shortage recovery',
      sourceKey: `${rec.sessionId}:${reqRow._id}`, userId: approverId,
    });
    if (res.scheduled) {
      await ShortageRecovery.updateOne({ _id: rec._id, 'requests._id': reqRow._id }, { $set: { 'requests.$.status': 'applied', 'requests.$.payrollRef': res.sourceKey } });
    }
    return ShortageRecovery.findById(rec._id);
  });
}

export async function cancel({ tenantId, sessionId, requestId, userId }) {
  return inTenant(tenantId, async () => {
    const rec = await ShortageRecovery.findOne({ sessionId: oid(sessionId) });
    const row = rec?.requests.id(requestId);
    if (!row) throw notFound('Request not found');
    const claimed = await ShortageRecovery.findOneAndUpdate(
      { _id: rec._id, requests: { $elemMatch: { _id: row._id, status: 'requested' } } },
      { $set: { 'requests.$.status': 'cancelled' }, $inc: { committedCents: -row.amountCents } },
      { new: true }
    );
    if (!claimed) throw new AppError(409, 'Only a pending request can be cancelled', 'INVALID_STATE');
    await auditAdapter.record({ action: 'pos.recovery_cancelled', entity: 'ShortageRecovery', entityId: rec._id, tenantId, userId });
    return claimed;
  });
}

export async function forSession({ tenantId, sessionId }) {
  return inTenant(tenantId, () => ShortageRecovery.findOne({ sessionId: oid(sessionId) }).lean());
}

export default { openForSession, request, approve, cancel, forSession };
