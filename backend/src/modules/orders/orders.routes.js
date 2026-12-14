import express from 'express';
import { protect } from '../../core/auth.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { requirePermission } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import * as controller from './orders.controller.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

router.post('/', requirePermission('pos.create'), wrap(controller.createOrder));
router.get('/', requirePermission('pos.view'), wrap(controller.listOrders));
router.get('/:id', requirePermission('pos.view'), wrap(controller.getOrder));
router.patch('/:id/status', wrap(controller.transitionOrder));
router.post('/convert-quotation', requirePermission('pos.create'), wrap(controller.convertFromQuotation));
router.post('/:id/invoice', requirePermission('pos.create'), wrap(controller.invoiceOrder));

export default router;
