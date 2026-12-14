import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission, requireSpecial, hasSpecial } from '../../../core/permissions.js';
import { wrap, badRequest } from '../../../core/errors.js';
import { resolveBranch } from '../utils/branch.js';
import * as orderService from '../services/order.service.js';
import * as deliveryService from '../services/delivery.service.js';

const router = express.Router();
router.use(protect, subscriptionGuard);
const idOf = (req) => req.auth.userId;
const privileged = (req) => hasSpecial(req.auth.role, 'view_all_branches');

// ---- Orders (R34/R35)
router.get('/', requirePermission('pos.view'), wrap(async (req, res) => {
  const branch = resolveBranch(req, { allowAll: true });
  const data = await orderService.list({ tenantId: req.auth.tenantId, branchId: branch?._id || null, filters: req.query, page: req.query.page, limit: req.query.limit });
  res.json({ success: true, data });
}));

router.get('/export.csv', requirePermission('pos.view'), wrap(async (req, res) => {
  const branch = await resolveBranch(req, { allowAll: true });
  const { rows } = await orderService.list({ tenantId: req.auth.tenantId, branchId: branch?._id || null, filters: req.query, limit: 200 });
  res.type('text/csv').send(orderService.toCsv(rows));
}));

router.post('/from-invoice/:invoiceId', requirePermission('pos.create'), wrap(async (req, res) => {
  const order = await orderService.ensureOrderForInvoice({ tenantId: req.auth.tenantId, invoiceId: req.params.invoiceId, channel: req.body?.channel, isCod: !!req.body?.isCod, codExpectedCents: req.body?.codExpectedCents ?? null, userId: idOf(req) });
  await resolveBranch(req, { branchId: order.branchId });
  res.status(201).json({ success: true, data: order });
}));

router.post('/:id/status', requirePermission('pos.create'), wrap(async (req, res) => {
  const order = await orderService.changeStatus({ tenantId: req.auth.tenantId, orderId: req.params.id, to: req.body?.to, userId: idOf(req), note: req.body?.note });
  res.json({ success: true, data: order });
}));

router.post('/:id/return-receipt', requirePermission('pos.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await orderService.recordReturnReceipt({ tenantId: req.auth.tenantId, orderId: req.params.id, userId: idOf(req) }) });
}));

// ---- Delivery (R36)
router.post('/:id/assign', requirePermission('pos.create'), wrap(async (req, res) => {
  if (!req.body?.driverId) throw badRequest('driverId is required', 'DRIVER_REQUIRED');
  res.status(201).json({ success: true, data: await deliveryService.assign({ tenantId: req.auth.tenantId, orderId: req.params.id, driverId: req.body.driverId, userId: idOf(req), reason: req.body.reason }) });
}));

// the driver's own jobs only
router.get('/delivery/my-jobs', requirePermission('pos.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await deliveryService.myJobs({ tenantId: req.auth.tenantId, driverId: idOf(req) }) });
}));

router.post('/delivery/:jobId/start', requirePermission('pos.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await deliveryService.startRoute({ tenantId: req.auth.tenantId, jobId: req.params.jobId, userId: idOf(req), privileged: privileged(req) }) });
}));
router.post('/delivery/:jobId/deliver', requirePermission('pos.view'), wrap(async (req, res) => {
  const { proofUrl, note, exceptionApprovedBy } = req.body || {};
  res.json({ success: true, data: await deliveryService.deliver({ tenantId: req.auth.tenantId, jobId: req.params.jobId, userId: idOf(req), proofUrl, note, exceptionApprovedBy, privileged: privileged(req) }) });
}));
router.post('/delivery/:jobId/fail', requirePermission('pos.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await deliveryService.failAttempt({ tenantId: req.auth.tenantId, jobId: req.params.jobId, userId: idOf(req), reason: req.body?.reason, privileged: privileged(req) }) });
}));
router.post('/delivery/:jobId/return', requirePermission('pos.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await deliveryService.returnToBranch({ tenantId: req.auth.tenantId, jobId: req.params.jobId, userId: idOf(req), reason: req.body?.reason, privileged: privileged(req) }) });
}));

// COD handover: the receiver is the signed-in user and cannot be the driver of the job
router.post('/delivery/:jobId/cod-handover', requirePermission('finance.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await deliveryService.confirmCodHandover({ tenantId: req.auth.tenantId, jobId: req.params.jobId, receiverId: idOf(req), handedOverCents: req.body?.handedOverCents }) });
}));

export default router;
