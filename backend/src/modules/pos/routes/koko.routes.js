import express from 'express';
import { protect } from '../../../core/auth.js';
import { subscriptionGuard } from '../../plans/planLimits.js';
import { requirePermission, requireSpecial, hasSpecial } from '../../../core/permissions.js';
import { wrap, badRequest } from '../../../core/errors.js';
import * as kokoService from '../services/koko.service.js';
import { resolveBranch } from '../utils/branch.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

router.get(
  '/',
  requirePermission('finance.view'),
  wrap(async (req, res) => {
    const { branchId, status, page, limit, filter } = req.query;
    if (page || (status && !filter)) {
      const result = await kokoService.listSettlements({
        tenantId: req.auth.tenantId,
        branchId,
        status,
        page: Number(page) || 1,
        limit: Number(limit) || 20,
      });
      return res.json({ success: true, ...result });
    }
    const branch = await resolveBranch(req, { allowAll: true });
    res.json({
      success: true,
      data: await kokoService.list({
        tenantId: req.auth.tenantId,
        branchId: branch?._id || null,
        filter: filter || 'all',
      }),
    });
  })
);

router.post(
  '/received',
  requirePermission('finance.create'),
  wrap(async (req, res) => {
    const { ids, bankReference, depositCents } = req.body || {};
    res.json({
      success: true,
      data: await kokoService.markReceived({
        tenantId: req.auth.tenantId,
        ids,
        bankReference,
        depositCents,
        userId: req.auth.userId,
      }),
    });
  })
);

router.post(
  '/batch',
  requirePermission('finance.create'),
  wrap(async (req, res) => {
    const branch = await resolveBranch(req);
    const { invoiceIds, feeRateBps, notes } = req.body;
    const settlement = await kokoService.createKokoSettlementBatch({
      tenantId: req.auth.tenantId,
      branchId: branch._id,
      invoiceIds,
      feeRateBps,
      notes,
      actorId: req.auth.userId,
    });
    res.status(201).json({ success: true, message: 'Settlement batch created', data: settlement });
  })
);

router.post(
  '/:id/reconcile',
  requirePermission('finance.edit'),
  wrap(async (req, res) => {
    const { bankReference } = req.body;
    const settlement = kokoService.reconcileDeposit({
      tenantId: req.auth.tenantId,
      settlementId: req.params.id,
      bankReference,
      actorId: req.auth.userId,
    });
    res.json({ success: true, message: 'Deposit reconciled successfully', data: settlement });
  })
);

router.post(
  '/:id/undo',
  wrap(async (req, res) => {
    const { reason } = req.body || {};
    try {
      const undone = await kokoService.undoReceived({
        tenantId: req.auth.tenantId,
        id: req.params.id,
        reason,
        userId: req.auth.userId,
      });
      return res.json({ success: true, data: undone });
    } catch (err) {
      if (err.status !== 404 && err.code != 'SETTLEMENT_NOT_FOUND') {
        throw err;
      }
      const settlement = await kokoService.undoReconciliation({
        tenantId: req.auth.tenantId,
        settlementId: req.params.id,
        reason,
        actorId: req.auth.userId,
      });
      return res.json({ success: true, message: 'Settlement reconciliation undone', data: settlement });
    }
  })
);

export default router;
