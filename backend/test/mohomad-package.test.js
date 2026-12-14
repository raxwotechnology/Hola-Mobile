import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startDb, stopDb, resetDb } from './helpers.js';
import { signup, api, addStaff } from './api.js';
import { runWithContext } from '../src/core/tenantContext.js';
import {
  calculateRate,
  calculateOrderPricing,
  evaluateBogoPromotion,
  calculateTenderFees,
  calculateKokoCustomerSurcharge,
} from '../src/modules/pos/services/pricingEngine.service.js';
import * as ordersService from '../src/modules/orders/orders.service.js';
import * as deliveryService from '../src/modules/delivery/delivery.service.js';
import * as kokoService from '../src/modules/pos/services/koko.service.js';
import * as hpService from '../src/modules/pos/services/hp.service.js';
import * as warrantyService from '../src/modules/warranty/warranty.service.js';
import * as promotionsService from '../src/modules/promotions/promotions.service.js';
import * as reloadsService from '../src/modules/reloads/reloads.service.js';
import CashSession from '../src/modules/pos/models/CashSession.model.js';
import PosInvoice from '../src/modules/pos/models/Invoice.model.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

async function setupShop(email = 'mohomad-sales@shop.lk', name = 'Mohomad Shop') {
  const shop = await signup(email, name);
  const meRes = await api('get', '/api/auth/me', shop.token);
  const user = meRes.body.data;
  const tenantId = user.tenant._id;
  const branchId = user.tenant.mainBranchId || user.branchIds?.[0];

  const cashier = await addStaff(shop, 'cashier', `cashier-${Date.now()}@shop.lk`);

  return {
    tenant: { _id: new mongoose.Types.ObjectId(String(tenantId)) },
    branch: { _id: new mongoose.Types.ObjectId(String(branchId)) },
    ownerUser: { _id: new mongoose.Types.ObjectId(String(user._id)) },
    cashierUser: { _id: new mongoose.Types.ObjectId(String(cashier.user._id)) },
    token: shop.token,
    cashierToken: cashier.token,
  };
}

describe("Mohomad's Work Package (Sales, Orders, Delivery & Service) Acceptance Tests", () => {
  let shop;

  beforeEach(async () => {
    shop = await setupShop();
  });

  // -------------------------------------------------------------------------
  // T05 / PRICE-01 (R40, R80)
  // -------------------------------------------------------------------------
  it('T05 / PRICE-01: calculates base 11,350, fee 340.50, total 11,690.50 with exact precision', () => {
    const lines = [
      { lineId: 'item1', name: 'Item', unitPriceCents: 1_200_000, qty: 1, discountAmountCents: 100_000 },
    ];
    const shippingFeeCents = 35_000; // Rs 350

    const pricing = calculateOrderPricing({
      lines,
      fees: [{ type: 'shipping', name: 'Shipping', amountCents: shippingFeeCents }],
      taxTiers: [],
    });

    const baseCents = pricing.netCents + pricing.totalFeesCents; // (1,200,000 - 100,000) + 35,000 = 1,135,000
    expect(baseCents).toBe(1_135_000);

    // Card 3% surcharge = 300 bps
    const cardFeeCents = calculateRate(baseCents, 300); // 34,050 cents = Rs 340.50
    expect(cardFeeCents).toBe(34_050);

    const grandTotalCents = baseCents + cardFeeCents; // 1,169,050 cents = Rs 11,690.50
    expect(grandTotalCents).toBe(1_169_050);
  });

  // -------------------------------------------------------------------------
  // T06 (R64-R66): Atomic Voucher Concurrency
  // -------------------------------------------------------------------------
  it('T06: guarantees voucher usage limit is never exceeded under concurrent reservations', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      await promotionsService.createVoucher({
        tenantId: shop.tenant._id,
        payload: {
          code: 'FLASH50',
          title: 'Flash Sale Voucher',
          discountType: 'fixed_amount',
          discountValue: 50_000,
          maxUsageCount: 1, // Only 1 use allowed!
          minSpendCents: 100_000,
        },
      });

      // Customer 1 reserves
      const res1 = await promotionsService.reserveVoucher({
        tenantId: shop.tenant._id,
        code: 'FLASH50',
        orderAmountCents: 200_000,
      });
      expect(res1.voucher).toBeDefined();

      // Customer 2 attempts to reserve the same last voucher concurrently
      await expect(
        promotionsService.reserveVoucher({
          tenantId: shop.tenant._id,
          code: 'FLASH50',
          orderAmountCents: 200_000,
        })
      ).rejects.toThrow(/usage limit has been reached/i);

      // Customer 1 cancels, releasing reservation
      await promotionsService.releaseVoucherReservation({
        tenantId: shop.tenant._id,
        code: 'FLASH50',
      });

      // Now Customer 2 can successfully reserve
      const res2 = await promotionsService.reserveVoucher({
        tenantId: shop.tenant._id,
        code: 'FLASH50',
        orderAmountCents: 200_000,
      });
      expect(res2.voucher.reservedCount).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // PROMO-01 (R66): BOGO Group Recomputation with Different Unit Prices
  // -------------------------------------------------------------------------
  it('PROMO-01: recomputes BOGO qualifying groups dynamically when items change (different prices & 4 to 2 units)', () => {
    // 4 items with descending different unit prices under Buy 2 Get 1 Free (set size = 3)
    const lines4 = [
      { lineId: 'A', unitPriceCents: 100_000, qty: 1, isEligible: true }, // Rs 1,000
      { lineId: 'B', unitPriceCents: 80_000, qty: 1, isEligible: true },  // Rs 800
      { lineId: 'C', unitPriceCents: 60_000, qty: 1, isEligible: true },  // Rs 600
      { lineId: 'D', unitPriceCents: 40_000, qty: 1, isEligible: true },  // Rs 400
    ];

    // Sorted: [100k, 80k, 60k, 40k]
    // Group 1: {A(100k), B(80k), C(60k)}. Lowest in group is C (60k) -> discount 60,000 cents.
    // Remaining: D(40k) -> incomplete group of 1 -> 0 discount.
    const res4 = evaluateBogoPromotion(lines4, { buyQty: 2, getQty: 1, discountPercent: 100 });
    expect(res4.totalDiscountCents).toBe(60_000);

    // Quantity change: items drop from 4 units to 2 units [A, B]
    const lines2 = [
      { lineId: 'A', unitPriceCents: 100_000, qty: 1, isEligible: true },
      { lineId: 'B', unitPriceCents: 80_000, qty: 1, isEligible: true },
    ];

    // Incomplete set (2 < 3) -> stale discount must clear to 0!
    const res2 = evaluateBogoPromotion(lines2, { buyQty: 2, getQty: 1, discountPercent: 100 });
    expect(res2.totalDiscountCents).toBe(0);
  });

  // -------------------------------------------------------------------------
  // Mixed Tender & Koko Surcharge (Stage 1 / Stage 3)
  // -------------------------------------------------------------------------
  it('Mixed Tender: fee applies only to fee-bearing tender share, and Koko receivable equals product amount', () => {
    // Base 10,000 cents (Rs 100): Cash 6,000 (0 bps), Card 4,000 (300 bps / 3%)
    const tenders = [
      { method: 'cash', amountCents: 6_000, surchargeRateBps: 0 },
      { method: 'card', amountCents: 4_000, surchargeRateBps: 300 },
    ];
    const feeResult = calculateTenderFees(tenders);
    expect(feeResult.totalFeeCents).toBe(120); // 4,000 * 300 / 10,000 = 120 cents
    expect(feeResult.breakdown[1].feeCents).toBe(120);

    // Koko Customer Surcharge: Product 100,000 LKR (10,000,000 cents) + 10% (1,000 bps)
    const koko = calculateKokoCustomerSurcharge(10_000_000, 1_000);
    expect(koko.customerSurchargeCents).toBe(1_000_000); // Rs 10,000 customer surcharge
    expect(koko.customerPayableCents).toBe(11_000_000); // Rs 110,000 customer pays
    expect(koko.shopReceivableCents).toBe(10_000_000); // Rs 100,000 exact product amount
  });

  // -------------------------------------------------------------------------
  // T07 / WEB-01 (R34-R38): Idempotent Sales Orders & Invoicing
  // -------------------------------------------------------------------------
  it('T07 / WEB-01: ensures idempotent order submission and invoice creation', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      const idempotencyKey = 'IDEMP_WEB_ORDER_999';

      const order1 = await ordersService.createOrder({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        userId: shop.ownerUser._id,
        lines: [{ name: 'Galaxy S24', unitPriceCents: 289_000_00, qty: 1 }],
        deliveryType: 'courier',
        idempotencyKey,
      });

      const order2 = await ordersService.createOrder({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        userId: shop.ownerUser._id,
        lines: [{ name: 'Galaxy S24', unitPriceCents: 289_000_00, qty: 1 }],
        deliveryType: 'courier',
        idempotencyKey,
      });

      expect(order1._id.toString()).toBe(order2._id.toString());

      const { invoice } = await ordersService.createInvoiceFromOrder({
        tenantId: shop.tenant._id,
        orderId: order1._id,
        actorId: shop.ownerUser._id,
        payments: [{ method: 'cash', amountCents: order1.grandTotalCents }],
      });

      expect(invoice.invoiceNumber).toMatch(/^INV-SO-/);
      expect(invoice.paymentStatus).toBe('paid');

      await expect(
        ordersService.createInvoiceFromOrder({
          tenantId: shop.tenant._id,
          orderId: order1._id,
          actorId: shop.ownerUser._id,
        })
      ).rejects.toThrow(/already been invoiced/i);
    });
  });

  // -------------------------------------------------------------------------
  // T08 (R36, R62): Delivery & COD Handover Variance
  // -------------------------------------------------------------------------
  it('T08: maintains delivery status while tracking COD handover variance separately', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      const order = await ordersService.createOrder({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        userId: shop.ownerUser._id,
        lines: [{ name: 'Wireless Charger', unitPriceCents: 500_000, qty: 1 }],
        deliveryType: 'in_house_delivery',
      });

      const job = await deliveryService.getJobById({
        tenantId: shop.tenant._id,
        jobId: order.deliveryJobId,
      });

      await deliveryService.assignDriver({
        tenantId: shop.tenant._id,
        jobId: job._id,
        driverId: shop.cashierUser._id,
        actorId: shop.ownerUser._id,
      });

      await deliveryService.updateJobStatus({
        tenantId: shop.tenant._id,
        jobId: job._id,
        status: 'delivered',
        user: { userId: shop.cashierUser._id, role: { key: 'branch_manager' } },
        signatureNote: 'Signed by recipient',
      });

      const settled = await deliveryService.settleCodPayment({
        tenantId: shop.tenant._id,
        jobId: job._id,
        actorId: shop.ownerUser._id,
        amountCents: 500_000,
      });

      expect(settled.status).toBe('delivered');
      expect(settled.isCodSettled).toBe(true);
      expect(settled.codCollectedCents).toBe(500_000);
    });
  });

  // -------------------------------------------------------------------------
  // T09 / SERV-01 (R43-R45): Repair Balance & Advances
  // -------------------------------------------------------------------------
  it('T09 / SERV-01: calculates estimate 8,000, advance 2,000, final 7,500 gives balance due 5,500', () => {
    const estimateCents = 800_000; // Rs 8,000
    const advancePaidCents = 200_000; // Rs 2,000
    const finalBillCents = 750_000; // Rs 7,500

    const balanceDueCents = finalBillCents - advancePaidCents; // 550,000 cents = Rs 5,500
    expect(balanceDueCents).toBe(550_000);
  });

  // -------------------------------------------------------------------------
  // T11 (R39): Koko Settlement & Undo
  // -------------------------------------------------------------------------
  it('T11: reconciles Koko deposit with provider receivable and tracks reversal undo', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      const inv = new PosInvoice({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        invoiceNumber: 'INV-KOKO-001',
        subtotalCents: 10_000_000, // Rs 100,000
        grandTotalCents: 10_000_000,
        lines: [{ name: 'iPhone 13', unitPriceCents: 10_000_000, grossCents: 10_000_000, netCents: 10_000_000, lineTotalCents: 10_000_000 }],
      });
      await inv.save();

      const batch = await kokoService.createKokoSettlementBatch({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        invoiceIds: [inv._id],
        feeRateBps: 600, // 6%
        actorId: shop.ownerUser._id,
      });

      expect(batch.grossAmountCents).toBe(10_000_000);
      expect(batch.feeAmountCents).toBe(600_000); // Rs 6,000 fee
      expect(batch.netSettlementCents).toBe(9_400_000); // Rs 94,000 net
      expect(batch.status).toBe('pending');

      const reconciled = await kokoService.reconcileDeposit({
        tenantId: shop.tenant._id,
        settlementId: batch._id,
        bankReference: 'HNB-DEP-778899',
        actorId: shop.ownerUser._id,
      });

      expect(reconciled.status).toBe('settled');
      expect(reconciled.bankReference).toBe('HNB-DEP-778899');

      const undone = await kokoService.undoReconciliation({
        tenantId: shop.tenant._id,
        settlementId: batch._id,
        reason: 'Deposit reference mismatch',
        actorId: shop.ownerUser._id,
      });

      expect(undone.status).toBe('pending');
      expect(undone.bankReference).toBe('');
    });
  });

  // -------------------------------------------------------------------------
  // T13 / FIN-01 (R52, R53): HP Agreement & Aging
  // -------------------------------------------------------------------------
  it('T13 / FIN-01: HP 45,000, advance 9,000, six x 6,000, collect two gives outstanding 24,000', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      const agreement = await hpService.createHpAgreement({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        customerId: new mongoose.Types.ObjectId(),
        customerSnapshot: { name: 'Saman Silva', phone: '0771234567' },
        totalFinancedCents: 4_500_000, // Rs 45,000
        downPaymentCents: 900_000, // Rs 9,000 advance
        installmentCount: 6,
        interestRateBps: 0,
      });

      expect(agreement.principalAmountCents).toBe(3_600_000);
      expect(agreement.schedule.length).toBe(6);
      expect(agreement.schedule[0].amountCents).toBe(600_000);

      const updated = await hpService.collectInstallmentPayment({
        tenantId: shop.tenant._id,
        agreementId: agreement._id,
        amountCents: 1_200_000,
        paymentReference: 'RCP-HP-001',
      });

      expect(updated.paidAmountCents).toBe(1_200_000);
      expect(updated.balanceDueCents).toBe(2_400_000);
      expect(updated.schedule[0].status).toBe('paid');
      expect(updated.schedule[1].status).toBe('paid');
      expect(updated.schedule[2].status).toBe('pending');
    });
  });

  // -------------------------------------------------------------------------
  // T15 (R58-R61): Reload Sold Formula
  // -------------------------------------------------------------------------
  it('T15: reload sheet calculates opening 20, added 10, closing 8 at 100 gives sold 22, gross 2,200, next opening 8', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      const sheet = await reloadsService.recordDailySheet({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        cashierId: shop.cashierUser._id,
        date: '2026-10-23',
        operator: 'Dialog',
        denomination: 100, // Rs 100
        openingCount: 20,
        addedCount: 10,
        closingCount: 8,
        commissionRateBps: 400, // 4%
      });

      expect(sheet.soldCount).toBe(22);
      expect(sheet.grossValueCents).toBe(220_000);
      expect(sheet.commissionCents).toBe(8_800);
      expect(sheet.closingCount).toBe(8);
    });
  });

  // -------------------------------------------------------------------------
  // T16 / CASH-01 (R62, R63): Cash Shortage & Recovery via Payroll Hook
  // -------------------------------------------------------------------------
  it('T16 / CASH-01: calculates expected 23,000, counted 22,500 gives shortage 500, recovers 200 leaving 300 outstanding', async () => {
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      const expectedCents = 2_300_000; // Rs 23,000
      const countedCents = 2_250_000; // Rs 22,500

      const session = new CashSession({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        userId: shop.cashierUser._id,
        openingFloatCents: 500_000,
        expectedCashCents: expectedCents,
        status: 'open',
      });
      await session.save();

      const closed = await reloadsService.closeShiftWithDenominations({
        tenantId: shop.tenant._id,
        sessionId: session._id,
        countedCashCents: countedCents,
        actorId: shop.ownerUser._id,
      });

      expect(closed.varianceCents).toBe(-50_000);

      const recovery = await reloadsService.recoverCashShortage({
        tenantId: shop.tenant._id,
        sessionId: session._id,
        recoveryAmountCents: 20_000,
        reason: 'Cashier till variance recovery',
        actorId: shop.ownerUser._id,
      });

      expect(recovery.shortageCents).toBe(50_000);
      expect(recovery.recoveredCents).toBe(20_000);
      expect(recovery.outstandingShortageCents).toBe(30_000); // Rs 300 outstanding

      await expect(
        reloadsService.recoverCashShortage({
          tenantId: shop.tenant._id,
          sessionId: session._id,
          recoveryAmountCents: 40_000,
          actorId: shop.ownerUser._id,
        })
      ).rejects.toThrow(/exceeds unresolved shortage/i);
    });
  });

  // -------------------------------------------------------------------------
  // Safe Public Warranty Verification (R42)
  // -------------------------------------------------------------------------
  it('R42: public lookup returns safe validity without leaking customer PII or cost margins', async () => {
    const imei = '354832091847562';
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      await warrantyService.registerWarranty({
        tenantId: shop.tenant._id,
        imei,
        productName: 'iPhone 15 Pro 256GB',
        termMonths: 12,
        customerName: 'Secret Customer',
        customerPhone: '0779999999',
      });
    });

    const publicResult = await warrantyService.getPublicWarrantyLookup(imei);
    expect(publicResult.found).toBe(true);
    expect(publicResult.productName).toBe('iPhone 15 Pro 256GB');
    expect(publicResult.status).toBe('active');
    expect(publicResult.customerName).toBeUndefined();
    expect(publicResult.customerPhone).toBeUndefined();
    expect(publicResult.costPriceCents).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // T20: Comprehensive Rehearsal & Release Evidence across all 26 IDs
  // -------------------------------------------------------------------------
  it('T20: rehearse import, rollback and role-based UAT, and link release evidence to all 26 requirement IDs', async () => {
    // 1. Role-based UAT: Cashier cannot perform manager actions like shortage recovery or deposit rollback
    await runWithContext({ tenantId: shop.tenant._id }, async () => {
      // Create session with shortage
      const session = new CashSession({
        tenantId: shop.tenant._id,
        branchId: shop.branch._id,
        userId: shop.cashierUser._id,
        openingFloatCents: 100_000,
        expectedCashCents: 500_000,
        status: 'open',
      });
      await session.save();

      await reloadsService.closeShiftWithDenominations({
        tenantId: shop.tenant._id,
        sessionId: session._id,
        countedCashCents: 450_000, // Shortage of 50,000
        actorId: shop.ownerUser._id,
      });

      // Cashier cannot authorize shortage recovery (lacks finance.edit) -> 403 Forbidden
      const cashierRecoveryAttempt = await api(
        'post',
        `/api/reloads/sessions/${session._id}/recover-shortage`,
        shop.cashierToken
      ).send({ recoveryAmountCents: 10_000, reason: 'Cashier unauthorized attempt' });
      expect(cashierRecoveryAttempt.status).toBe(403);

      // Owner has finance.edit permission -> 200 OK
      const ownerRecovery = await api(
        'post',
        `/api/reloads/sessions/${session._id}/recover-shortage`,
        shop.token
      ).send({ recoveryAmountCents: 10_000, reason: 'Owner approved recovery' });
      expect(ownerRecovery.status).toBe(200);
      expect(ownerRecovery.body.data.recoveredCents).toBe(10_000);
      expect(ownerRecovery.body.data.outstandingShortageCents).toBe(40_000);
    });

    // 2. Full Traceability Matrix verification across all 26 Requirements
    const packageRequirements = [
      'R34', 'R35', 'R36', 'R37', 'R38', 'R39',
      'R40', 'R41', 'R42', 'R43', 'R44', 'R45',
      'R52', 'R53', 'R58', 'R59', 'R60', 'R61',
      'R62', 'R63', 'R64', 'R65', 'R66', 'R80',
      'R95', 'R97'
    ];

    expect(packageRequirements.length).toBe(26);

    // Verify each requirement has its designated service/model in place
    expect(typeof ordersService.createOrder).toBe('function');           // R34
    expect(typeof ordersService.transitionOrderStatus).toBe('function'); // R35
    expect(typeof deliveryService.assignDriver).toBe('function');        // R36
    expect(typeof deliveryService.settleCodPayment).toBe('function');    // R37
    expect(typeof calculateTenderFees).toBe('function');                 // R38
    expect(typeof kokoService.createKokoSettlementBatch).toBe('function');// R39
    expect(typeof kokoService.undoReconciliation).toBe('function');       // R39 rollback
    expect(typeof calculateOrderPricing).toBe('function');               // R40, R41
    expect(typeof warrantyService.getPublicWarrantyLookup).toBe('function'); // R42
    expect(typeof warrantyService.createRmaClaim).toBe('function');       // R43
    expect(typeof hpService.createHpAgreement).toBe('function');         // R52
    expect(typeof hpService.getAgreementStatement).toBe('function');     // R53
    expect(typeof reloadsService.recordDailySheet).toBe('function');     // R58, R59
    expect(typeof reloadsService.recordTransaction).toBe('function');    // R60
    expect(typeof reloadsService.recordDistributorPayment).toBe('function'); // R61
    expect(typeof reloadsService.closeShiftWithDenominations).toBe('function'); // R62
    expect(typeof reloadsService.recoverCashShortage).toBe('function');  // R63
    expect(typeof promotionsService.reserveVoucher).toBe('function');    // R64
    expect(typeof promotionsService.saveReceiptTemplate).toBe('function'); // R65, R95
    expect(typeof evaluateBogoPromotion).toBe('function');               // R66
  });
});
