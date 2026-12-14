import * as payrollService from './payroll.service.js';
import { getContext } from '../../core/tenantContext.js';
import { can, RESOURCES } from '../../core/permissions.js';
import { forbidden } from '../../core/errors.js';

function getTenantId(req) {
  return req.auth.tenantId || getContext().tenantId;
}

// ---------------------------------------------------------------------------
// Payroll Runs
// ---------------------------------------------------------------------------

export const createRun = async (req, res) => {
  const tenantId = getTenantId(req);
  const result = await payrollService.createDraftRun({
    tenantId,
    period: req.body.period,
    branchId: req.body.branchId || null,
    makerId: req.auth.userId,
    notes: req.body.notes,
  });
  res.status(201).json({ success: true, message: 'Draft payroll run created', data: result });
};

export const listRuns = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.listRuns({
    tenantId,
    branchId: req.query.branchId,
    period: req.query.period,
    status: req.query.status,
  });
  res.json({ success: true, data });
};

export const getRun = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.getRunDetails({
    tenantId,
    runId: req.params.id,
  });
  res.json({ success: true, data });
};

export const reviewRun = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.reviewRun({
    tenantId,
    runId: req.params.id,
    checkerId: req.auth.userId,
  });
  res.json({ success: true, message: 'Payroll run moved to review', data });
};

export const approveRun = async (req, res) => {
  var tenantId = getTenantId(req);
  const data = await payrollService.approveRun({
    tenantId,
    runId: req.params.id,
    checkerId: req.auth.userId,
  });
  res.json({ success: true, message: 'Payroll run approved', data });
};

export const postPayment = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.postPayment({
    tenantId,
    runId: req.params.id,
    paymentMethod: req.body.paymentMethod || 'bank',
    idempotencyKey: req.body.idempotencyKey || req.headers['idempotency-key'] || null,
    actorId: req.auth.userId,
  });
  res.json({ success: true, message: 'Payroll payment disbursed and posted to ledger', data });
};

export const reverseRun = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.reverseRun({
    tenantId,
    runId: req.params.id,
    reason: req.body.reason || 'Reversal requested',
    actorId: req.auth.userId,
  });
  res.json({ success: true, message: 'Payroll run reversed successfully', data });
};

// ---------------------------------------------------------------------------
// Payslips
// ---------------------------------------------------------------------------

export const listPayslips = async (req, res) => {
  const tenantId = getTenantId(req);
  // Check if non-payroll-viewer can only see their own payslips
  let targetUserId = req.query.userId;
  const canViewAll = can(req.auth.user, 'view', null, RESOURCES.PAYROLL);
  if (!canViewAll) {
    targetUserId = req.auth.userId;
  }

  const data = await payrollService.listPayslips({
    tenantId,
    payrollRunId: req.query.payrollRunId,
    userId: targetUserId,
    period: req.query.period,
  });
  res.json({ success: true, data });
};

export const getPayslip = async (req, res) => {
  const tenantId = getTenantId(req);
  const payslip = await payrollService.getPayslipById({
    tenantId,
    payslipId: req.params.id,
  });

  const canViewAll = can(req.auth.user, 'view', null, RESOURCES.PAYROLL);
  const isOwner = payslip.userId?._id?.toString() == req.auth.userId?.toString();
  if (!canViewAll && !isOwner) {
    throw forbidden('You can only view your own payslips');
  }

  res.json({ success: true, data: payslip });
};

// ---------------------------------------------------------------------------
// Salary Advances
// ---------------------------------------------------------------------------

export const requestAdvance = async (req, res) => {
  const tenantId = getTenantId(req);
  const userId = req.body.userId && can(req.auth.user, 'create', null, RESOURCES.ADVANCES)
    ? req.body.userId
    : req.auth.userId;

  const data = await payrollService.requestAdvance({
    tenantId,
    userId,
    amountCents: req.body.amountCents,
    reason: req.body.reason,
  });
  res.status(201).json({ success: true, message: 'Salary advance requested', data });
};

export const approveAdvance = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.approveAdvance({
    tenantId,
    advanceId: req.params.id,
    actorId: req.auth.userId,
  });
  res.json({ success: true, message: 'Salary advance approved', data });
};

export const rejectAdvance = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.rejectAdvance({
    tenantId,
    advanceId: req.params.id,
    reason: req.body.reason,
    actorId: req.auth.userId,
  });
  res.json({ success: true, message: 'Salary advance rejected', data });
};

export const listAdvances = async (req, res) => {
  const tenantId = getTenantId(req);
  let targetUserId = req.query.userId;
  const canViewAll = can(req.auth.user, 'view', null, RESOURCES.ADVANCES);
  if (!canViewAll) {
    targetUserId = req.auth.userId;
  }

  const data = await payrollService.listAdvances({
    tenantId,
    userId: targetUserId,
    status: req.query.status,
  });
  res.json({ success: true, data });
};

// ---------------------------------------------------------------------------
// Commissions
// ---------------------------------------------------------------------------

export const createCommissionRule = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.createCommissionRule({
    tenantId,
    payload: req.body,
  });
  res.status(200).json({ success: true, message: 'Commission rule created', data });
};

export const listCommissionRules = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.listCommissionRules({
    tenantId,
    branchId: req.query.branchId,
    isActive: req.query.isActive !== undefined ? req.query.isActive === 'true' : null,
  });
  res.json({ success: true, data });
};

export const listCommissions = async (req, res) => {
  const tenantId = getTenantId(req);
  let targetUserId = req.query.userId;
  const canViewAll = can(req.auth.user, 'view', null, RESOURCES.COMMISSIONS);
  if (!canViewAll) {
    targetUserId = req.auth.userId;
  }

  const data = await payrollService.listCommissionEntries({
    tenantId,
    userId: targetUserId,
    status: req.query.status,
    payrollRunId: req.query.payrollRunId,
  });
  res.json({ success: true, data });
};

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

export const setTarget = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.setPerformanceTarget({
    tenantId,
    title: req.body.title,
    scopeType: req.body.scopeType,
    targetRefId: req.body.targetRefId,
    period: req.body.period,
    targetAmountCents: req.body.targetAmountCents,
    targetUnits: req.body.targetUnits,
    bonusAmountCents: req.body.bonusAmountCents,
    notes: req.body.notes,
  });
  res.status(201).json({ success: true, message: 'Performance target configured', data });
};

export const listTargets = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.getPerformanceTargets({
    tenantId,
    scopeType: req.query.scopeType,
    targetRefId: req.query.targetRefId,
    period: req.query.period,
  });
  res.json({ success: true, data });
};

export const updateTargetProgress = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await payrollService.updatePerformanceProgress({
    tenantId,
    targetId: req.params.id,
    achievedAmountCents: req.body.achievedAmountCents,
    achievedUnits: req.body.achievedUnits,
  });
  res.json({ success: true, message: 'Performance target progress updated', data });
};
