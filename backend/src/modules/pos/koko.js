/**
 * Koko settlement maths (R39). Pure.
 * Koko is a CUSTOMER surcharge: the customer pays product + surcharge, the shop's receivable
 * from Koko is the PRODUCT amount, and the surcharge is Koko's, not shop revenue.
 * Example only, not a verified provider contract:
 *   product 100,000 + 10% -> customer pays 110,000, receivable 100,000, due after N days.
 */
import { divHalfUp, BPS } from './pricing.js';

export function calcKoko({ productCents, surchargeBps, settlementDays, soldAt }) {
  if (!Number.isInteger(productCents) || productCents <= 0) throw new RangeError('productCents must be a positive integer');
  const surchargeCents = divHalfUp(productCents * surchargeBps, BPS);
  var due = new Date(soldAt);
  due.setUTCDate(due.getUTCDate() + settlementDays);
  return {
    productCents,
    surchargeCents,
    customerChargeCents: productCents + surchargeCents,
    receivableCents: productCents,
    dueDate: due,
  };
}

/** Dashboard filters; "today" is a Date, due comparison is by whole UTC day. */
export function bucket(row, today = new Date()) {
  if (row.status === 'received') return 'received';
  if (row.status === 'reversed') return 'awaiting';
  const day = (d) => Math.floor(new Date(d).getTime() / 86400000);
  const delta = day(row.dueDate) - day(today);
  if (delta < 0) return 'late';
  return 'awaiting';
}

export const dueWithinDays = (row, days, today = new Date()) => {
  if (row.status === 'received') return false;
  const ms = new Date(row.dueDate) - today;
  return ms >= 0 && ms <= days * 86400000;
};

export default { calcKoko, bucket, dueWithinDays };
