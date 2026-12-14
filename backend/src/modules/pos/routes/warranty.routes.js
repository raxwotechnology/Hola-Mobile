import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission } from '../../../core/permissions.js';
import { wrap, AppError } from '../../../core/errors.js';
import * as warrantyService from '../services/warranty.service.js';
import * as planCorrection from '../services/plan.correction.service.js';
import * as shareService from '../services/share.service.js';
import { createLimiter } from '../warranty.rules.js';

// ---- Public lookup (no sign-in). Mount this router on its own path, e.g. /api/public/warranty.
// The storefront middleware must set req.tenantId (resolved from the shop's domain); we never take it from the query string.
export const publicRouter = express.Router();
const allow = createLimiter({ max: 5, windowMs: 60000 });
publicRouter.get('/lookup', wrap(async (req, res) => {
  const key = `${req.tenantId || 'none'}:${req.ip}`;
  if (!allow(key)) throw new AppError(429, 'Too many lookups. Please wait a minute and try again.', 'RATE_LIMITED');
  if (!req.tenantId) throw new AppError(404, 'Shop not found', 'TENANT_REQUIRED');
  res.json({ success: true, data: await warrantyService.publicLookup({ tenantId: req.tenantId, imei: req.query.imei }) });
}));

// ---- Staff
const router = express.Router();
router.use(protect, subscriptionGuard);
const t = (req) => req.auth.tenantId;

router.get('/imei/:imei', requirePermission('pos.view'), wrap(async (req, res) => res.json({ success: true, data: await warrantyService.getByImei({ tenantId: t(req), imei: req.params.imei }) })));
router.post('/from-invoice/:invoiceId', requirePermission('pos.create'), wrap(async (req, res) => {
  res.status(201).json({ success: true, data: await warrantyService.createForInvoice({ tenantId: t(req), invoiceId: req.params.invoiceId, termMonths: req.body?.termMonths || 12, userId: req.auth.userId }) });
}));
router.post('/:id/claims', requirePermission('pos.create'), wrap(async (req, res) => {
  res.status(201).json({ success: true, data: await warrantyService.addClaim({ tenantId: t(req), warrantyId: req.params.id, issue: req.body.issue, userId: req.auth.userId }) });
}));
router.post('/:id/claims/:claimId/decide', requirePermission('finance.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await warrantyService.resolveClaim({ tenantId: t(req), warrantyId: req.params.id, claimId: req.params.claimId, status: req.body?.status, resolution: req.body?.resolution, userId: req.auth.userId }) });
}));

// ---- HP schedule corrections (R53) and invoice sharing (R37) live here to keep the mount list short
router.post('/plans/:planId/correct', requirePermission('finance.create'), wrap(async (req, res) => {
  res.json({ success: true, data: await planCorrection.correct({ tenantId: t(req), planId: req.params.planId, changes: req.body?.changes, reason: req.body?.reason, userId: req.auth.userId }) });
}));
router.get('/plans/:planId/history', requirePermission('finance.view'), wrap(async (req, res) => res.json({ success: true, data: await planCorrection.history({ tenantId: t(req), planId: req.params.planId }) })));
router.post('/invoices/:invoiceId/share', requirePermission('pos.view'), wrap(async (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.json({ success: true, data: await shareService.invoiceShareLink({ tenantId: t(req), invoiceId: req.params.invoiceId, confirmedPhone: req.body?.confirmedPhone, overrideReason: req.body?.overrideReason, origin, userId: req.auth.userId }) });
}));

export default router;
