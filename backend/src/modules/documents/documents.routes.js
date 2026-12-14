import express from 'express';
import * as c from './documents.controller.js';
import { protect } from '../../core/auth.js';
import { requireCan, RESOURCES } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

// Document Template Management (R20)
router.post('/templates', requireCan('create', RESOURCES.TEMPLATES), wrap(c.createTemplate));
router.get('/templates', requireCan('view', RESOURCES.TEMPLATES), wrap(c.listTemplates));
router.get('/templates/:id', requireCan('view', RESOURCES.TEMPLATES), wrap(c.getTemplate));
router.put('/templates/:id', requireCan('edit', RESOURCES.TEMPLATES), wrap(c.updateTemplate));

// Issue Document from Template (R21)
router.post('/issue', requireCan('create', RESOURCES.TEMPLATES), wrap(c.issueDocument));

// Issued Document Snapshots
router.get('/issued', requireCan('view', RESOURCES.TEMPLATES), wrap(c.listIssued));
router.get('/issued/:id', wrap(c.getIssued));

export default router;
