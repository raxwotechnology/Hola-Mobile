import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission, requireSpecial, hasSpecial } from '../../../core/permissions.js';
import { wrap, badRequest } from '../../../core/errors.js';
import { resolveBranch } from '../utils/branch.js';
import * as reloadService from '../services/reload.service.js';
import * as recoveryService from '../services/recovery.service.js';

const router = express.Router();
router.use(protect, subscriptionGuard);
const t = (req) => req.auth.tenantId;
const key = (req) => req.headers['idempotency-key'] || req.body?.idempotencyKey || undefined;

// ---- Reload sheets (R58/R59)
router.post('/sheets/open', requirePermission('pos.create'), wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  const { operator, date, denominationsCents, firstOpening } = req.body || {};
  res.status(201).json({ success: true, data: await reloadService.openSheet({ tenantId: t(req), branchId: branch._id, operator, date, denominationsCents, firstOpening, userId: req.auth.userId }) });
}));
router.post('/sheets/:id/add', requirePermission('pos.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await reloadService.addStock({ tenantId: t(req), sheetId: req.params.id, denominationCents: req.body?.denominationCents, qty: req.body?.qty, userId: req.auth.userId }) });
}));
router.post('/sheets/:id/close', requirePermission('pos.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await reloadService.closeSheet({ tenantId: t(req), sheetId: req.params.id, closing: req.body?.closing, userId: req.auth.userId }) });
}));
router.post('/sheets/:id/reopen', requireSpecial('void_invoice'), wrap(async (req, res) => {
  res.json({ success: true, data: await reloadService.reopenSheet({ tenantId: t(req), sheetId: req.params.id, reason: req.body?.reason, userId: req.auth.userId }) });
}));

// ---- Ledger and distributor (R60/R61)
router.get('/transactions', requirePermission('pos.view'), wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  res.json({ success: true, data: await reloadService.listTransactions({ tenantId: t(req), branchId: branch._id, operator: req.query.operator }) });
}));
router.post('/transactions', requirePermission('pos.create'), wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  const { operator, denominationCents, qty, receiptRef } = req.body || {};
  res.status(201).json({ success: true, data: await reloadService.recordTransaction({ tenantId: t(req), branchId: branch._id, operator, denominationCents, qty, receiptRef, cashierId: req.auth.userId, idempotencyKey: key(req) }) });
}));
router.post('/transactions/:id/reverse', requireSpecial('void_invoice'), wrap(async (req, res) => {
  res.json({ success: true, data: await reloadService.reverseTransaction({ tenantId: t(req), transactionId: req.params.id, reason: req.body?.reason, cashierId: req.auth.userId }) });
}));
router.post('/distributor-payments', requirePermission('finance.create'), wrap(async (req, res) => {
  const branch = await resolveBranch(req);
  const { operator, amountCents, method, reference } = req.body || {};
  res.status(201).json({ success: true, data: await reloadService.payDistributor({ tenantId: t(req), branchId: branch._id, operator, amountCents, method, reference, userId: req.auth.userId, idempotencyKey: key(req) }) });
}));

// ---- Shortage recovery (R63)
router.get('/recovery/:sessionId', wrap(async (req, res) => res.json({ success: true, data: await recoveryService.forSession({ tenantId: t(req), sessionId: req.params.sessionId }) })));
router.post('/recovery/:sessionId/request', requirePermission('finance.create'), wrap(async (req, res) => {
  res.status(201).json({ success: true, data: await recoveryService.request({ tenantId: t(req), sessionId: req.params.sessionId, amountCents: req.body?.amountCents, userId: req.auth.userId }) });
}));
router.post('/recovery/:sessionId/requests/:requestId/approve', requireSpecial('void_invoice'), wrap(async (req, res) => {
  res.json({ success: true, data: await recoveryService.approve({ tenantId: t(req), sessionId: req.params.sessionId, requestId: req.params.requestId, approverId: req.auth.userId }) });
}));
router.post('/recovery/:sessionId/requests/:requestId/cancel', requirePermission('finance.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await recoveryService.cancel({ tenantId: t(req), sessionId: req.params.sessionId, requestId: req.params.requestId, userId: req.auth.userId }) });
}));

export default router;
