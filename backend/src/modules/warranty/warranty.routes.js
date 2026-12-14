import express from 'express';
import { protect } from '../../core/auth.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { requirePermission } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import * as controller from './warranty.controller.js';

const router = express.Router();

// Public safe lookup - no auth required
router.get('/public/:imei', wrap(controller.publicLookup));

// Protected tenant routes
router.use(protect, subscriptionGuard);

router.get('/', requirePermission('pos.view'), wrap(controller.listWarranties));
router.post('/register', requirePermission('pos.create'), wrap(controller.registerWarranty));
router.post('/rma', wrap(controller.createRma));
router.get('/rma', requirePermission('returns.view'), wrap(controller.listRma));
router.patch('/rma/:id/inspect', requirePermission('returns.approve'), wrap(controller.inspectRma));

export default router;
