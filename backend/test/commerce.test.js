// DB tests for the commerce additions. They follow the repo's own pattern (vitest, helpers.js, api.js, tenant shop).
// NOT RUN where this file was written: they need the Cellivo repo (helpers, src/core, inventory) and a MongoDB.
// In the repo, change './pos/' / './' imports to '../src/modules/pos/...' as in the other pos tests.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup } from './api.js';
import User from '../src/modules/users/User.model.js';
import Role from '../src/modules/roles/Role.model.js';
import Tenant from '../src/modules/tenants/Tenant.model.js';
import { seedStock } from '../src/modules/inventory/test/stockSeed.js';
import { runWithContext, runAsPlatform } from '../src/core/tenantContext.js';
import LedgerEntry from '../src/modules/pos/models/LedgerEntry.model.js';
import Order from '../src/modules/pos/models/Order.model.js';
import * as configService from '../src/modules/pos/services/config.service.js';
import * as orderService from '../src/modules/pos/services/order.service.js';
import * as deliveryService from '../src/modules/pos/services/delivery.service.js';
import * as kokoService from '../src/modules/pos/services/koko.service.js';
import * as voucherService from '../src/modules/pos/services/voucher.service.js';
import * as reloadService from '../src/modules/pos/services/reload.service.js';
import * as recoveryService from '../src/modules/pos/services/recovery.service.js';
import * as warrantyService from '../src/modules/pos/services/warranty.service.js';
import * as shareService from '../src/modules/pos/services/share.service.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const newId = () => new mongoose.Types.ObjectId();

async function setupShop(email = 'commerce@shop.lk') {
  const s = await signup(email, 'Commerce Shop');
  const me = (await api('get', '/api/auth/me', s.token)).body.data;
  const tenantId = me.tenant._id;
  const branchId = me.tenant.mainBranchId || me.branchIds?.[0];
  await runAsPlatform(async () => {
    await Tenant.findByIdAndUpdate(tenantId, { plan: 'pro', subscriptionStatus: 'active' });
    const owner = await Role.findOne({ tenantId, key: 'owner' });
    await User.findByIdAndUpdate(me._id, { approvalPinHash: await bcrypt.hash('1234', 10), roleId: owner._id });
  });
  await runWithContext({ tenantId }, () =>
    seedStock([
      { branchId, barcode: 'BC-CASE-1', name: 'Silicone Case', sellingPriceCents: 5000, costPriceCents: 2000, qty: 50 },
      { branchId, barcode: 'BC-PHONE-1', name: 'Test Phone', sellingPriceCents: 100000, costPriceCents: 80000, qty: 3, imeiList: [{ imei: '356938035643809', status: 'in_stock' }, { imei: '490154203237518', status: 'in_stock' }] },
    ])
  );
  return { token: s.token, tenantId, branchId, userId: me._id };
}

async function checkout(shop, cents = 5000, extra = {}) {
  const r = await api('post', '/api/pos/checkout', shop.token).send({
    lines: [{ name: 'Silicone Case', barcode: 'BC-CASE-1', qty: 1, unitPriceCents: cents }],
    payments: [{ method: 'cash', amountCents: cents }],
    ...extra,
  });
  expect(r.status).toBe(201);
  return r.body.data;
}

describe('R80 commerce config', () => {
  it('saves versions; an invalid save keeps the active version', async () => {
    const { tenantId, userId } = await setupShop();
    await configService.saveNewVersion({ tenantId, values: { feeBps: { card: 300, koko: 1000 } }, userId });
    await expect(configService.saveNewVersion({ tenantId, values: { feeBps: { card: 99999, koko: 0 } }, userId })).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
    const active = await configService.getActive(tenantId);
    expect(active.version).toBe(1);
    expect(active.values.feeBps.card).toBe(300);
    const v2 = await configService.saveNewVersion({ tenantId, values: { feeBps: { card: 250, koko: 1000 } }, userId });
    expect(v2.version).toBe(2);
    expect((await configService.listVersions(tenantId)).length).toBe(2);
  });
});

describe('baseline defect: discount above 100%', () => {
  it('checkout refuses 150% with a clear message instead of silently capping', async () => {
    const shop = await setupShop();
    const r = await api('post', '/api/pos/checkout', shop.token).send({
      lines: [{ name: 'Silicone Case', barcode: 'BC-CASE-1', qty: 1, unitPriceCents: 5000, discountPercent: 150 }],
      payments: [{ method: 'cash', amountCents: 0 }],
    });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('V-06');
  });
});

describe('T07 order created once, status moves once', () => {
  it('a repeated submit gives one order; two concurrent confirms give one effect', async () => {
    const shop = await setupShop();
    const inv = await checkout(shop);
    const [a, b] = await Promise.all([
      orderService.ensureOrderForInvoice({ tenantId: shop.tenantId, invoiceId: inv._id, channel: 'web' }),
      orderService.ensureOrderForInvoice({ tenantId: shop.tenantId, invoiceId: inv._id, channel: 'web' }),
    ]);
    expect(String(a._id)).toBe(String(b._id));
    expect(await runWithContext({ tenantId: shop.tenantId }, () => Order.countDocuments({}))).toBe(1);

    await Promise.allSettled([
      orderService.changeStatus({ tenantId: shop.tenantId, orderId: a._id, to: 'confirmed', userId: shop.userId }),
      orderService.changeStatus({ tenantId: shop.tenantId, orderId: a._id, to: 'confirmed', userId: shop.userId }),
    ]);
    const o = await runWithContext({ tenantId: shop.tenantId }, () => Order.findById(a._id).lean());
    expect(o.orderStatus).toBe('confirmed');
    expect(o.stockReserved).toBe(true);
    expect(o.history.filter((h) => h.to === 'confirmed').length).toBe(1);
    await expect(orderService.changeStatus({ tenantId: shop.tenantId, orderId: a._id, to: 'delivered' })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });
});

describe('T08 COD handover', () => {
  it('variance is its own number, delivery stays delivered, a driver cannot receive their own cash, handover posts once', async () => {
    const shop = await setupShop();
    const inv = await checkout(shop, 50000);
    const driverId = newId();
    const order = await orderService.ensureOrderForInvoice({ tenantId: shop.tenantId, invoiceId: inv._id, channel: 'web', isCod: true, codExpectedCents: 50000, userId: shop.userId });
    await orderService.changeStatus({ tenantId: shop.tenantId, orderId: order._id, to: 'confirmed', userId: shop.userId });
    const job = await deliveryService.assign({ tenantId: shop.tenantId, orderId: order._id, driverId, userId: shop.userId });
    await deliveryService.startRoute({ tenantId: shop.tenantId, jobId: job._id, userId: driverId });
    await expect(deliveryService.deliver({ tenantId: shop.tenantId, jobId: job._id, userId: driverId })).rejects.toMatchObject({ code: 'PROOF_REQUIRED' });
    await deliveryService.deliver({ tenantId: shop.tenantId, jobId: job._id, userId: driverId, proofUrl: 'https://example.test/proof.jpg' });

    await expect(deliveryService.confirmCodHandover({ tenantId: shop.tenantId, jobId: job._id, receiverId: driverId, handedOverCents: 50000 })).rejects.toMatchObject({ code: 'COD_RECEIVER_INVALID' });
    const done = await deliveryService.confirmCodHandover({ tenantId: shop.tenantId, jobId: job._id, receiverId: shop.userId, handedOverCents: 45000 });
    expect(done.cod.varianceCents).toBe(-5000);
    expect(done.cod.status).toBe('variance');
    await deliveryService.confirmCodHandover({ tenantId: shop.tenantId, jobId: job._id, receiverId: shop.userId, handedOverCents: 45000 }); // repeat
    const o = await runWithContext({ tenantId: shop.tenantId }, () => Order.findById(order._id).lean());
    expect(o.orderStatus).toBe('delivered');
    expect(o.codStatus).toBe('variance');
    const entries = await runWithContext({ tenantId: shop.tenantId }, () => LedgerEntry.find({ referenceType: 'cod_handover' }).lean());
    expect(entries.length).toBe(1);
  });
  it('a driver sees only their own jobs', async () => {
    const shop = await setupShop();
    const inv = await checkout(shop);
    const d1 = newId(); const d2 = newId();
    const order = await orderService.ensureOrderForInvoice({ tenantId: shop.tenantId, invoiceId: inv._id });
    await orderService.changeStatus({ tenantId: shop.tenantId, orderId: order._id, to: 'confirmed' });
    const job = await deliveryService.assign({ tenantId: shop.tenantId, orderId: order._id, driverId: d1, userId: shop.userId });
    expect((await deliveryService.myJobs({ tenantId: shop.tenantId, driverId: d1 })).length).toBe(1);
    expect((await deliveryService.myJobs({ tenantId: shop.tenantId, driverId: d2 })).length).toBe(0);
    await expect(deliveryService.startRoute({ tenantId: shop.tenantId, jobId: job._id, userId: d2 })).rejects.toMatchObject({ code: 'NOT_YOUR_JOB' });
  });
});

describe('T11 Koko settlement', () => {
  it('repeat confirmation clears once, deposit must match, undo is a tracked reversal', async () => {
    const shop = await setupShop();
    await configService.saveNewVersion({ tenantId: shop.tenantId, values: { feeBps: { card: 0, koko: 1000 }, kokoSettlementDays: 7 }, userId: shop.userId });
    const inv = await checkout(shop, 10000000);
    const row = await kokoService.createForInvoice({ tenantId: shop.tenantId, invoiceId: inv._id, productCents: 10000000 });
    expect(row.customerChargeCents).toBe(11000000);
    expect(row.receivableCents).toBe(10000000);

    await expect(kokoService.markReceived({ tenantId: shop.tenantId, ids: [row._id], bankReference: 'BANK-1', depositCents: 1, userId: shop.userId })).rejects.toMatchObject({ code: 'DEPOSIT_MISMATCH' });
    await kokoService.markReceived({ tenantId: shop.tenantId, ids: [row._id], bankReference: 'BANK-1', depositCents: 10000000, userId: shop.userId });
    const again = await kokoService.markReceived({ tenantId: shop.tenantId, ids: [row._id], bankReference: 'BANK-1', depositCents: 10000000, userId: shop.userId });
    expect(again.alreadyReceived).toBe(1);
    let entries = await runWithContext({ tenantId: shop.tenantId }, () => LedgerEntry.find({ referenceType: 'koko_settlement' }).lean());
    expect(entries.length).toBe(1);

    await kokoService.undoReceived({ tenantId: shop.tenantId, id: row._id, reason: 'Wrong deposit matched', userId: shop.userId });
    await kokoService.undoReceived({ tenantId: shop.tenantId, id: row._id, reason: 'again', userId: shop.userId }); // repeat undo
    entries = await runWithContext({ tenantId: shop.tenantId }, () => LedgerEntry.find({ $or: [{ referenceType: 'koko_settlement' }, { referenceType: 'void' }] }).lean());
    expect(entries.length).toBe(2); // original (voided) + one reversal
    const list = await kokoService.list({ tenantId: shop.tenantId, filter: 'awaiting' });
    expect(list.rows.length).toBe(1);
  });
});

describe('T06 vouchers', () => {
  it('two checkouts race for the last use: one wins; release frees it; commit is idempotent', async () => {
    const shop = await setupShop();
    await voucherService.saveTemplate({ tenantId: shop.tenantId, key: 'welcome', data: { name: 'Welcome', kind: 'fixed', fixedCents: 1000, usageLimit: 1 } });
    const [v] = await voucherService.issue({ tenantId: shop.tenantId, key: 'welcome' });
    const lines = [{ productId: 'p1', unitPriceCents: 5000, qty: 1 }];
    const results = await Promise.allSettled([
      voucherService.reserve({ tenantId: shop.tenantId, code: v.code, ref: 'cart-A', lines }),
      voucherService.reserve({ tenantId: shop.tenantId, code: v.code, ref: 'cart-B', lines }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
    const winner = results.find((r) => r.status === 'fulfilled').value.ref;
    const loser = winner === 'cart-A' ? 'cart-B' : 'cart-A';

    await voucherService.release({ tenantId: shop.tenantId, code: v.code, ref: winner });
    await voucherService.reserve({ tenantId: shop.tenantId, code: v.code, ref: loser, lines });
    const inv = newId();
    await voucherService.commit({ tenantId: shop.tenantId, code: v.code, ref: loser, invoiceId: inv, amountCents: 1000 });
    await voucherService.commit({ tenantId: shop.tenantId, code: v.code, ref: loser, invoiceId: inv, amountCents: 1000 });
    const h = await voucherService.history({ tenantId: shop.tenantId, code: v.code });
    expect(h.usedCount).toBe(1);
    expect(h.reservedCount).toBe(0);
    expect(h.redemptions.length).toBe(1);
    await expect(voucherService.reserve({ tenantId: shop.tenantId, code: v.code, ref: 'cart-C', lines })).rejects.toMatchObject({ code: 'VOUCHER_EXHAUSTED' });
  });
  it('a new template version does not change vouchers already issued', async () => {
    const shop = await setupShop();
    await voucherService.saveTemplate({ tenantId: shop.tenantId, key: 'ten', data: { name: 'Ten', kind: 'fixed', fixedCents: 1000, usageLimit: 5 } });
    const [v] = await voucherService.issue({ tenantId: shop.tenantId, key: 'ten' });
    await voucherService.saveTemplate({ tenantId: shop.tenantId, key: 'ten', data: { name: 'Ten', kind: 'fixed', fixedCents: 2000, usageLimit: 5 } });
    const q = await voucherService.validate({ tenantId: shop.tenantId, code: v.code, lines: [{ unitPriceCents: 5000, qty: 1 }] });
    expect(q.discountCents).toBe(1000);
  });
  it('tenant isolation: another shop cannot use this code', async () => {
    const a = await setupShop('a@shop.lk');
    const b = await setupShop('b@shop.lk');
    await voucherService.saveTemplate({ tenantId: a.tenantId, key: 'x1', data: { name: 'X', kind: 'fixed', fixedCents: 100, usageLimit: 1 } });
    const [v] = await voucherService.issue({ tenantId: a.tenantId, key: 'x1' });
    await expect(voucherService.validate({ tenantId: b.tenantId, code: v.code, lines: [{ unitPriceCents: 500, qty: 1 }] })).rejects.toMatchObject({ code: 'VOUCHER_NOT_FOUND' });
  });
});

describe('T15 reload sheet and R61 distributor payment', () => {
  it('opening 20, added 10, closing 8 at 100 -> sold 22, gross 2,200; next day opens at 8', async () => {
    const shop = await setupShop();
    const base = { tenantId: shop.tenantId, branchId: shop.branchId, operator: 'Dialog', userId: shop.userId };
    const s1 = await reloadService.openSheet({ ...base, date: '2026-10-21', denominationsCents: [10000], firstOpening: { 10000: 20 } });
    await reloadService.addStock({ tenantId: shop.tenantId, sheetId: s1._id, denominationCents: 10000, qty: 10, userId: shop.userId });
    const closed = await reloadService.closeSheet({ tenantId: shop.tenantId, sheetId: s1._id, closing: { 10000: 8 }, userId: shop.userId });
    expect(closed.rows[0].sold).toBe(22);
    expect(closed.rows[0].grossCents).toBe(220000);
    const s2 = await reloadService.openSheet({ ...base, date: '2026-10-22' });
    expect(s2.rows[0].opening).toBe(8);
    await expect(reloadService.reopenSheet({ tenantId: shop.tenantId, sheetId: s1._id, reason: 'miscount', userId: shop.userId })).rejects.toMatchObject({ code: 'LATER_SHEET_EXISTS' });
  });
  it('a reversal happens once; a distributor payment retried with the same key posts once as an asset', async () => {
    const shop = await setupShop();
    const t = await reloadService.recordTransaction({ tenantId: shop.tenantId, branchId: shop.branchId, operator: 'Dialog', denominationCents: 10000, qty: 2, cashierId: shop.userId, idempotencyKey: 'k1' });
    const t2 = await reloadService.recordTransaction({ tenantId: shop.tenantId, branchId: shop.branchId, operator: 'Dialog', denominationCents: 10000, qty: 2, cashierId: shop.userId, idempotencyKey: 'k1' });
    expect(String(t._id)).toBe(String(t2._id));
    const r1 = await reloadService.reverseTransaction({ tenantId: shop.tenantId, transactionId: t._id, reason: 'wrong number', cashierId: shop.userId });
    const r2 = await reloadService.reverseTransaction({ tenantId: shop.tenantId, transactionId: t._id, reason: 'wrong number', cashierId: shop.userId });
    expect(String(r1._id)).toBe(String(r2._id));

    const p = { tenantId: shop.tenantId, branchId: shop.branchId, operator: 'Dialog', amountCents: 500000, method: 'bank_transfer', userId: shop.userId, idempotencyKey: 'pay-1' };
    await reloadService.payDistributor(p);
    await reloadService.payDistributor(p);
    const entries = await runWithContext({ tenantId: shop.tenantId }, () => LedgerEntry.find({ referenceType: 'reload_float' }).lean());
    expect(entries.length).toBe(1);
    expect(entries[0].lines.find((l) => l.accountCode === '1070').debit).toBe(500000);
  });
});

describe('T16 / CASH-01 shortage recovery', () => {
  it('expected 23,000 counted 22,500 -> short 500; recover 200 then 300; more is refused; self-approval is refused', async () => {
    const shop = await setupShop();
    const open = await api('post', '/api/pos/finance/drawer/open', shop.token).send({ openingFloatCents: 2300000 });
    const close = await api('post', `/api/pos/finance/drawer/close`, shop.token).send({ sessionId: open.body.data._id, countedCashCents: 2250000 });
    expect(close.status).toBe(200);
    const sessionId = open.body.data._id;

    const r1 = await recoveryService.request({ tenantId: shop.tenantId, sessionId, amountCents: 20000, userId: shop.userId });
    expect(r1.committedCents).toBe(20000);
    await expect(recoveryService.request({ tenantId: shop.tenantId, sessionId, amountCents: 40000, userId: shop.userId })).rejects.toMatchObject({ code: 'RECOVERY_EXCEEDS' });
    await recoveryService.request({ tenantId: shop.tenantId, sessionId, amountCents: 30000, userId: shop.userId });
    await expect(recoveryService.request({ tenantId: shop.tenantId, sessionId, amountCents: 1, userId: shop.userId })).rejects.toMatchObject({ code: 'RECOVERY_EXCEEDS' });

    const rec = await recoveryService.forSession({ tenantId: shop.tenantId, sessionId });
    await expect(recoveryService.approve({ tenantId: shop.tenantId, sessionId, requestId: rec.requests[0]._id, approverId: shop.userId })).rejects.toMatchObject({ code: 'SELF_APPROVAL' });
    const approved = await recoveryService.approve({ tenantId: shop.tenantId, sessionId, requestId: rec.requests[0]._id, approverId: newId() });
    expect(approved.requests[0].status).toBe('approved');
  });
});


describe('R42 warranty', () => {
  it('is created once per IMEI, public lookup shows validity only, claims need an active warranty', async () => {
    const shop = await setupShop();
    const r = await api('post', '/api/pos/checkout', shop.token).send({
      lines: [{ name: 'Test Phone', barcode: 'BC-PHONE-1', imei: '356938035643809', qty: 1, unitPriceCents: 100000 }],
      payments: [{ method: 'cash', amountCents: 100000 }],
    });
    expect(r.status).toBe(201);
    const invId = r.body.data._id;
    const [w] = await warrantyService.createForInvoice({ tenantId: shop.tenantId, invoiceId: invId, termMonths: 12 });
    await warrantyService.createForInvoice({ tenantId: shop.tenantId, invoiceId: invId, termMonths: 12 });
    expect((await warrantyService.getByImei({ tenantId: shop.tenantId, imei: '356938035643809' })).length).toBe(1);

    const pub = await warrantyService.publicLookup({ tenantId: shop.tenantId, imei: '356938035643809' });
    expect(pub.valid).toBe(true);
    expect(JSON.stringify(pub)).not.toMatch(/INV-|Test Phone/);
    expect(await warrantyService.publicLookup({ tenantId: shop.tenantId, imei: '000000000000000' })).toEqual(await warrantyService.publicLookup({ tenantId: shop.tenantId, imei: '123' }));

    const claimed = await warrantyService.addClaim({ tenantId: shop.tenantId, warrantyId: w._id, issue: 'Screen flicker', userId: shop.userId });
    expect(claimed.claims.length).toBe(1);
    await warrantyService.resolveClaim({ tenantId: shop.tenantId, warrantyId: w._id, claimId: claimed.claims[0]._id, status: 'resolved', resolution: 'Panel replaced', userId: shop.userId });
    await expect(warrantyService.resolveClaim({ tenantId: shop.tenantId, warrantyId: w._id, claimId: claimed.claims[0]._id, status: 'rejected', userId: shop.userId })).rejects.toMatchObject({ code: 'CLAIM_NOT_OPEN' });
  });
});

describe('R37 WhatsApp share', () => {
  it('needs the number typed back; a different number needs a reason', async () => {
    const shop = await setupShop();
    const inv = await checkout(shop);
    // walk-in invoice has no phone on file, so any valid number needs a reason
    await expect(shareService.invoiceShareLink({ tenantId: shop.tenantId, invoiceId: inv._id, confirmedPhone: '0771234567' })).rejects.toMatchObject({ code: 'RECIPIENT_MISMATCH' });
    const ok = await shareService.invoiceShareLink({ tenantId: shop.tenantId, invoiceId: inv._id, confirmedPhone: '0771234567', overrideReason: 'Customer asked for it' });
    expect(ok.url).toMatch(/^https:\/\/wa\.me\/94771234567\?text=/);
    expect(ok.override).toBe(true);
  });
});
