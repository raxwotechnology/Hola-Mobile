import express from 'express';
import * as c from './payroll.controller.js';
import { protect } from '../../core/auth.js';
import { requireCan, RESOURCES } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';

const router = express.Router();
router.use(protect, subscriptionGuard);

// ---------------------------------------------------------------------------
// Payroll Runs (R14, R15, R16, R93)
// ---------------------------------------------------------------------------
router.post('/runs', requireCan('create', RESOURCES.PAYROLL), wrap(c.createRun));
router.get('/runs', requireCan('view', RESOURCES.PAYROLL), wrap(c.listRuns));
router.get('/runs/:id', requireCan('view', RESOURCES.PAYROLL), wrap(c.getRun));
router.post('/runs/:id/review', requireCan('approve', RESOURCES.PAYROLL), wrap(c.reviewRun));
router.post('/runs/:id/approve', requireCan('approve', RESOURCES.PAYROLL), wrap(c.approveRun));
router.post('/runs/:id/pay', requireCan('post_approve', RESOURCES.PAYROLL), wrap(c.postPayment));
router.post('/runs/:id/reverse', requireCan('reverse', RESOURCES.PAYROLL), wrap(c.reverseRun));

// ---------------------------------------------------------------------------
// Payslips (R15, R16)
// ---------------------------------------------------------------------------
router.get('/payslips', wrap(c.listPayslips));
router.get('/payslips/:id', wrap(c.getPayslip));

// ---------------------------------------------------------------------------
// Salary Advances (R18)
// ---------------------------------------------------------------------------
router.post('/advances', wrap(c.requestAdvance));
router.get('/advances', wrap(c.listAdvances));
router.post('/advances/:id/approve', requireCan('approve', RESOURCES.ADVANCES), wrap(c.approveAdvance));
router.post('/advances/:id/reject', requireCan('approve', RESOURCES.ADVANCES), wrap(c.rejectAdvance));

// ---------------------------------------------------------------------------
// Commissions (R17, R94)
// ---------------------------------------------------------------------------
router.post('/commission-rules', requireCan('configure', RESOURCES.COMMISSIONS), wrap(c.createCommissionRule));
router.get('/commission-rules', requireCan('view', RESOURCES.COMMISSIONS), wrap(c.listCommissionRules));
router.get('/commissions', wrap(c.listCommissions));

// ---------------------------------------------------------------------------
// Targets (R19)
// ---------------------------------------------------------------------------
router.post('/targets', requireCan('create', RESOURCES.TARGETS), wrap(c.setTarget));
router.get('/targets', requireCan('view', RESOURCES.TARGETS), wrap(c.listTargets));
router.patch('/targets/:id/progress', requireCan('edit', RESOURCES.TARGETS), wrap(c.updateTargetProgress));

export default router;
