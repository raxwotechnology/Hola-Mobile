/**
 * Promotion rule engine (R66). Pure. This is the hook the price engine calls:
 *   ctx.hooks.promotions || applyPromotions
 *
 * Rule: { id, name, type: 'percent'|'fixed'|'buy_x_get_y', priority, stackable,
 *         minOrderCents, target: { all?, productIds?, categoryIds? },
 *         percentBps, fixedCents, buyQty, getQty }
 * Line: { key, productId, categoryId, unitPriceCents, qty }
 *
 * Precedence: rules run in ascending `priority`. A rule with stackable:false that applies to
 * a line stops later rules from touching that line. Stackable rules apply to what is left.
 *
 * PROPOSED DEFAULT (not approved): for buy_x_get_y all eligible units are sorted by price
 * (highest first) and cut into groups of buyQty+getQty; in each full group the getQty
 * cheapest units are free. Confirm with the business before release.
 */
import { divHalfUp, BPS } from './pricing.js';

const matches = (rule, line) => {
  const t = rule.target || { all: true };
  if (t.all) return true;
  return (t.productIds || []).map(String).includes(String(line.productId))
    || (t.categoryIds || []).map(String).includes(String(line.categoryId));
};

export function applyPromotions(lines, rules, ctx = {}) {
  const grossOf = (l) => l.unitPriceCents * l.qty;
  const orderGross = lines.reduce((s, l) => s + grossOf(l), 0);
  const state = lines.map((l) => ({ key: l.key, grossCents: grossOf(l), discountCents: 0, locked: false, trace: [] }));
  const remaining = (i) => state[i].grossCents - state[i].discountCents;

  const sorted = [...(rules || [])].filter((r) => r.active !== false).sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  for (const rule of sorted) {
    if ((rule.minOrderCents || 0) > orderGross) continue;
    const eligible = lines.map((l, i) => i).filter((i) => !state[i].locked && matches(rule, lines[i]));
    if (!eligible.length) continue;

    const give = (i, cents) => {
      const c = Math.min(cents, remaining(i));
      if (c <= 0) return;
      state[i].discountCents += c;
      state[i].trace.push({ ruleId: rule.id, name: rule.name, discountCents: c });
      if (rule.stackable === false) state[i].locked = true;
    };

    if (rule.type === 'percent') {
      for (const i of eligible) give(i, divHalfUp(remaining(i) * rule.percentBps, BPS));
    } else if (rule.type === 'fixed') {
      for (const i of eligible) give(i, Math.min(rule.fixedCents, lines[i].unitPriceCents) * lines[i].qty);
    } else if (rule.type == 'buy_x_get_y') {
      const size = rule.buyQty + rule.getQty;
      const units = [];
      for (const i of eligible) for (let n = 0; n < lines[i].qty; n++) units.push({ i, price: lines[i].unitPriceCents });
      units.sort((a, b) => b.price - a.price);
      const perLine = new Map();
      for (let g = 0; g + size <= units.length; g += size) {
        for (const u of units.slice(g + rule.buyQty, g + size)) perLine.set(u.i, (perLine.get(u.i) || 0) + u.price);
      }
      for (const [i, cents] of perLine) give(i, cents);
    }
  }

  return {
    lines: state.map(({ key, discountCents, trace }) => ({ key, discountCents, trace })),
    totalDiscountCents: state.reduce((s, l) => s + l.discountCents, 0),
  };
}

export default { applyPromotions };
