import { calcFinal } from '../pricing.js';
import { applyPromotions } from '../promotions.js';
import * as configService from './config.service.js';
import * as promotionService from './promotion.service.js';

/**
 * Quote for the checkout screen: shows the surcharge BEFORE the customer confirms and returns the
 * config snapshot that must be stored on the invoice (priceSnapshot) so the printed amount equals the stored amount.
 * Promotions plug in through the hook (ctx.hooks.promotions || applyPromotions).
 */
export async function quote({ tenantId, lines, shippingCents = 0, taxCents = 0, tenders = null, hooks = {} }) {
  const cfg = await configService.getActive(tenantId);
  const rules = await promotionService.activeRules(tenantId);
  const promo = (hooks.promotions || applyPromotions)(lines, rules, { cfg });
  const gross = lines.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);
  const netCents = gross - promo.totalDiscountCents;
  const freeShip = cfg.values.freeDeliveryThresholdCents > 0 && netCents > cfg.values.freeDeliveryThresholdCents;
  const ship = freeShip ? 0 : shippingCents;
  const price = calcFinal({ netCents, shippingCents: ship, taxCents, tenders, feeBps: cfg.values.feeBps });
  return {
    ...price,
    netCents,
    shippingCents: ship,
    discountCents: promo.totalDiscountCents,
    lines: promo.lines,
    surchargeNotice: price.feeCents > 0 ? `A payment-method fee of ${price.feeCents} cents is added to this order.` : null,
    priceSnapshot: { configVersion: cfg.version, values: cfg.values, rulesApplied: promo.lines.flatMap((l) => l.trace) },
  };
}

export default { quote };
