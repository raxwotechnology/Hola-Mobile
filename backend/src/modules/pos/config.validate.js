/** R80 commerce config: defaults and validation. Pure, so it is testable without a database. */
export const DEFAULT_VALUES = Object.freeze({
  currency: 'LKR',
  timezone: 'Asia/Colombo',
  taxBps: 0,
  freeDeliveryThresholdCents: 0, // 0 = never free
  deliveryFeeCents: 0,
  feeBps: { card: 0, koko: 0 },
  kokoSettlementDays: 7, // proposed default, confirm with the provider contract
  maxDiscountPercent: 100,
  installmentGraceDays: 0,
  loyalty: { earnBasis: 'paid', expiryDays: null }, // PROPOSED: business default is settled merchandise net, confirm
  rounding: 'half_up', // proposed until finance confirms
});

const isBps = (n) => Number.isInteger(n) && n >= 0 && n <= 10000;
const isCents = (n) => Number.isInteger(n) && n >= 0;

export function validateValues(v) {
  var errors = [];
  if (!v || typeof v !== 'object') return { ok: false, errors: ['values must be an object'] };
  if (typeof v.currency !== 'string' || !/^[A-Z]{3}$/.test(v.currency)) errors.push('currency must be a 3-letter code');
  try { new Intl.DateTimeFormat('en', { timeZone: v.timezone }); } catch { errors.push('timezone is not valid'); }
  if (!isBps(v.taxBps)) errors.push('taxBps must be whole basis points 0-10000');
  if (!isCents(v.freeDeliveryThresholdCents)) errors.push('freeDeliveryThresholdCents must be a non-negative integer');
  if (!isCents(v.deliveryFeeCents)) errors.push('deliveryFeeCents must be a non-negative integer');
  if (!v.feeBps || !isBps(v.feeBps.card) || !isBps(v.feeBps.koko)) errors.push('feeBps.card and feeBps.koko must be whole basis points 0-10000');
  if (!Number.isInteger(v.kokoSettlementDays) || v.kokoSettlementDays < 0 || v.kokoSettlementDays > 60) errors.push('kokoSettlementDays must be 0-60');
  if (!Number.isFinite(v.maxDiscountPercent) || v.maxDiscountPercent < 0 || v.maxDiscountPercent > 100) errors.push('maxDiscountPercent must be 0-100');
  if (!Number.isInteger(v.installmentGraceDays) || v.installmentGraceDays < 0 || v.installmentGraceDays > 30) errors.push('installmentGraceDays must be 0-30');
  if (!v.loyalty || !['paid', 'merchandise_net'].includes(v.loyalty.earnBasis)) errors.push('loyalty.earnBasis must be paid or merchandise_net');
  if (v.loyalty && v.loyalty.expiryDays != null && !(Number.isInteger(v.loyalty.expiryDays) && v.loyalty.expiryDays > 0)) errors.push('loyalty.expiryDays must be null or a positive integer');
  if (v.rounding !== 'half_up') errors.push('rounding: only half_up is supported until finance confirms another mode');
  return { ok: errors.length === 0, errors };
}

export const mergeWithDefaults = (partial = {}) => ({
  ...DEFAULT_VALUES,
  ...partial,
  feeBps: { ...DEFAULT_VALUES.feeBps, ...(partial.feeBps || {}) },
  loyalty: { ...DEFAULT_VALUES.loyalty, ...(partial.loyalty || {}) },
});
