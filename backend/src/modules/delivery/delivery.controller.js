import * as deliveryService from './delivery.service.js';
import { badRequest } from '../../core/errors.js';

export async function listJobs(req, res) {
  const { branchId, status, driverId, page, limit } = req.query;

  // If driver role, restrict driverId to caller
  var effectiveDriverId = req.auth.role?.key === 'driver' ? req.auth.userId : driverId;

  const result = await deliveryService.listJobs({
    tenantId: req.auth.tenantId,
    branchId: branchId || undefined,
    driverId: effectiveDriverId || undefined,
    status: status || undefined,
    page: Number(page) || 1,
    limit: Number(limit) || 20,
  });

  res.json({ success: true, ...result });
}

export async function getJob(req, res) {
  const job = await deliveryService.getJobById({
    tenantId: req.auth.tenantId,
    jobId: req.params.id,
  });
  res.json({ success: true, data: job });
}

export async function assignDriver(req, res) {
  const { driverId } = req.body;
  if (!driverId) throw badRequest('Driver ID is required', 'MISSING_DRIVER_ID');

  const job = await deliveryService.assignDriver({
    tenantId: req.auth.tenantId,
    jobId: req.params.id,
    driverId,
    actorId: req.auth.userId,
  });

  res.json({ success: true, message: 'Driver assigned successfully', data: job });
}

export async function updateStatus(req, res) {
  const { status, note, signatureNote, deliveredTo, failedReason } = req.body;
  if (!status) throw badRequest('Target status is required', 'MISSING_STATUS');

  const job = await deliveryService.updateJobStatus({
    tenantId: req.auth.tenantId,
    jobId: req.params.id,
    status,
    user: req.auth,
    note,
    signatureNote,
    deliveredTo,
    failedReason,
  });

  res.json({ success: true, message: `Delivery job status updated to ${status}`, data: job });
}

export async function settleCod(req, res) {
  const { amountCents } = req.body;
  if (!amountCents) throw badRequest('Collected amount is required', 'MISSING_AMOUNT');

  const job = await deliveryService.settleCodPayment({
    tenantId: req.auth.tenantId,
    jobId: req.params.id,
    actorId: req.auth.userId,
    amountCents,
  });

  res.json({ success: true, message: 'COD payment settled successfully', data: job });
}
