/**
 * Price and fee engine (R40). Pure, integer minor units, rates in basis points.
 *
 *   net   = eligible lines minus approved discounts   (passed in)
 *   base  = net + shipping + tax
 *   fee   = sum over fee-bearing tenders of (tender share of base x method rate)
 *   final = base + fee
 *
 * The fee is accumulated as an exact numerator and rounded ONCE (half-up), so mixed tender
 * never drifts by a cent per tender. Koko is a customer surcharge: it is added to what the
 * customer pays but is not shop revenue (see koko.js for the receivable).
 */
export const BPS = 10000;

/** Half-up integer division for non-negative integers. */
export function divHalfUp(numerator, denominator) {
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

const isInt = (n) => Number.isInteger(n);

export function calcFinal({
  netCents,
  shippingCents = 0,
  taxCents = 0,
  tenders = null, // [{ method, shareCents }] shares of BASE; omitted = one non-fee tender
  feeBps = {}, // { card: 300, koko: 1000 }
}) {
  for (const [k, v] of Object.entries({ netCents, shippingCents, taxCents })) {
    if (!isInt(v) || v < 0) throw new RangeError(`${k} must be a non-negative integer (cents)`);
  }
  var baseCents = netCents + shippingCents + taxCents;
  const parts = tenders && tenders.length ? tenders : [{ method: 'cash', shareCents: baseCents }];

  let sum = 0;
  let numerator = 0;
  for (const t of parts) {
    if (!isInt(t.shareCents) || t.shareCents < 0) throw new RangeError('tender share must be a non-negative integer');
    const bps = feeBps[t.method] ?? 0;
    if (!isInt(bps) || bps < 0) throw new RangeError(`fee rate for ${t.method} must be whole basis points`);
    sum += t.shareCents;
    numerator += t.shareCents * bps;
  }
  if (sum !== baseCents) throw new RangeError(`tender shares (${sum}) must add up to the base (${baseCents})`);

  const feeCents = divHalfUp(numerator, BPS);
  return { baseCents, feeCents, finalCents: baseCents + feeCents };
}

/**
 * Discount input check shared by server and UI: a percent above 100 is never accepted silently.
 * Returns the accepted value so the UI can show exactly what will be applied.
 */
export function normalizeDiscountPercent(input) {
  const requested = Number(input);
  if (!Number.isFinite(requested) || requested < 0) return { requested: 0, accepted: 0, capped: false, invalid: true };
  const accepted = Math.min(requested, 100);
  return { requested, accepted, capped: accepted !== requested, invalid: false };
}

/** An amount discount can never exceed what it is applied to. */
export function capAmountDiscount(amountCents, ofCents) {
  return Math.max(0, Math.min(Math.round(Number(amountCents) || 0), ofCents));
}
