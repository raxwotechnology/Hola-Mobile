import express from 'express';
import * as c from './leaves.controller.js';
import { protect } from '../../core/auth.js';
import { requireCan, RESOURCES } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

router.get('/balance', wrap(c.getBalance));
router.get('/calendar', requireCan('view', RESOURCES.LEAVES), wrap(c.calendar));

router.get('/', requireCan('view', RESOURCES.LEAVES), wrap(c.list));
router.post('/apply', wrap(c.apply));

// Approval workflow
router.post('/:id/approve', requireCan('post_approve', RESOURCES.LEAVES), wrap(c.approve));
router.post('/:id/reject', requireCan('post_approve', RESOURCES.LEAVES), wrap(c.reject));
router.post('/:id/cancel', wrap(c.cancel));

export default router;
