import express from 'express';
import { protect } from '../../core/auth.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { requirePermission } from '../../core/permissions.js';
import { wrap, badRequest } from '../../core/errors.js';
import * as service from './reloads.service.js';
import { resolveBranch } from '../pos/utils/branch.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

// Reload sheets
router.get('/sheets', requirePermission('pos.view'), wrap(async (req, res) => {
  const result = await service.listReloadSheets({ tenantId: req.auth.tenantId, ...req.query });
  res.json({ success: true, data: result });
}));

router.post('/sheets', requirePermission('pos.create'), wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  const sheet = await service.recordDailySheet({
    tenantId: req.auth.tenantId,
    branchId: branch._id,
    cashierId: req.auth.userId,
    ...req.body,
  });
  res.status(201).json({ success: true, message: 'Daily reload sheet recorded', data: sheet });
}));

// Reload transactions
router.post('/transactions', wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  const entry = await service.addReloadTransaction({
    tenantId: req.auth.tenantId,
    branchId: branch._id,
    cashierId: req.auth.userId,
    ...req.body,
  });
  res.status(201).json({ success: true, message: 'Reload transaction recorded', data: entry });
}));

router.post('/transactions/:id/reverse', requirePermission('pos.edit'), wrap(async (req, res) => {
  const { reason } = req.body;
  const reversal = await service.reverseReloadTransaction({
    tenantId: req.auth.tenantId,
    entryId: req.params.id,
    actorId: req.auth.userId,
    reason,
  });
  res.json({ success: true, message: 'Transaction reversed', data: reversal });
}));

// Distributor payments
router.get('/distributor-payments', requirePermission('finance.view'), wrap(async (req, res) => {
  const result = await service.listDistributorPayments({ tenantId: req.auth.tenantId, branchId: req.query.branchId });
  res.json({ success: true, data: result });
}));

router.post('/distributor-payments', requirePermission('finance.create'), wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  const payment = await service.recordDistributorPayment({
    tenantId: req.auth.tenantId,
    branchId: branch._id,
    paidBy: req.auth.userId,
    ...req.body,
  });
  res.status(201).json({ success: true, message: 'Distributor payment recorded', data: payment });
}));

// Shortage recovery
router.post('/sessions/:id/recover-shortage', requirePermission('finance.edit'), wrap(async (req, res) => {
  const { recoveryAmountCents, reason } = req.body;
  if (!recoveryAmountCents) throw badRequest('Recovery amount is required', 'MISSING_AMOUNT');

  const result = await service.recoverCashShortage({
    tenantId: req.auth.tenantId,
    sessionId: req.params.id,
    recoveryAmountCents,
    reason,
    actorId: req.auth.userId,
  });

  res.json({ success: true, message: 'Shortage recovery processed and linked to payroll', data: result });
}));

export default router;
