import * as warrantyService from './warranty.service.js';
import { resolveBranch } from '../pos/utils/branch.js';
import { badRequest } from '../../core/errors.js';

export async function publicLookup(req, res) {
  const { imei } = req.params;
  const result = await warrantyService.getPublicWarrantyLookup(imei);
  res.json({ success: true, data: result });
}

export async function listWarranties(req, res) {
  const { q, status, page, limit } = req.query;
  const result = await warrantyService.listWarranties({
    tenantId: req.auth.tenantId,
    query: q,
    status,
    page: Number(page) || 1,
    limit: Number(limit) || 20,
  });
  res.json({ success: true, ...result });
}

export async function registerWarranty(req, res) {
  const warranty = await warrantyService.registerWarranty({
    tenantId: req.auth.tenantId,
    ...req.body,
  });
  res.status(201).json({ success: true, message: 'Warranty registered', data: warranty });
}

export async function createRma(req, res) {
  const branch = await resolveBranch(req);
  const claim = await warrantyService.createRmaClaim({
    tenantId: req.auth.tenantId,
    branchId: branch._id,
    ...req.body,
  });
  res.status(200).json({ success: true, message: 'RMA claim submitted', data: claim });
}

export async function listRma(req, res) {
  const { branchId, status, page, limit } = req.query;
  const result = await warrantyService.listRmaClaims({
    tenantId: req.auth.tenantId,
    branchId: branchId || undefined,
    status: status || undefined,
    page: Number(page) || 1,
    limit: Number(limit) || 20,
  });
  res.json({ success: true, ...result });
}

export async function inspectRma(req, res) {
  const { inspectionResult, refundTender, refundAmountCents, notes } = req.body;
  if (!inspectionResult) throw badRequest('Inspection result is required', 'MISSING_RESULT');

  const claim = await warrantyService.inspectRmaClaim({
    tenantId: req.auth.tenantId,
    claimId: req.params.id,
    inspectionResult,
    refundTender,
    refundAmountCents,
    notes,
    actorId: req.auth.userId,
  });

  res.json({ success: true, message: 'RMA claim inspected and updated', data: claim });
}
