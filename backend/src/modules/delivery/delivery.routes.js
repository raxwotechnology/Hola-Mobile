import express from 'express';
import { protect } from '../../core/auth.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { requirePermission } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import * as controller from './delivery.controller.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

router.get('/', wrap(controller.listJobs));
router.get('/:id', requirePermission('pos.view'), wrap(controller.getJob));
router.patch('/:id/assign', requirePermission('pos.edit'), wrap(controller.assignDriver));
router.patch('/:id/status', requirePermission('pos.edit'), wrap(controller.updateStatus));
router.post('/:id/settle-cod', requirePermission('pos.create'), wrap(controller.settleCod));

export default router;
