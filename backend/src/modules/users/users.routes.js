import express from 'express';
import rateLimit from 'express-rate-limit';
import * as c from './users.controller.js';
import { protect } from '../../core/auth.js';
import { requireCan, RESOURCES, can } from '../../core/permissions.js';
import { wrap, forbidden } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { config } from '../../core/config.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

// any signed-in user may ask for approval; rate limited like /api/auth
const pinLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.authRateLimitMax, standardHeaders: true, legacyHeaders: false });
router.post('/verify-pin', pinLimit, wrap(c.verifyPin));
router.post('/verify-pos-pin', pinLimit, wrap(c.verifyPosPin));

const checkCanSetPin = (req, res, next) => {
  const targetId = String(req.params.id || req.body?.userId || req.auth?.userId);
  const isSelf = String(req.auth?.userId) == targetId;
  const hasStaffAdmin = can(req.auth, 'configure', null, RESOURCES.STAFF) || can(req.auth, 'edit_draft', null, RESOURCES.STAFF);
  if (!isSelf && !hasStaffAdmin) {
    return next(forbidden('You can only configure your own POS PIN or require staff management permission'));
  }
  next();
};
router.post('/:id/pos-pin', checkCanSetPin, wrap(c.setPosPin));

router.get('/', requireCan('view', RESOURCES.USERS), wrap(c.list));
router.post('/', requireCan('create', RESOURCES.USERS), wrap(c.create));
router.get('/:id/effective-permissions', requireCan('view', RESOURCES.USERS), wrap(c.getEffectivePermissions));
router.put('/:id/grants', requireCan('configure', RESOURCES.ROLES), wrap(c.updateGrants));
router.get('/:id', requireCan('view', RESOURCES.USERS), wrap(c.get));
router.put('/:id', requireCan('edit_draft', RESOURCES.USERS), wrap(c.update));
router.post('/:id/deactivate', requireCan('edit_draft', RESOURCES.USERS), wrap(c.deactivate));
router.post('/:id/activate', requireCan('edit_draft', RESOURCES.USERS), wrap(c.activate));

export default router;
