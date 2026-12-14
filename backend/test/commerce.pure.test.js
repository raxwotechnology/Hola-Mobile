// Pure-logic tests: no database, no server. In the repo, change './pos/' to '../src/modules/pos/'.
import { describe, it, expect } from 'vitest';
import { calcFinal, normalizeDiscountPercent, capAmountDiscount } from '../src/modules/pos/pricing.js';
import { applyPromotions } from '../src/modules/pos/promotions.js';
import { transition, nextStatuses, codHandover } from '../src/modules/pos/orderFlow.js';
import { calcKoko, bucket } from '../src/modules/pos/koko.js';
import { sheetRow, shortage, requestRecovery } from '../src/modules/pos/reload.math.js';
import { daysOverdue, isOverdue, overdueSummary } from '../src/modules/pos/overdue.js';

describe('R40 PRICE-01 fee engine', () => {
  it('11,350 base with 3% method fee gives 340.50 and 11,690.50', () => {
    const r = calcFinal({ netCents: 1135000, tenders: [{ method: 'card', shareCents: 1135000 }], feeBps: { card: 300 } });
    expect(r).toEqual({ baseCents: 1135000, feeCents: 34050, finalCents: 1169050 });
  });
  it('base is net + shipping + tax', () => {
    const r = calcFinal({ netCents: 100000, shippingCents: 5000, taxCents: 10000, feeBps: {} });
    expect(r.baseCents).toBe(115000);
    expect(r.feeCents).toBe(0);
  });
  it('mixed tender: fee only on the fee-bearing share, rounded once', () => {
    // base 10,001: card share 3,333 at 3% = 99.99, koko share 6,668 at 10% = 666.8 -> total 766.79 -> 767 (once)
    const r = calcFinal({
      netCents: 10001,
      tenders: [{ method: 'card', shareCents: 3333 }, { method: 'cash', shareCents: 0 }, { method: 'koko', shareCents: 6668 }],
      feeBps: { card: 300, koko: 1000 },
    });
    expect(r.feeCents).toBe(767);
    expect(r.finalCents).toBe(10001 + 767);
  });
  it('rejects shares that do not add up to the base and fractional input', () => {
    expect(() => calcFinal({ netCents: 1000, tenders: [{ method: 'card', shareCents: 900 }], feeBps: { card: 300 } })).toThrow();
    expect(() => calcFinal({ netCents: 10.5 })).toThrow();
  });
  it('half-up on the exact boundary', () => {
    expect(calcFinal({ netCents: 50, tenders: [{ method: 'card', shareCents: 50 }], feeBps: { card: 100 } }).feeCents).toBe(1); // 0.5 -> 1
    expect(calcFinal({ netCents: 49, tenders: [{ method: 'card', shareCents: 49 }], feeBps: { card: 100 } }).feeCents).toBe(0); // 0.49 -> 0
  });
});

describe('baseline defect: discount over 100%', () => {
  it('150 is capped to 100 and flagged, never silently', () => {
    expect(normalizeDiscountPercent(150)).toEqual({ requested: 150, accepted: 100, capped: true, invalid: false });
    expect(normalizeDiscountPercent(-5).invalid).toBe(true);
    expect(normalizeDiscountPercent('abc').invalid).toBe(true);
    expect(normalizeDiscountPercent(12.5).capped).toBe(false);
  });
  it('amount discount never exceeds what it applies to', () => {
    expect(capAmountDiscount(9999, 5000)).toBe(5000);
    expect(capAmountDiscount(-1, 5000)).toBe(0);
  });
});

describe('R66 PROMO-01 promotion engine', () => {
  const bogo = { id: 'b1', name: 'Buy 1 get 1', type: 'buy_x_get_y', buyQty: 1, getQty: 1, priority: 1, stackable: true, target: { all: true } };
  const line = (key, price, qty) => ({ key, productId: key, unitPriceCents: price, qty });

  it('different unit prices: cheaper unit in each pair is free', () => {
    const r = applyPromotions([line('A', 10000, 2), line('B', 6000, 2)], [bogo]);
    expect(r.totalDiscountCents).toBe(10000 + 6000);
    expect(r.lines.find((l) => l.key === 'A').discountCents).toBe(10000);
    expect(r.lines.find((l) => l.key === 'B').discountCents).toBe(6000);
  });
  it('mixed pair: the 60 unit is free, not the 100 unit', () => {
    const r = applyPromotions([line('A', 10000, 1), line('B', 6000, 1)], [bogo]);
    expect(r.lines[0].discountCents).toBe(0);
    expect(r.lines[1].discountCents).toBe(6000);
  });
  it('quantity 4 -> 2 recomputes, no stale discount', () => {
    expect(applyPromotions([line('A', 10000, 4)], [bogo]).totalDiscountCents).toBe(20000);
    expect(applyPromotions([line('A', 10000, 2)], [bogo]).totalDiscountCents).toBe(10000);
    expect(applyPromotions([line('A', 10000, 1)], [bogo]).totalDiscountCents).toBe(0);
  });
  it('shows which rule changed each line', () => {
    const r = applyPromotions([line('A', 10000, 2)], [bogo]);
    expect(r.lines[0].trace).toEqual([{ ruleId: 'b1', name: 'Buy 1 get 1', discountCents: 10000 }]);
  });
  it('min order, percent, stacking precedence', () => {
    const pct = { id: 'p10', name: '10% off', type: 'percent', percentBps: 1000, priority: 2, stackable: true, minOrderCents: 5000, target: { all: true } };
    const excl = { id: 'x', name: 'Exclusive 20%', type: 'percent', percentBps: 2000, priority: 1, stackable: false, target: { all: true } };
    expect(applyPromotions([line('A', 4000, 1)], [pct]).totalDiscountCents).toBe(0); // under min order
    expect(applyPromotions([line('A', 10000, 1)], [pct]).totalDiscountCents).toBe(1000);
    const r = applyPromotions([line('A', 10000, 1)], [pct, excl]); // exclusive first, locks the line
    expect(r.totalDiscountCents).toBe(2000);
    expect(r.lines[0].trace.map((t) => t.ruleId)).toEqual(['x']);
  });
  it('stackable rules apply to what is left and total never exceeds gross', () => {
    const a = { id: 'a', name: 'A', type: 'percent', percentBps: 5000, priority: 1, stackable: true, target: { all: true } };
    const b = { id: 'b', name: 'B', type: 'fixed', fixedCents: 9000, priority: 2, stackable: true, target: { all: true } };
    const r = applyPromotions([line('A', 10000, 1)], [a, b]);
    expect(r.totalDiscountCents).toBe(10000);
  });
  it('targets by product', () => {
    const only = { id: 't', name: 'A only', type: 'percent', percentBps: 1000, priority: 1, stackable: true, target: { productIds: ['A'] } };
    const r = applyPromotions([line('A', 10000, 1), line('B', 10000, 1)], [only]);
    expect(r.lines.map((l) => l.discountCents)).toEqual([1000, 0]);
  });
});

describe('R35 order flow and R36 COD', () => {
  it('allows the main path and stock effects fire on the right edges', () => {
    expect(transition('pending', 'confirmed')).toEqual({ ok: true, effects: ['reserve_stock'] });
    expect(transition('packed', 'shipped').effects).toEqual(['fulfil_stock']);
    expect(transition('out_for_delivery', 'delivered').effects).toEqual([]);
    expect(transition('confirmed', 'cancelled').effects).toEqual(['release_stock']);
    expect(transition('pending', 'cancelled').effects).toEqual([]);
  });
  it('rejects skips and moves out of terminal states', () => {
    expect(transition('pending', 'shipped').ok).toBe(false);
    expect(transition('cancelled', 'confirmed').ok).toBe(false);
    expect(transition('returned', 'completed').ok).toBe(false);
    expect(nextStatuses('failed_attempt')).toEqual(['out_for_delivery', 'returned', 'cancelled']);
  });
  it('T08: variance is its own number and a driver cannot approve their own handover', () => {
    expect(codHandover({ expectedCents: 500000, handedOverCents: 495000, driverId: 'd1', receiverId: 'm1' }))
      .toEqual({ ok: true, varianceCents: -5000, codStatus: 'variance' });
    expect(codHandover({ expectedCents: 500000, handedOverCents: 500000, driverId: 'd1', receiverId: 'm1' }).codStatus).toBe('settled');
    expect(codHandover({ expectedCents: 1, handedOverCents: 1, driverId: 'd1', receiverId: 'd1' }).ok).toBe(false);
  });
});

describe('R39 Koko', () => {
  it('product 100,000 + 10%: customer pays 110,000, receivable 100,000, due after N days', () => {
    const k = calcKoko({ productCents: 10000000, surchargeBps: 1000, settlementDays: 7, soldAt: '2026-10-01T05:00:00Z' });
    expect(k.customerChargeCents).toBe(11000000);
    expect(k.receivableCents).toBe(10000000);
    expect(k.surchargeCents).toBe(1000000);
    expect(k.dueDate.toISOString().slice(0, 10)).toBe('2026-10-08');
  });
  it('late bucket', () => {
    expect(bucket({ status: 'awaiting', dueDate: '2026-10-01' }, new Date('2026-10-05'))).toBe('late');
    expect(bucket({ status: 'received', dueDate: '2026-10-01' }, new Date('2026-10-05'))).toBe('received');
  });
});

describe('R58-R63 reload sheet and cash', () => {
  it('T15: opening 20, added 10, closing 8 at 100 -> sold 22, gross 2,200, next opening 8', () => {
    expect(sheetRow({ opening: 20, added: 10, closing: 8, denominationCents: 10000 }))
      .toEqual({ sold: 22, grossCents: 220000, nextOpening: 8 });
  });
  it('closing above opening + added is rejected', () => {
    expect(() => sheetRow({ opening: 1, added: 1, closing: 5, denominationCents: 100 })).toThrow();
  });
  it('T16: expected 23,000, counted 22,500 -> short 500; recover 200 -> outstanding 300', () => {
    const s = shortage({ expectedCents: 2300000, countedCents: 2250000 });
    expect(s.shortCents).toBe(50000);
    const r = requestRecovery({ shortCents: s.shortCents, requestCents: 20000 });
    expect(r).toEqual({ ok: true, outstandingCents: 30000 });
  });
  it('recovery is capped at the unresolved shortage and cannot double-deduct', () => {
    expect(requestRecovery({ shortCents: 50000, alreadyRecoveredCents: 20000, requestCents: 40000 }))
      .toEqual({ ok: false, code: 'RECOVERY_EXCEEDS', maxCents: 30000 });
    expect(requestRecovery({ shortCents: 50000, alreadyRecoveredCents: 50000, requestCents: 1 }).ok).toBe(false);
  });
});

describe('R52 T13 HP overdue by local date with grace', () => {
  const sched = [
    { installmentNumber: 1, amountCents: 600000, paidAmountCents: 600000, status: 'paid', dueDate: '2026-08-20T00:00:00Z' },
    { installmentNumber: 2, amountCents: 600000, paidAmountCents: 600000, status: 'paid', dueDate: '2026-09-20T00:00:00Z' },
    { installmentNumber: 3, amountCents: 600000, paidAmountCents: 0, status: 'pending', dueDate: '2026-10-20T00:00:00Z' },
    { installmentNumber: 4, amountCents: 600000, paidAmountCents: 0, status: 'pending', dueDate: '2026-11-20T00:00:00Z' },
    { installmentNumber: 5, amountCents: 600000, paidAmountCents: 0, status: 'pending', dueDate: '2026-12-20T00:00:00Z' },
    { installmentNumber: 6, amountCents: 600000, paidAmountCents: 0, status: 'pending', dueDate: '2027-01-20T00:00:00Z' },
  ];
  it('45,000 total, advance 9,000, six x 6,000, two collected -> outstanding 24,000', () => {
    const outstanding = 4500000 - 900000 - sched.reduce((s, r) => s + (r.paidAmountCents || 0), 0);
    expect(outstanding).toBe(2400000);
  });
  it('overdue count equals the row list and honours grace', () => {
    const now = new Date('2026-10-23T05:00:00Z');
    const none = overdueSummary(sched, { graceDays: 5, now });
    expect(none.count).toBe(0); // 20th + 5 = 25th, not yet before the 23rd
    const one = overdueSummary(sched, { graceDays: 2, now });
    expect(one.count).toBe(1);
    expect(one.rows.length).toBe(one.count);
    expect(one.unpaidCents).toBe(600000);
  });
  it('uses the shop-local date, not the UTC instant', () => {
    // 2026-10-20T19:00Z is already 21 Oct 00:30 in Colombo
    const due = '2026-10-20T19:00:00Z';
    expect(daysOverdue({ dueDate: due, graceDays: 0, now: new Date('2026-10-22T02:00:00Z') })).toBe(1); // 22 Oct local vs due 21 Oct
    expect(isOverdue({ dueDate: due, graceDays: 1, now: new Date('2026-10-22T02:00:00Z') })).toBe(false);
  });
});

import { validateValues, mergeWithDefaults, DEFAULT_VALUES } from '../src/modules/pos/config.validate.js';
import { evaluateVoucher } from '../src/modules/pos/voucher.rules.js';

describe('R80 config validation', () => {
  it('defaults are valid', () => {
    expect(validateValues(mergeWithDefaults()).ok).toBe(true);
    expect(DEFAULT_VALUES.loyalty.earnBasis).toBe('paid'); // proposed, flagged in the UI and README
  });
  it('rejects bad rates, fractions and unknown time zones', () => {
    expect(validateValues(mergeWithDefaults({ feeBps: { card: 20000, koko: 0 } })).ok).toBe(false);
    expect(validateValues(mergeWithDefaults({ feeBps: { card: 2.5, koko: 0 } })).ok).toBe(false);
    expect(validateValues(mergeWithDefaults({ timezone: 'Mars/Base' })).ok).toBe(false);
    expect(validateValues(mergeWithDefaults({ maxDiscountPercent: 150 })).ok).toBe(false);
    expect(validateValues(mergeWithDefaults({ rounding: 'bankers' })).ok).toBe(false);
  });
  it('partial input keeps the other defaults', () => {
    const v = mergeWithDefaults({ feeBps: { card: 300 } });
    expect(v.feeBps).toEqual({ card: 300, koko: 0 });
    expect(v.kokoSettlementDays).toBe(7);
  });
});

describe('R64/R65 voucher rules', () => {
  const fixed = { kind: 'fixed', fixedCents: 1000, minOrderCents: 0, target: {} };
  const lines = [{ productId: 'A', unitPriceCents: 5000, qty: 1 }];
  it('fixed and percent discounts, never above the eligible amount', () => {
    expect(evaluateVoucher(fixed, { lines })).toEqual({ ok: true, discountCents: 1000 });
    expect(evaluateVoucher({ ...fixed, fixedCents: 99999 }, { lines }).discountCents).toBe(5000);
    expect(evaluateVoucher({ kind: 'percent', percentBps: 1000, target: {} }, { lines }).discountCents).toBe(500);
  });
  it('minimum order, validity window, targeting', () => {
    expect(evaluateVoucher({ ...fixed, minOrderCents: 6000 }, { lines }).code).toBe('MIN_ORDER');
    expect(evaluateVoucher({ ...fixed, validTo: '2026-01-01' }, { lines, now: new Date('2026-10-23') }).code).toBe('EXPIRED');
    expect(evaluateVoucher({ ...fixed, validFrom: '2027-01-01' }, { lines, now: new Date('2026-10-23') }).code).toBe('NOT_YET_VALID');
    expect(evaluateVoucher({ ...fixed, target: { productIds: ['B'] } }, { lines }).code).toBe('NOT_APPLICABLE');
    const two = [...lines, { productId: 'B', unitPriceCents: 2000, qty: 1 }];
    expect(evaluateVoucher({ kind: 'percent', percentBps: 5000, target: { productIds: ['B'] } }, { lines: two }).discountCents).toBe(1000);
  });
});

import { normalizeLkPhone, whatsappLink, verifyRecipient } from '../src/modules/pos/share.js';
import { addMonths, isValid, publicView, createLimiter } from '../src/modules/pos/warranty.rules.js';
import { applyCorrection } from '../src/modules/pos/plan.correction.js';

describe('R37 WhatsApp share', () => {
  it('normalises Sri Lankan numbers', () => {
    for (const p of ['0771234567', '+94 77 123 4567', '94771234567', '0094771234567', '771234567']) expect(normalizeLkPhone(p)).toBe('94771234567');
    expect(normalizeLkPhone('12345')).toBeNull();
    expect(normalizeLkPhone('0071234567')).toBeNull();
  });
  it('builds a link and escapes the text', () => {
    expect(whatsappLink({ phone: '0771234567', text: 'Invoice INV-1 & thanks' })).toBe('https://wa.me/94771234567?text=Invoice%20INV-1%20%26%20thanks');
    expect(whatsappLink({ phone: 'bad', text: 'x' })).toBeNull();
  });
  it('recipient must match unless an override reason is given', () => {
    expect(verifyRecipient({ invoicePhone: '0771234567', confirmedPhone: '+94771234567' })).toMatchObject({ ok: true, override: false });
    expect(verifyRecipient({ invoicePhone: '0771234567', confirmedPhone: '0712223334' }).code).toBe('RECIPIENT_MISMATCH');
    expect(verifyRecipient({ invoicePhone: '0771234567', confirmedPhone: '0712223334', overrideReason: 'Customer asked for his wife' })).toMatchObject({ ok: true, override: true });
    expect(verifyRecipient({ invoicePhone: '', confirmedPhone: 'zzz' }).code).toBe('INVALID_PHONE');
  });
});

describe('R42 warranty', () => {
  it('adds months without overflowing short months', () => {
    expect(addMonths('2026-01-31T00:00:00Z', 1).toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(addMonths('2026-10-23T00:00:00Z', 12).toISOString().slice(0, 10)).toBe('2027-10-23');
  });
  it('public view shows validity only and answers a missing or expired warranty the same way', () => {
    const w = { status: 'active', expiresAt: '2027-01-01', invoiceNumber: 'INV-9', customerSnapshot: { name: 'A' } };
    const v = publicView(w, new Date('2026-10-23'));
    expect(v).toEqual({ valid: true, expiresOn: '2027-01-01', message: expect.any(String) });
    expect(JSON.stringify(v)).not.toMatch(/INV-9|"A"/);
    expect(publicView(null)).toEqual(publicView({ ...w, expiresAt: '2020-01-01' }, new Date('2026-10-23')));
    expect(isValid({ ...w, status: 'void' }, new Date('2026-10-23'))).toBe(false);
  });
  it('limiter allows 5 per minute per key, then recovers', () => {
    let t = 0;
    const ok = createLimiter({ max: 5, windowMs: 60000, now: () => t });
    for (let i = 0; i < 5; i++) expect(ok('ip1')).toBe(true);
    expect(ok('ip1')).toBe(false);
    expect(ok('ip2')).toBe(true);
    t = 61000;
    expect(ok('ip1')).toBe(true);
  });
});

describe('R53 installment schedule correction', () => {
  const sched = [
    { installmentNumber: 1, amountCents: 600000, paidAmountCents: 600000, status: 'paid', dueDate: new Date('2026-09-20') },
    { installmentNumber: 2, amountCents: 600000, paidAmountCents: 100000, status: 'partial', dueDate: new Date('2026-10-20') },
    { installmentNumber: 3, amountCents: 600000, paidAmountCents: 0, status: 'pending', dueDate: new Date('2026-11-20') },
  ];
  const financed = 1800000;
  it('moves money between rows and keeps the total', () => {
    const r = applyCorrection(sched, [{ installmentNumber: 2, amountCents: 400000 }, { installmentNumber: 3, amountCents: 800000, dueDate: '2026-12-01' }], financed);
    expect(r.map((x) => x.amountCents)).toEqual([600000, 400000, 800000]);
    expect(new Date(r[2].dueDate).toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(sched[1].amountCents).toBe(600000); // input untouched
  });
  it('refuses to change a paid row, go below paid, change the total, or use bad input', () => {
    expect(() => applyCorrection(sched, [{ installmentNumber: 1, amountCents: 1 }], financed)).toThrow(/fully paid/);
    expect(() => applyCorrection(sched, [{ installmentNumber: 2, amountCents: 50000 }], financed)).toThrow(/already paid/);
    expect(() => applyCorrection(sched, [{ installmentNumber: 3, amountCents: 100 }], financed)).toThrow(/add up/);
    expect(() => applyCorrection(sched, [{ installmentNumber: 9, amountCents: 1 }], financed)).toThrow(/does not exist/);
    expect(() => applyCorrection(sched, [{ installmentNumber: 3, dueDate: 'nonsense' }], financed)).toThrow(/invalid date/);
    expect(() => applyCorrection(sched, [], financed)).toThrow();
  });
});
