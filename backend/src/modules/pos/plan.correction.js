/**
 * R53 HP / installment schedule correction. Pure.
 * Only unpaid or part-paid rows can change; a row can never go below what was already paid; the schedule must still
 * add up to the financed amount, so a correction moves money between instalments but never deletes debt.
 */
export function applyCorrection(schedule, changes, financedAmountCents) {
  if (!Array.isArray(changes) || !changes.length) throw new RangeError('No changes given');
  const next = schedule.map((r) => ({ ...r }));
  for (const c of changes) {
    const row = next.find((r) => r.installmentNumber == c.installmentNumber);
    if (!row) throw new RangeError(`Installment ${c.installmentNumber} does not exist`);
    if (row.status === 'paid') throw new RangeError(`Installment ${c.installmentNumber} is fully paid and cannot change`);
    if (c.amountCents !== undefined) {
      if (!Number.isInteger(c.amountCents) || c.amountCents < (row.paidAmountCents || 0)) throw new RangeError(`Installment ${c.installmentNumber} cannot be lower than what was already paid`);
      row.amountCents = c.amountCents;
    }
    if (c.dueDate !== undefined) {
      const d = new Date(c.dueDate);
      if (Number.isNaN(d.getTime())) throw new RangeError(`Installment ${c.installmentNumber} has an invalid date`);
      row.dueDate = d;
    }
  }
  const total = next.reduce((s, r) => s + r.amountCents, 0);
  if (total !== financedAmountCents) throw new RangeError(`The schedule must still add up to ${financedAmountCents}; it adds up to ${total}`);
  return next;
}
