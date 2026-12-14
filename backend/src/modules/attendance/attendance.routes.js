import express from 'express';
import * as c from './attendance.controller.js';
import { protect } from '../../core/auth.js';
import { requireCan, RESOURCES } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

// Clock in / out kiosk & mobile endpoints
router.post('/clock-in', wrap(c.clockIn));
router.post('/clock-out', wrap(c.clockOut));

// Attendance policy management
router.get('/policies', requireCan('view', RESOURCES.POLICIES), wrap(c.listPolicies));
router.post('/policies', requireCan('configure', RESOURCES.POLICIES), wrap(c.createPolicy));
router.post('/policies/assign', requireCan('assign', RESOURCES.POLICIES), wrap(c.assignPolicy));

// Records & corrections
router.get('/', requireCan('view', RESOURCES.ATTENDANCE), wrap(c.list));
router.put('/:id/correct', requireCan('edit_draft', RESOURCES.ATTENDANCE), wrap(c.correct));

export default router;
