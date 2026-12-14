import InstallmentPlan from '../models/InstallmentPlan.model.js';
import InstallmentPlanVersion from '../models/InstallmentPlanVersion.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { AppError, badRequest, notFound } from '../../../core/errors.js';
import { applyCorrection } from '../plan.correction.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

/**
 * R53: correct an installment schedule with version history. The new schedule is written with a conditional update on the
 * schedule we read (no lost update); the previous schedule is stored first. Paid rows and the financed total are protected.
 */
export async function correct({ tenantId, planId, changes, reason, userId }) {
  if (!String(reason || '').trim()) throw badRequest('A reason is required', 'REASON_REQUIRED');
  return inTenant(tenantId, async () => {
    const plan = await InstallmentPlan.findById(planId);
    if (!plan) throw badRequest('Plan not found');
    let next;
    try { next = applyCorrection(plan.schedule.map((r) => r.toObject()), changes, plan.financedAmountCents); }
    catch (e) { throw new AppError(422, e.message, 'INVALID_CORRECTION'); }

    const last = await InstallmentPlanVersion.findOne({ planId: plan._id }).sort({ version: -1 }).select('version').lean();
    const version = (last?.version || 0) + 1;
    await InstallmentPlanVersion.create({ planId: plan._id, version, scheduleBefore: plan.schedule.map((r) => r.toObject()), changes, reason, by: oid(userId) });

    const updated = await InstallmentPlan.findOneAndUpdate({ _id: plan._id, updatedAt: plan.updatedAt }, { $set: { schedule: next } }, { new: true });
    if (!updated) throw new AppError(409, 'The plan changed while you were editing it, reload and try again', 'PLAN_CHANGED');
    await auditAdapter.record({ action: 'pos.plan_corrected', entity: 'InstallmentPlan', entityId: plan._id, before: { version: version - 1 }, after: { version, changes }, reason, tenantId, userId });
    return { plan: updated, version };
  });
}

export async function history({ tenantId, planId }) {
  return inTenant(tenantId, () => InstallmentPlanVersion.find({ planId: oid(planId) }).sort({ version: -1 }).lean());
}

export default { correct, history };
