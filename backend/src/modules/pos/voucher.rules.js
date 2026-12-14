/** R64/R65 voucher evaluation. Pure. `snapshot` is the template as it was when the voucher was issued. */
import { divHalfUp, BPS } from './pricing.js';

export function evaluateVoucher(snapshot, { lines = [], now = new Date() }) {
  const gross = lines.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);
  if (snapshot.validFrom && new Date(snapshot.validFrom) > now) return { ok: false, code: 'NOT_YET_VALID' };
  if (snapshot.validTo && new Date(snapshot.validTo) < now) return { ok: false, code: 'EXPIRED' };
  if ((snapshot.minOrderCents || 0) > gross) return { ok: false, code: 'MIN_ORDER', minOrderCents: snapshot.minOrderCents };

  const t = snapshot.target || {};
  const restricted = (t.productIds?.length || 0) + (t.categoryIds?.length || 0) > 0;
  const eligible = restricted
    ? lines.filter((l) => (t.productIds || []).map(String).includes(String(l.productId)) || t.categoryIds.map(String).includes(String(l.categoryId)))
    : lines;
  const base = eligible.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);
  if (base <= 0) return { ok: false, code: 'NOT_APPLICABLE' };

  const raw = snapshot.kind === 'percent' ? divHalfUp(base * snapshot.percentBps, BPS) : snapshot.fixedCents;
  return { ok: true, discountCents: Math.min(raw, base) };
}
