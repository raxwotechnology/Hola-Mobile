import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission, requireSpecial, hasSpecial } from '../../../core/permissions.js';
import { wrap, badRequest } from '../../../core/errors.js';
import { resolveBranch } from '../utils/branch.js';
import * as voucherService from '../services/voucher.service.js';
import * as promotionService from '../services/promotion.service.js';

const router = express.Router();
router.use(protect, subscriptionGuard);
const t = (req) => req.auth.tenantId;

// ---- Vouchers (R64/R65)
router.get('/templates', requirePermission('pos.view'), wrap(async (req, res) => res.json({ success: true, data: await voucherService.listTemplates(t(req)) })));
router.post('/templates/:key', requirePermission('finance.create'), wrap(async (req, res) => {
  res.status(201).json({ success: true, data: await voucherService.saveTemplate({ tenantId: t(req), key: req.params.key, data: req.body, userId: req.auth.userId }) });
}));
router.post('/issue', requirePermission('finance.create'), wrap(async (req, res) => {
  res.status(201).json({ success: true, data: await voucherService.issue({ tenantId: t(req), key: req.body?.key, count: req.body?.count || 1, userId: req.auth.userId }) });
}));
router.post('/validate', requirePermission('pos.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await voucherService.validate({ tenantId: t(req), code: req.body?.code, lines: req.body?.lines || [] }) });
}));
router.post('/reserve', wrap(async (req, res) => {
  res.json({ success: true, data: await voucherService.reserve({ tenantId: t(req), code: req.body?.code, ref: req.body?.ref, channel: req.body?.channel, lines: req.body?.lines || [] }) });
}));
router.post('/commit', requirePermission('pos.create'), wrap(async (req, res) => {
  const { code, ref, invoiceId, amountCents, channel } = req.body || {};
  res.json({ success: true, data: await voucherService.commit({ tenantId: t(req), code, ref, invoiceId, amountCents, channel }) });
}));
router.post('/release', requirePermission('pos.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await voucherService.release({ tenantId: t(req), code: req.body?.code, ref: req.body?.ref }) });
}));
router.get('/history/:code', requirePermission('pos.view'), wrap(async (req, res) => res.json({ success: true, data: await voucherService.history({ tenantId: t(req), code: req.params.code }) })));

// ---- Promotions (R66)
router.get('/promotions', requirePermission('pos.view'), wrap(async (req, res) => res.json({ success: true, data: await promotionService.list(t(req)) })));
router.post('/promotions/:key', requirePermission('finance.create'), wrap(async (req, res) => {
  res.status(201).json({ success: true, data: await promotionService.saveVersion({ tenantId: t(req), key: req.params.key, data: req.body, userId: req.auth.userId }) });
}));
router.post('/promotions-preview', requirePermission('pos.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await promotionService.preview({ tenantId: t(req), lines: req.body?.lines || [] }) });
}));

export default router;
