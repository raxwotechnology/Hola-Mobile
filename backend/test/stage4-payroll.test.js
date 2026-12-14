import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup, addStaff } from './api.js';
import PayrollRun from '../src/modules/payroll/PayrollRun.model.js';
import Payslip from '../src/modules/payroll/Payslip.model.js';
import SalaryAdvance from '../src/modules/payroll/SalaryAdvance.model.js';
import AdvanceRecovery from '../src/modules/payroll/AdvanceRecovery.model.js';
import CommissionRule from '../src/modules/payroll/CommissionRule.model.js';
import CommissionEntry from '../src/modules/payroll/CommissionEntry.model.js';
import StaffProfile from '../src/modules/staff/StaffProfile.model.js';
import { processInvoiceCommission, processInvoiceRefundClawback } from '../src/modules/payroll/adapters/orders.adapter.js';
import LedgerEntry from '../src/modules/pos/models/LedgerEntry.model.js';
import { runWithContext } from '../src/core/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

describe('STAGE 4: Payroll, Advances & Commissions (R14–R19, R93, R94)', () => {
  it('PAY-01: Complete payroll run lifecycle with maker-checker, ledger posting, payslips, and reversal', async () => {
    // 1. Setup tenant with Owner and Accountant
    const owner = await signup('owner@pay01.lk', 'PAY01 Electronics');
    const tenantId = owner.user.tenant?._id || owner.user.tenantId || owner.user.tenant;
    const accountant = await addStaff(owner, 'accountant', 'accountant@pay01.lk');
    const cashier = await addStaff(owner, 'cashier', 'cashier@pay01.lk');

    // Setup staff profile for cashier (Base salary Rs 60,000 = 6,000,000 cents)
    await runWithContext({ tenantId }, async () => {
      const cashierProfile = new StaffProfile({
        tenantId,
        userId: cashier.user._id,
        nic: '200012345678',
        department: 'Sales',
        designation: 'Senior Cashier',
        baseSalaryCents: 6_000_000,
      });
      await cashierProfile.save();
    });

    // 2. Maker (Accountant) creates draft payroll run for period 2026-10
    const createRunRes = await api('post', '/api/payroll/runs', accountant.token).send({
      period: '2026-10',
      notes: 'October 2026 Monthly Salary Run',
    });
    expect(createRunRes.status).toBe(201);
    expect(createRunRes.body.data.payrollRun.status).toBe('draft');
    expect(createRunRes.body.data.payrollRun.totals.baseSalaryCents).toBe(6_000_000);
    expect(createRunRes.body.data.payrollRun.totals.netPayCents).toBe(6_000_000);
    const runId = createRunRes.body.data.payrollRun._id;

    // 3. Maker-checker separation: Maker (Accountant) cannot approve their own run
    const makerApproveRes = await api('post', `/api/payroll/runs/${runId}/approve`, accountant.token).send();
    expect(makerApproveRes.status).toBe(400);
    expect(makerApproveRes.body.message).toContain('Maker-checker separation');

    // 4. Checker (Owner) moves to review and approves
    const reviewRes = await api('post', `/api/payroll/runs/${runId}/review`, owner.token).send();
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe('review');

    const approveRes = await api('post', `/api/payroll/runs/${runId}/approve`, owner.token).send();
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('approved');

    // 5. Post payment with idempotency key (R93 Financial Posting)
    const idempotencyKey = 'IDEMP_PAYROLL_2026_10';
    const payRes = await api('post', `/api/payroll/runs/${runId}/pay`, owner.token).send({
      paymentMethod: 'bank',
      idempotencyKey,
    });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.status).toBe('paid');

    // Verify financial journal posting Dr 5020 (Expenses) / Cr 1030 (Bank)
    await runWithContext({ tenantId }, async () => {
      const journalEntries = await LedgerEntry.find({
        tenantId,
        referenceType: 'manual',
      });
      expect(journalEntries.length).toBeGreaterThan(0);
      const payJournal = journalEntries.find((j) => j.referenceId.includes(runId));
      expect(payJournal).toBeDefined();
      expect(payJournal.lines.some((l) => l.accountCode === '5020' && l.debit === 6_000_000)).toBe(true);
      expect(payJournal.lines.some((l) => l.accountCode === '1030' && l.credit === 6_000_000)).toBe(true);
    });

    // Verify duplicate payment attempt is idempotent
    const duplicatePayRes = await api('post', `/api/payroll/runs/${runId}/pay`, owner.token).send({
      paymentMethod: 'bank',
      idempotencyKey,
    });
    expect(duplicatePayRes.status).toBe(200);
    expect(duplicatePayRes.body.data.status).toBe('paid');

    // 6. Verify Payslip query and itemized breakdown (R15, R16)
    const payslipsRes = await api('get', `/api/payroll/payslips?payrollRunId=${runId}`, cashier.token);
    expect(payslipsRes.status).toBe(200);
    expect(payslipsRes.body.data.length).toBe(1);
    const payslip = payslipsRes.body.data[0];
    expect(payslip.baseSalaryCents).toBe(6_000_000);
    expect(payslip.netPayCents).toBe(6_000_000);
    expect(payslip.status).toBe('paid');

    // 7. Reversal: Reverse the payroll run
    const reverseRes = await api('post', `/api/payroll/runs/${runId}/reverse`, owner.token).send({
      reason: 'Incorrect attendance adjustments',
    });
    expect(reverseRes.status).toBe(200);
    expect(reverseRes.body.data.status).toBe('reversed');

    // Verify ledger void reversal entry created
    await runWithContext({ tenantId }, async () => {
      const voidReversal = await LedgerEntry.findOne({
        tenantId,
        referenceType: 'void',
      });
      expect(voidReversal).toBeDefined();
    });
  });

  it('ADV-01: Salary advance request, approval, auto-deduction in payroll run, and recovery prevention', async () => {
    // 1. Setup tenant & staff
    const owner = await signup('owner@adv01.lk', 'ADV01 Cellular');
    const tenantId = owner.user.tenant?._id || owner.user.tenantId || owner.user.tenant;
    const staffUser = await addStaff(owner, 'technician', 'tech.adv@adv01.lk');

    await runWithContext({ tenantId }, async () => {
      const staffProfile = new StaffProfile({
        tenantId,
        userId: staffUser.user._id,
        nic: '199512345678',
        department: 'Repairs',
        designation: 'Lead Technician',
        baseSalaryCents: 5_000_000, // Rs 50,000
      });
      await staffProfile.save();
    });

    // 2. Staff requests advance of Rs 10,000 (1,000,000 cents)
    const advReqRes = await api('post', '/api/payroll/advances', staffUser.token).send({
      amountCents: 1_000_000,
      reason: 'Medical emergency advance',
    });
    expect(advReqRes.status).toBe(201);
    expect(advReqRes.body.data.status).toBe('pending');
    const advanceId = advReqRes.body.data._id;

    // 3. Owner approves advance
    const approveAdvRes = await api('post', `/api/payroll/advances/${advanceId}/approve`, owner.token).send();
    expect(approveAdvRes.status).toBe(200);
    expect(approveAdvRes.body.data.status).toBe('approved');

    // 4. Create payroll run for period 2026-11
    const runRes = await api('post', '/api/payroll/runs', owner.token).send({
      period: '2026-11',
    });
    expect(runRes.status).toBe(201);
    const runId = runRes.body.data.payrollRun._id;

    // Verify advance is auto-deducted in payslip
    const payslip = runRes.body.data.payslips.find((p) => p.userId.toString() === staffUser.user._id.toString());
    expect(payslip).toBeDefined();
    expect(payslip.advancesDeductedCents).toBe(1_000_000);
    expect(payslip.netPayCents).toBe(4_000_000); // 50,000 - 10,000 = 40,000 net

    // 5. Approve & Post payment
    // Since owner created run in this test, create checker accountant to approve
    const checker = await addStaff(owner, 'accountant', 'checker.adv@adv01.lk');
    await api('post', `/api/payroll/runs/${runId}/review`, checker.token).send();
    await api('post', `/api/payroll/runs/${runId}/approve`, checker.token).send();
    await api('post', `/api/payroll/runs/${runId}/pay`, owner.token).send();

    // 6. Verify AdvanceRecovery unique entry recorded and advance marked recovered (R18)
    await runWithContext({ tenantId }, async () => {
      const updatedAdv = await SalaryAdvance.findById(advanceId);
      expect(updatedAdv.status).toBe('recovered');
      expect(updatedAdv.recoveredInPayrollRunId.toString()).toBe(runId.toString());

      const recoveryEntry = await AdvanceRecovery.findOne({
        tenantId,
        advanceId,
        payrollRunId: runId,
      });
      expect(recoveryEntry).toBeDefined();
      expect(recoveryEntry.amountCents).toBe(1_000_000);
    });

    // 7. Verify advance is NOT deducted in a subsequent run (period 2026-12)
    const secondRunRes = await api('post', '/api/payroll/runs', owner.token).send({
      period: '2026-12',
    });
    expect(secondRunRes.status).toBe(201);
    const secondPayslip = secondRunRes.body.data.payslips.find((p) => p.userId.toString() === staffUser.user._id.toString());
    expect(secondPayslip.advancesDeductedCents).toBe(0);
    expect(secondPayslip.netPayCents).toBe(5_000_000);
  });

  it('PAY-02: Commission earned on sale and automated clawback upon refund with idempotent sourceEventId', async () => {
    // 1. Setup tenant & salesperson
    const owner = await signup('owner@pay02.lk', 'PAY02 Mobile Store');
    const tenantId = owner.user.tenant?._id || owner.user.tenantId || owner.user.tenant;
    const salesperson = await addStaff(owner, 'cashier', 'sales.rep@pay02.lk');

    // 2. Create commission rule: 10% of profit
    const ruleRes = await api('post', '/api/payroll/commission-rules', owner.token).send({
      name: '10% Hardware Profit',
      ruleType: 'percent_of_profit',
      ratePercent: 10,
      applicableUsers: [salesperson.user._id],
    });
    expect(ruleRes.status).toBe(201);

    // 3. Process invoice commission via orders adapter:
    // Invoice with line: unitPrice = 20,000, costPrice = 10,000 (profit = 10,000 cents = Rs 100) -> 10% = 1,000 cents
    const invoiceId = 'INV_COMM_TEST_001';
    const lines = [
      {
        lineTotalCents: 20_000,
        unitPriceCents: 20_000,
        costPriceCents: 10_000,
        qty: 1,
      },
    ];

    const commEntry = await processInvoiceCommission({
      tenantId,
      invoiceId,
      salespersonId: salesperson.user._id,
      lines,
    });

    expect(commEntry).toBeDefined();
    expect(commEntry.amountCents).toBe(1_000); // 10% of 10,000 profit
    expect(commEntry.sourceEventId).toBe(`INV_COMM_${invoiceId}`);
    expect(commEntry.status).toBe('pending');

    // Verify duplicate processing with same invoice is idempotent
    const duplicateComm = await processInvoiceCommission({
      tenantId,
      invoiceId,
      salespersonId: salesperson.user._id,
      lines,
    });
    expect(duplicateComm._id.toString()).toBe(commEntry._id.toString());

    // 4. Automated clawback on invoice refund / void (R94)
    const clawbackEntry = await processInvoiceRefundClawback({
      tenantId,
      invoiceId,
      reason: 'Customer returned device in full',
    });

    expect(clawbackEntry).toBeDefined();
    expect(clawbackEntry.amountCents).toBe(-1_000); // Offsetting negative entry
    expect(clawbackEntry.sourceType).toBe('refund');
    expect(clawbackEntry.sourceEventId).toBe(`REFUND_CLAW_${invoiceId}`);

    // Verify duplicate refund clawback attempt is idempotent
    const duplicateClawback = await processInvoiceRefundClawback({
      tenantId,
      invoiceId,
    });
    expect(duplicateClawback._id.toString()).toBe(clawbackEntry._id.toString());

    // Verify original entry marked clawed_back
    await runWithContext({ tenantId }, async () => {
      const updatedOriginal = await CommissionEntry.findById(commEntry._id);
      expect(updatedOriginal.status).toBe('clawed_back');
    });
  });
});
