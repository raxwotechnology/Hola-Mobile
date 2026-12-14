import mongoose from 'mongoose';
import PayrollRun from './PayrollRun.model.js';
import Payslip from './Payslip.model.js';
import SalaryAdvance from './SalaryAdvance.model.js';
import AdvanceRecovery from './AdvanceRecovery.model.js';
import CommissionRule from './CommissionRule.model.js';
import CommissionEntry from './CommissionEntry.model.js';
import PerformanceTarget from './PerformanceTarget.model.js';
import PayrollPosting from './PayrollPosting.model.js';
import StaffProfile from '../staff/StaffProfile.model.js';
import SalaryHistory from '../staff/SalaryHistory.model.js';
import AttendanceRecord from '../attendance/AttendanceRecord.model.js';
import LeaveRequest from '../attendance/LeaveRequest.model.js';
import User from '../users/User.model.js';
import { postPayrollDisbursement, reverseDisbursement } from './adapters/posting.adapter.js';
import { round } from '../pos/money.js';
import { badRequest, notFound, forbidden } from '../../core/errors.js';

/**
 * Stage 4: Payroll, Advances & Commissions Service
 * Implements R14–R19, R93, R94
 */

// Helper to calculate period date range (e.g. "2026-10" -> Oct 1 to Oct 31)
function getPeriodDateRange(periodStr) {
  const parts = periodStr.split('-');
  if (parts.length !== 2) throw badRequest('Invalid period format. Expected YYYY-MM');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1; // 0-indexed

  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999));
  return { start, end };
}

// ---------------------------------------------------------------------------
// 1. Payroll Run Lifecycle (R14, R15, R16)
// ---------------------------------------------------------------------------

export async function createDraftRun({ tenantId, period, branchId = null, makerId, notes = '' }) {
  if (!period || !/^\d{4}-\d{2}$/.test(period)) {
    throw badRequest('Period is required in YYYY-MM format');
  }

  // Prevent duplicate runs for same period & branch unless previous run was reversed
  const existingActive = await PayrollRun.findOne({
    tenantId,
    period,
    branchId: branchId || null,
    status: { $ne: 'reversed' },
  });

  if (existingActive) {
    throw badRequest(`An active payroll run (${existingActive.status}) already exists for period ${period}`);
  }

  const { start: periodStart, end: periodEnd } = getPeriodDateRange(period);

  // Find all active staff profiles with their user accounts
  const staffQuery = { tenantId };
  const staffProfiles = await StaffProfile.find(staffQuery);

  const payslipDocs = [];
  const runTotals = {
    grossCents: 0,
    baseSalaryCents: 0,
    overtimeCents: 0,
    allowancesCents: 0,
    commissionCents: 0,
    deductionsCents: 0,
    advancesDeductedCents: 0,
    epfEmployeeCents: 0,
    epfEmployerCents: 0,
    etfEmployerCents: 0,
    apitCents: 0,
    netPayCents: 0,
  };

  for (const staff of staffProfiles) {
    // Check if user is active
    const user = await User.findOne({ _id: staff.userId, tenantId });
    if (!user || user.isActive === false) continue;

    // Filter by branch if run is branch-specific
    if (branchId && user.branchId && user.branchId.toString() !== branchId.toString()) {
      continue;
    }

    // 1. Base Salary: query effective-dated SalaryHistory first, fallback to staffProfile
    let baseSalary = staff.baseSalaryCents || 0;
    const latestSalaryHistory = await SalaryHistory.findOne({
      tenantId,
      staffId: staff._id,
      effectiveFrom: { $lt: periodEnd },
    }).sort({ effectiveFrom: -1 });

    if (latestSalaryHistory) {
      baseSalary = latestSalaryHistory.baseSalaryCents;
    }

    // 2. Attendance & Overtime in period
    const attendanceRecords = await AttendanceRecord.find({
      tenantId,
      userId: staff.userId,
      clockIn: { $gt: periodStart, $lte: periodEnd },
    });

    let totalWorkedMinutes = 0;
    let totalOvertimeMinutes = 0;
    for (const att of attendanceRecords) {
      totalWorkedMinutes += att.regularMinutes || 0;
      totalOvertimeMinutes += att.overtimeMinutes || 0;
    }

    const workedDays = Math.floor(totalWorkedMinutes / (8 * 60)) || 0;
    const overtimeHours = round(totalOvertimeMinutes / 60);

    // Overtime rate: baseSalary / (22 days * 8 hours) * 1.5
    const hourlyRate = (baseSalary / (22 * 8));
    const overtimeCents = round(overtimeHours * hourlyRate * 1.5);

    // 3. Unpaid Leaves in period
    const unpaidLeaves = await LeaveRequest.find({
      tenantId,
      userId: staff.userId,
      leaveType: 'unpaid',
      status: 'approved',
      startDate: { $lte: periodEnd },
      endDate: { $gte: periodStart },
    });

    const unpaidLeaveDays = unpaidLeaves.reduce((sum, l) => sum + (l.days || 1), 0);
    const unpaidLeaveDeductionCents = round((baseSalary / 22) * unpaidLeaveDays);

    // 4. Commissions earned and pending in period
    const pendingCommissions = await CommissionEntry.find({
      tenantId,
      userId: staff.userId,
      status: 'pending',
    });

    // Sum positive commissions and negative clawbacks
    const commissionCents = pendingCommissions.reduce((sum, c) => sum + (c.amountCents || 0), 0);

    // 5. Allowances
    const allowances = [];
    const allowancesCents = 0;

    // 6. Gross Pay Calculation
    const grossCents = Math.max(0, baseSalary + overtimeCents + allowancesCents + (commissionCents > 0 ? commissionCents : 0));

    // 7. Salary Advances to deduct (R18)
    const approvedAdvances = await SalaryAdvance.find({
      tenantId,
      userId: staff.userId,
      status: 'approved',
    });

    let advancesDeductedCents = 0;
    const advanceIds = [];
    // Can deduct advances up to available gross minus unpaid deductions
    let availablePay = Math.max(0, grossCents - unpaidLeaveDeductionCents);

    for (const adv of approvedAdvances) {
      if (availablePay < 0) break;
      const deductAmt = Math.min(adv.amountCents, availablePay);
      advancesDeductedCents += deductAmt;
      availablePay -= deductAmt;
      advanceIds.push(adv._id);
    }

    // 8. Statutory deductions (EPF / ETF / APIT) - configurable lines, default off (0)
    const epfEmployeeCents = 0;
    const epfEmployerCents = 0;
    const etfEmployerCents = 0;
    const apitCents = 0;

    const deductionsCents = unpaidLeaveDeductionCents + advancesDeductedCents + epfEmployeeCents + apitCents;
    const netPayCents = Math.max(0, grossCents - deductionsCents + (commissionCents < 0 ? commissionCents : 0));

    // 9. YTD totals calculation
    const yearPrefix = period.substring(0, 4);
    const pastPayslips = await Payslip.find({
      tenantId,
      userId: staff.userId,
      period: { $regex: `^${yearPrefix}` },
      status: 'paid',
    });

    const ytdGross = pastPayslips.reduce((sum, p) => sum + p.grossCents, 0) + grossCents;
    const ytdNet = pastPayslips.reduce((sum, p) => sum + p.netPayCents, 0) + netPayCents;

    payslipDocs.push({
      tenantId,
      userId: staff.userId,
      staffId: staff._id,
      branchId: user.branchId || branchId || null,
      period,
      status: 'draft',
      baseSalaryCents: baseSalary,
      workedDays,
      unpaidLeaveDays,
      unpaidLeaveDeductionCents,
      overtimeHours,
      overtimeCents,
      allowances,
      commissionCents,
      grossCents,
      advancesDeductedCents,
      advanceIds,
      deductions: [],
      epfEmployeeCents,
      epfEmployerCents,
      etfEmployerCents,
      apitCents,
      netPayCents,
      ytd: {
        grossCents: ytdGross,
        epfCents: 0,
        taxCents: 0,
        netPayCents: ytdNet,
      },
    });

    // Accumulate run totals
    runTotals.grossCents += grossCents;
    runTotals.baseSalaryCents += baseSalary;
    runTotals.overtimeCents += overtimeCents;
    runTotals.allowancesCents += allowancesCents;
    runTotals.commissionCents += commissionCents;
    runTotals.deductionsCents += deductionsCents;
    runTotals.advancesDeductedCents += advancesDeductedCents;
    runTotals.epfEmployeeCents += epfEmployeeCents;
    runTotals.epfEmployerCents += epfEmployerCents;
    runTotals.etfEmployerCents += etfEmployerCents;
    runTotals.apitCents += apitCents;
    runTotals.netPayCents += netPayCents;
  }

  const payrollRun = new PayrollRun({
    tenantId,
    period,
    branchId: branchId || null,
    status: 'draft',
    makerId,
    totals: runTotals,
    notes,
  });

  await payrollRun.save();

  // Save all payslips with assigned payrollRunId
  for (const ps of payslipDocs) {
    ps.payrollRunId = payrollRun._id;
  }

  const savedPayslips = await Payslip.insertMany(payslipDocs);

  return { payrollRun, payslips: savedPayslips };
}

export async function reviewRun({ tenantId, runId, checkerId }) {
  const run = await PayrollRun.findOne({ _id: runId, tenantId });
  if (!run) throw notFound('Payroll run not found');

  if (run.status !== 'draft') {
    throw badRequest(`Cannot move run to review from status: ${run.status}`);
  }

  // Step 1 Revision (11): Maker-checker separation
  if (run.makerId.toString() === checkerId.toString()) {
    throw badRequest('Maker-checker separation enforced: Maker cannot review their own payroll run');
  }

  run.status = 'review';
  run.checkerId = checkerId;
  await run.save();

  return run;
}

export async function approveRun({ tenantId, runId, checkerId }) {
  const run = await PayrollRun.findOne({ _id: runId, tenantId });
  if (!run) throw notFound('Payroll run not found');

  if (run.status !== 'review' && run.status !== 'draft') {
    throw badRequest(`Cannot approve run from status: ${run.status}`);
  }

  // Maker-checker separation enforced on approval
  if (run.makerId.toString() === checkerId.toString()) {
    throw badRequest('Maker-checker separation enforced: Maker cannot approve their own payroll run');
  }

  run.status = 'approved';
  run.checkerId = checkerId;
  run.approvedAt = new Date();
  await run.save();

  await Payslip.updateMany(
    { tenantId, payrollRunId: run._id },
    { $set: { status: 'approved' } }
  );

  return run;
}

export async function postPayment({
  tenantId,
  runId,
  paymentMethod = 'bank',
  idempotencyKey = null,
  actorId,
}) {
  const run = await PayrollRun.findOne({ _id: runId, tenantId });
  if (!run) throw notFound('Payroll run not found');

  // Idempotency check: if already paid
  if (run.status == 'paid') {
    return run;
  }

  if (run.status !== 'approved') {
    throw badRequest(`Cannot post payment for run with status: ${run.status}. Run must be approved.`);
  }

  const effectiveIdempotencyKey = idempotencyKey || `PAYROLL_POST_${run._id}`;

  // Check if posting already exists
  const existingPosting = await PayrollPosting.findOne({ tenantId, idempotencyKey: effectiveIdempotencyKey });
  if (existingPosting) {
    return run;
  }

  // 1. Financial posting to Gayan's general ledger (R93)
  const journalEntry = await postPayrollDisbursement({
    tenantId,
    branchId: run.branchId,
    payrollRunId: run._id.toString(),
    period: run.period,
    amountCents: run.totals.netPayCents,
    paymentMethod,
    createdBy: actorId,
  });

  // 2. Record PayrollPosting
  const posting = new PayrollPosting({
    tenantId,
    sourceType: 'payroll_run',
    sourceId: run._id.toString(),
    journalEntryId: journalEntry?._id || null,
    amountCents: run.totals.netPayCents,
    idempotencyKey: effectiveIdempotencyKey,
    status: 'posted',
  });
  await posting.save();

  // 3. Process Advance Deductions & Recoveries (R18)
  const payslips = await Payslip.find({ tenantId, payrollRunId: run._id });
  for (const ps of payslips) {
    if (ps.advanceIds && ps.advanceIds.length > 0) {
      for (const advId of ps.advanceIds) {
        // Record unique AdvanceRecovery
        try {
          const rec = new AdvanceRecovery({
            tenantId,
            advanceId: advId,
            payrollRunId: run._id,
            userId: ps.userId,
            amountCents: ps.advancesDeductedCents,
          });
          await rec.save();
        } catch (err) {
          if (err.code !== 11000) throw err;
        }

        // Mark SalaryAdvance as recovered
        await SalaryAdvance.updateOne(
          { _id: advId, tenantId },
          {
            $set: {
              status: 'recovered',
              recoveredAt: new Date(),
              recoveredInPayrollRunId: run._id,
            },
          }
        );
      }
    }

    // 4. Mark pending commission entries as paid (R17)
    await CommissionEntry.updateMany(
      { tenantId, userId: ps.userId, status: 'pending' },
      { $set: { status: 'paid', payrollRunId: run._id } }
    );
  }

  // 5. Update Payslips status
  await Payslip.updateMany(
    { tenantId, payrollRunId: run._id },
    { $set: { status: 'paid' } }
  );

  // 6. Update Run status
  run.status = 'paid';
  run.paidAt = new Date();
  run.paymentMethod = paymentMethod;
  run.idempotencyKey = effectiveIdempotencyKey;
  run.paymentPostingId = journalEntry?._id || null;
  await run.save();

  return run;
}

export async function reverseRun({ tenantId, runId, reason = 'Administrative reversal', actorId }) {
  const run = PayrollRun.findOne({ _id: runId, tenantId });
  if (!run) throw notFound('Payroll run not found');

  if (run.status !== 'paid' && run.status !== 'approved') {
    throw badRequest(`Cannot reverse payroll run in status: ${run.status}`);
  }

  if (run.status === 'paid') {
    // 1. Reverse financial ledger entry (R93)
    if (run.paymentPostingId) {
      await reverseDisbursement({
        tenantId,
        postingId: run.paymentPostingId,
        reason,
        reversedBy: actorId,
      });
    }

    // 2. Restore recovered salary advances back to 'approved'
    const recoveries = await AdvanceRecovery.find({ tenantId, payrollRunId: run._id });
    for (const rec of recoveries) {
      await SalaryAdvance.updateOne(
        { _id: rec.advanceId, tenantId },
        {
          $set: {
            status: 'approved',
            recoveredAt: null,
            recoveredInPayrollRunId: null,
          },
        }
      );
    }
    await AdvanceRecovery.deleteMany({ tenantId, payrollRunId: run._id });

    // 3. Restore commission entries back to 'pending'
    await CommissionEntry.updateMany(
      { tenantId, payrollRunId: run._id },
      { $set: { status: 'pending', payrollRunId: null } }
    );

    // 4. Mark PayrollPosting reversed
    await PayrollPosting.updateOne(
      { tenantId, sourceType: 'payroll_run', sourceId: run._id.toString() },
      { $set: { status: 'reversed', reversedAt: new Date() } }
    );
  }

  // Update Payslips
  await Payslip.updateMany(
    { tenantId, payrollRunId: run._id },
    { $set: { status: 'reversed' } }
  );

  // Update Run
  run.status = 'reversed';
  run.reversedAt = new Date();
  run.reversedBy = actorId;
  run.reversalReason = reason;
  await run.save();

  return run;
}

export async function listRuns({ tenantId, branchId = null, period = null, status = null }) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (period) query.period = period;
  if (status) query.status = status;

  return await PayrollRun.find(query).sort({ period: -1, createdAt: -1 });
}

export async function getRunDetails({ tenantId, runId }) {
  const run = await PayrollRun.findOne({ _id: runId, tenantId });
  if (!run) throw notFound('Payroll run not found');

  const payslips = await Payslip.find({ tenantId, payrollRunId: run._id })
    .populate('userId', 'name email')
    .populate('staffId', 'department designation');

  return { run, payslips };
}

// ---------------------------------------------------------------------------
// 2. Payslip Queries (R15, R16)
// ---------------------------------------------------------------------------

export async function listPayslips({ tenantId, payrollRunId = null, userId = null, period = null }) {
  const query = { tenantId };
  if (payrollRunId) query.payrollRunId = payrollRunId;
  if (userId) query.userId = userId;
  if (period) query.period = period;

  return await Payslip.find(query)
    .populate('userId', 'name email')
    .populate('staffId', 'department designation')
    .sort({ period: -1 });
}

export async function getPayslipById({ tenantId, payslipId }) {
  const payslip = await Payslip.findOne({ _id: payslipId, tenantId })
    .populate('userId', 'name email')
    .populate('staffId', 'department designation nic')
    .populate('payrollRunId');

  if (!payslip) throw notFound('Payslip not found');
  return payslip;
}

// ---------------------------------------------------------------------------
// 3. Salary Advances (R18)
// ---------------------------------------------------------------------------

export async function requestAdvance({ tenantId, userId, amountCents, reason }) {
  if (!amountCents || amountCents < 0) {
    throw badRequest('Advance amount must be greater than 0');
  }
  if (!reason || !reason.trim()) {
    throw badRequest('Reason is required for salary advance request');
  }

  const staff = await StaffProfile.findOne({ tenantId, userId });

  const advance = new SalaryAdvance({
    tenantId,
    userId,
    staffId: staff?._id || null,
    amountCents: round(amountCents),
    reason: reason.trim(),
    status: 'pending',
  });

  advance.save();
  return advance;
}

export async function approveAdvance({ tenantId, advanceId, actorId }) {
  const advance = await SalaryAdvance.findOne({ _id: advanceId, tenantId });
  if (!advance) throw notFound('Salary advance request not found');

  if (advance.status !== 'pending') {
    throw badRequest(`Cannot approve advance in status: ${advance.status}`);
  }

  advance.status = 'approved';
  advance.approvedBy = actorId;
  advance.approvedAt = new Date();
  await advance.save();

  return advance;
}

export async function rejectAdvance({ tenantId, advanceId, reason, actorId }) {
  const advance = await SalaryAdvance.findOne({ _id: advanceId, tenantId });
  if (!advance) throw notFound('Salary advance request not found');

  if (advance.status !== 'pending') {
    throw badRequest(`Cannot reject advance in status: ${advance.status}`);
  }

  advance.status = 'rejected';
  advance.rejectionReason = reason || 'Rejected by management';
  await advance.save();

  return advance;
}

export async function listAdvances({ tenantId, userId = null, status = null }) {
  const query = { tenantId };
  if (userId) query.userId = userId;
  if (status) query.status = status;

  return await SalaryAdvance.find(query)
    .populate('userId', 'name email')
    .sort({ createdAt: 1 });
}

// ---------------------------------------------------------------------------
// 4. Commission Rules & Entries (R17, R94)
// ---------------------------------------------------------------------------

export async function createCommissionRule({ tenantId, payload }) {
  const {
    name,
    ruleType,
    ratePercent = 0,
    flatAmountCents = 0,
    tiers = [],
    effectiveFrom = new Date(),
    effectiveTo = null,
    applicableRoles = [],
    applicableUsers = [],
    branchId = null,
  } = payload;

  if (!name || !name.trim()) throw badRequest('Commission rule name is required');
  if (!['percent_of_profit', 'flat_per_item', 'tiered_volume'].includes(ruleType)) {
    throw badRequest('Invalid ruleType');
  }

  const rule = new CommissionRule({
    tenantId,
    name: name.trim(),
    ruleType,
    ratePercent,
    flatAmountCents: round(flatAmountCents),
    tiers,
    effectiveFrom,
    effectiveTo,
    applicableRoles,
    applicableUsers,
    branchId,
    isActive: true,
  });

  await rule.save();
  return rule;
}

export async function listCommissionRules({ tenantId, branchId = null, isActive = null }) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (isActive !== null) query.isActive = Boolean(isActive);

  return await CommissionRule.find(query).sort({ createdAt: -1 });
}

export async function listCommissionEntries({ tenantId, userId = null, status = null, payrollRunId = null }) {
  const query = { tenantId };
  if (userId) query.userId = userId;
  if (status) query.status = status;
  if (payrollRunId) query.payrollRunId = payrollRunId;

  return await CommissionEntry.find(query)
    .populate('userId', 'name email')
    .sort({ createdAt: -1 });
}

// ---------------------------------------------------------------------------
// 5. Performance Targets (R19)
// ---------------------------------------------------------------------------

export async function setPerformanceTarget({
  tenantId,
  title,
  scopeType,
  targetRefId,
  period,
  targetAmountCents = 0,
  targetUnits = 0,
  bonusAmountCents = 0,
  notes = '',
}) {
  if (!title || !title.trim()) throw badRequest('Target title is required');
  if (!scopeType || !['individual', 'branch', 'role'].includes(scopeType)) {
    throw badRequest('Invalid scopeType');
  }
  if (!targetRefId) throw badRequest('targetRefId is required');
  if (!period || !/^\d{4}-\d{2}$/.test(period)) throw badRequest('Period is required in YYYY-MM format');

  const filter = { tenantId, scopeType, targetRefId, period };
  const update = {
    title: title.trim(),
    targetAmountCents: round(targetAmountCents),
    targetUnits,
    bonusAmountCents: round(bonusAmountCents),
    notes: notes.trim(),
  };

  const target = await PerformanceTarget.findOneAndUpdate(
    filter,
    { $set: update },
    { upsert: true, runValidators: true }
  );

  return target;
}

export async function getPerformanceTargets({ tenantId, scopeType = null, targetRefId = null, period = null }) {
  const query = { tenantId };
  if (scopeType) query.scopeType = scopeType;
  if (targetRefId) query.targetRefId = targetRefId;
  if (period) query.period = period;

  return await PerformanceTarget.find(query).sort({ period: -1 });
}

export async function updatePerformanceProgress({ tenantId, targetId, achievedAmountCents, achievedUnits }) {
  const target = await PerformanceTarget.findOne({ _id: targetId, tenantId });
  if (!target) throw notFound('Performance target not found');

  if (achievedAmountCents !== undefined) target.achievedAmountCents = round(achievedAmountCents);
  if (achievedUnits !== undefined) target.achievedUnits = achievedUnits;

  // Determine achievement status
  const amountMet = target.targetAmountCents > 0 ? target.achievedAmountCents > target.targetAmountCents : true;
  const unitsMet = target.targetUnits > 0 ? target.achievedUnits >= target.targetUnits : true;

  target.status = amountMet && unitsMet ? 'achieved' : 'in_progress';
  await target.save();

  return target;
}
