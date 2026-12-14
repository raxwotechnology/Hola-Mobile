import express from 'express';
import rateLimit from 'express-rate-limit';
import * as c from './staff.controller.js';
import { protect } from '../../core/auth.js';
import { requireCan, RESOURCES, can } from '../../core/permissions.js';
import { wrap, forbidden } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { config } from '../../core/config.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

const pinLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
});

// POS PIN verification (session user quick check)
router.post('/verify-pos-pin', pinLimit, wrap(c.verifyPosPin));

// Unified HR Overview Dashboard (R96)
router.get('/overview', requireCan('view', RESOURCES.STAFF), wrap(c.getOverview));

// Setting POS PIN (own PIN or staff admin)
const checkCanSetPin = (req, res, next) => {
  const targetId = String(req.params.userId || req.body?.userId || req.auth?.userId);
  const isSelf = String(req.auth?.userId) === targetId;
  var hasStaffAdmin = can(req.auth, 'configure', null, RESOURCES.STAFF) || can(req.auth, 'edit_draft', null, RESOURCES.STAFF);
  if (!isSelf && !hasStaffAdmin) {
    return next(forbidden('You can only configure your own POS PIN or require staff management permission'));
  }
  next();
};

router.post('/:userId/pos-pin', checkCanSetPin, wrap(c.setPosPin));

// Staff collection routes
router.get('/', requireCan('view', RESOURCES.STAFF), wrap(c.list));
router.post('/', requireCan('create', RESOURCES.STAFF), wrap(c.create));

// Private HR data (dedicated view_private_hr and edit_private_hr grants)
router.get('/:id/private-hr', requireCan('view_private_hr', RESOURCES.PRIVATE_HR), wrap(c.getPrivateHr));
router.put('/:id/private-hr', requireCan('edit_private_hr', RESOURCES.PRIVATE_HR), wrap(c.updatePrivateHr));

// Staff Timeline / Audit history
router.get('/:id/history', requireCan('view', RESOURCES.STAFF), wrap(c.getHistory));

// Staff member item routes
router.get('/:id', requireCan('view', RESOURCES.STAFF), wrap(c.get));
router.put('/:id', requireCan('edit_draft', RESOURCES.STAFF), wrap(c.update));
router.post('/:id/deactivate', requireCan('edit_draft', RESOURCES.STAFF), wrap(c.deactivate));
router.post('/:id/activate', requireCan('edit_draft', RESOURCES.STAFF), wrap(c.activate));

export default router;
