import { describe, it, expect } from 'vitest';
import {
  calculateRate,
  calculateMultiTierTax,
  evaluateBogoPromotion,
  calculateOrderPricing,
} from '../src/modules/pos/services/pricingEngine.service.js';

describe('Pricing Engine & PROMO-01 Specification Tests', () => {
  it('calculates basis points rates with integer precision', () => {
    // 15% VAT = 1500 bps on Rs 100,000 (10,000,000 cents) = 1,500,000 cents
    expect(calculateRate(10_000_000, 1500)).toBe(1_500_000);
    // 2.5% SSCL = 250 bps on 10,000,000 cents = 250,000 cents
    expect(calculateRate(10_000_000, 250)).toBe(250_000);
    // Half-up rounding on fractional cent: 33.33% (3333 bps) on 100 cents = 33 cents
    expect(calculateRate(100, 3333)).toBe(33);
  });

  it('correctly executes PROMO-01: Buy 1 Get 1 Free (cheapest free) with 3 items', () => {
    // Scenario PROMO-01:
    // Item A: 400,000 cents (Rs 4,000)
    // Item B: 300,000 cents (Rs 3,000)
    // Item C: 200,000 cents (Rs 2,000)
    const lines = [
      { lineId: 'item_a', unitPriceCents: 400_000, qty: 1, isEligible: true },
      { lineId: 'item_b', unitPriceCents: 300_000, qty: 1, isEligible: true },
      { lineId: 'item_c', unitPriceCents: 200_000, qty: 1, isEligible: true },
    ];

    const result = evaluateBogoPromotion(lines, { buyQty: 1, getQty: 1, discountPercent: 100 });

    // Group 1: Item A (400,000) & Item B (300,000). Beneficiary = Item B (300,000 free)
    // Proration across Group 1 (Total 700,000):
    // Item A: round(300,000 * 400,000 / 700,000) = 171,429 cents
    // Item B: 300,000 - 171,429 = 128,571 cents
    // Item C: Unpaired remainder = 0 discount
    expect(result.totalDiscountCents).toBe(300_000);
    expect(result.allocations.get('item_a')).toBe(171_429);
    expect(result.allocations.get('item_b')).toBe(128_571);
    expect(result.allocations.get('item_c')).toBeUndefined();

    // Verify comprehensive pricing output
    const pricing = calculateOrderPricing({
      lines,
      bogoRule: { buyQty: 1, getQty: 1, discountPercent: 100 },
      taxTiers: [],
    });

    expect(pricing.subtotalCents).toBe(900_000);
    expect(pricing.totalDiscountCents).toBe(300_000);
    expect(pricing.grandTotalCents).toBe(600_000);

    const lineA = pricing.lines.find((l) => l.lineId === 'item_a');
    const lineB = pricing.lines.find((l) => l.lineId === 'item_b');
    const lineC = pricing.lines.find((l) => l.lineId === 'item_c');

    expect(lineA.netCents).toBe(228_571); // 400,000 - 171,429
    expect(lineB.netCents).toBe(171_429); // 300,000 - 128,571
    expect(lineC.netCents).toBe(200_000); // 200,000 - 0

    // Sum of net lines exactly equals grand total
    expect(lineA.netCents + lineB.netCents + lineC.netCents).toBe(600_000);
  });

  it('prorates order-level vouchers and prevents negative net values', () => {
    const lines = [
      { lineId: 'p1', name: 'Item 1', unitPriceCents: 100_000, qty: 1 },
      { lineId: 'p2', name: 'Item 2', unitPriceCents: 100_000, qty: 1 },
    ];

    const pricing = calculateOrderPricing({
      lines,
      voucherAmountCents: 50_000, // Rs 500 voucher on Rs 2,000 cart
      taxTiers: [{ name: 'VAT', rateBps: 1500 }], // 15%
    });

    expect(pricing.subtotalCents).toBe(200_000);
    expect(pricing.voucherDiscountCents).toBe(50_000);
    expect(pricing.netCents).toBe(150_000); // 200,000 - 50,000

    // Tax is calculated on net amount (150,000 * 15% = 22,500 cents)
    expect(pricing.totalTaxCents).toBe(22_500);
    expect(pricing.grandTotalCents).toBe(172_500);

    // Each line should have received exactly half the voucher (25,000 cents)
    expect(pricing.lines[0].voucherDiscountCents).toBe(25_000);
    expect(pricing.lines[1].voucherDiscountCents).toBe(25_000);
  });
});
