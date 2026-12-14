// TEMP: replace with Nipun's payroll deduction hook (R18/R63).
// Contract: schedule ONE deduction for an employee, keyed so a repeat call never deducts twice.
// Until the real service exists this only records the request in the audit log and reports `scheduled: false`.
import * as audit from './audit.adapter.js';

export async function scheduleDeduction({ tenantId, employeeId, amountCents, reason, sourceKey, userId = null }) {
  await audit.record({
    action: 'pos.payroll_deduction_requested',
    entity: 'ShortageRecovery',
    entityId: sourceKey,
    after: { employeeId: String(employeeId), amountCents, reason },
    tenantId,
    userId,
  });
  return { scheduled: false, sourceKey, note: 'TODO: payroll service not connected' };
}

export default { scheduleDeduction };
