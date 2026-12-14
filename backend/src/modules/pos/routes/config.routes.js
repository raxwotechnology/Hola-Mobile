import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission, requireSpecial, hasSpecial } from '../../../core/permissions.js';
import { wrap, badRequest } from '../../../core/errors.js';
import { resolveBranch } from '../utils/branch.js';
import * as configService from '../services/config.service.js';
import * as pricingService from '../services/pricing.service.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

// GET /api/pos/config  (active version) and /versions (history)
router.get('/', requirePermission('pos.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await configService.getActive(req.auth.tenantId) });
}));
router.get('/versions', requirePermission('finance.view'), wrap(async (req, res) => {
  res.json({ success: true, data: await configService.listVersions(req.auth.tenantId) });
}));

// POST /api/pos/config  -> new version; a failed validation leaves the active version untouched (422)
router.post('/', requirePermission('finance.create'), wrap(async (req, res) => {
  const doc = await configService.saveNewVersion({ tenantId: req.auth.tenantId, values: req.body?.values, note: req.body.note, userId: req.auth.userId });
  res.status(201).json({ success: true, data: { version: doc.version } });
}));

// POST /api/pos/config/quote  -> price + surcharge shown BEFORE the customer confirms
router.post('/quote', requirePermission('pos.view'), wrap(async (req, res) => {
  const { lines, shippingCents, taxCents, tenders } = req.body || {};
  if (!Array.isArray(lines) || !lines.length) throw badRequest('lines are required', 'EMPTY_CART');
  res.json({ success: true, data: await pricingService.quote({ tenantId: req.auth.tenantId, lines, shippingCents, taxCents, tenders }) });
}));

export default router;
