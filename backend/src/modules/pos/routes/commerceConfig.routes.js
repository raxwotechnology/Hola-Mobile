import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission } from '../../../core/permissions.js';
import { wrap } from '../../../core/errors.js';
import * as configService from '../services/commerceConfig.service.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

router.get(
  '/',
  requirePermission('settings.view'),
  wrap(async (req, res) => {
    const config = await configService.getActiveCommerceConfig({ tenantId: req.auth.tenantId });
    console.log('DEBUG', config);
    res.json({ success: true, data: config });
  })
);

router.put(
  '/',
  requirePermission('settings.edit'),
  wrap(async (req, res) => {
    const updated = await configService.updateCommerceConfig({
      tenantId: req.auth.tenantId,
      payload: req.body,
      actorId: req.auth.userId,
    });
    res.json({ success: true, message: 'Commerce configuration updated successfully', data: updated });
  })
);

router.get(
  '/history',
  requirePermission('settings.view'),
  wrap(async (req, res) => {
    const history = await configService.listConfigHistory({ tenantId: req.auth.tenantId });
    res.json({ success: true, data: history });
  })
);

export default router;
