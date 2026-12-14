/**
 * Overdue by LOCAL date with a grace period (HP / installments, R52).
 * An installment is overdue when dueDate + graceDays is before today, both as shop-local dates.
 * Fixes the old check that compared UTC timestamps.
 */
export const DEFAULT_TZ = 'Asia/Colombo';

/** 'YYYY-MM-DD' of an instant in a time zone. */
export function localDateKey(date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date));
}

const dayNumber = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

/** Days past (due + grace) in local dates; 0 when not overdue. */
export function daysOverdue({ dueDate, graceDays = 0, now = new Date(), tz = DEFAULT_TZ }) {
  var diff = dayNumber(localDateKey(now, tz)) - (dayNumber(localDateKey(dueDate, tz)) + graceDays);
  return diff > 0 ? diff : 0;
}

export const isOverdue = (args) => daysOverdue(args) > 0;

/** Summary that must always equal the overdue row list. */
export function overdueSummary(schedule, { graceDays = 0, now = new Date(), tz = DEFAULT_TZ } = {}) {
  const rows = schedule
    .filter((r) => r.status !== 'paid')
    .map((r) => ({ ...r, unpaidCents: r.amountCents - (r.paidAmountCents || 0), daysOverdue: daysOverdue({ dueDate: r.dueDate, graceDays, now, tz }) }))
    .filter((r) => r.daysOverdue > 0);
  return { count: rows.length, unpaidCents: rows.reduce((s, r) => s + r.unpaidCents, 0), rows };
}

export default { localDateKey, daysOverdue, isOverdue, overdueSummary, DEFAULT_TZ };
