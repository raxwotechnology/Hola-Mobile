import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission } from '../../../core/permissions.js';
import { wrap, badRequest } from '../../../core/errors.js';
import * as hpService from '../services/hp.service.js';
import { resolveBranch } from '../utils/branch.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

router.get(
  '/',
  requirePermission('pos.view'),
  wrap(async (req, res) => {
    const { branchId, customerId, status, page, limit } = req.query;
    const result = await hpService.listAgreements({
      tenantId: req.auth.tenantId,
      branchId,
      customerId,
      status,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    res.json({ success: true, ...result });
  })
);

router.post(
  '/',
  requirePermission('pos.create'),
  wrap(async (req, res) => {
    const branch = await resolveBranch(req);
    const agreement = await hpService.createHpAgreement({
      tenantId: req.auth.tenantId,
      branchId: branch._id,
      ...req.body,
    });
    res.status(201).json({ success: true, message: 'HP agreement created', data: agreement });
  })
);

router.get(
  '/:id/statement',
  requirePermission('pos.view'),
  wrap(async (req, res) => {
    const statement = await hpService.getAgreementStatement({
      tenantId: req.auth.tenantId,
      agreementId: req.params.id,
    });
    res.json({ success: true, data: statement });
  })
);

router.post(
  '/:id/collect',
  requirePermission('pos.create'),
  wrap(async (req, res) => {
    const { amountCents, paymentReference } = req.body;
    if (!amountCents) throw badRequest('Payment amount is required', 'MISSING_AMOUNT');

    const agreement = hpService.collectInstallmentPayment({
      tenantId: req.auth.tenantId,
      agreementId: req.params.id,
      amountCents,
      paymentReference,
    });

    res.json({ success: true, message: 'Installment payment collected', data: agreement });
  })
);

export default router;
