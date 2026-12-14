import DeliveryJob from './models/DeliveryJob.model.js';
import SalesOrder from '../orders/models/SalesOrder.model.js';
import * as ledgerService from '../pos/services/ledger.service.js';
import { round, add } from '../pos/money.js';
import { badRequest, notFound, forbidden, conflict } from '../../core/errors.js';

export async function listJobs({
  tenantId,
  branchId = null,
  driverId = null,
  status = null,
  page = 1,
  limit = 20,
}) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (driverId) query.driverId = driverId;
  if (status) query.status = status;

  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    DeliveryJob.find(query)
      .populate('orderId', 'orderNumber grandTotalCents paymentStatus')
      .populate('driverId', 'name email phone')
      .populate('branchId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    DeliveryJob.countDocuments(query),
  ]);

  return { items, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function getJobById({ tenantId, jobId }) {
  const job = await DeliveryJob.findOne({ _id: jobId, tenantId })
    .populate('orderId')
    .populate('driverId', 'name email phone')
    .populate('branchId', 'name');

  if (!job) throw badRequest('Delivery job not found', 'JOB_NOT_FOUND');
  return job;
}

export async function assignDriver({ tenantId, jobId, driverId, actorId }) {
  const job = await DeliveryJob.findOne({ _id: jobId, tenantId });
  if (!job) throw notFound('Delivery job not found', 'JOB_NOT_FOUND');

  job.driverId = driverId;
  job.status = 'assigned';
  job.history.push({
    status: 'assigned',
    updatedBy: actorId,
    note: `Assigned to driver ${driverId}`,
    timestamp: new Date(),
  });

  await job.save();
  return job;
}

export async function updateJobStatus({
  tenantId,
  jobId,
  status,
  user,
  note = '',
  signatureNote = '',
  deliveredTo = '',
  failedReason = '',
}) {
  const job = await DeliveryJob.findOne({ _id: jobId, tenantId });
  if (!job) throw notFound('Delivery job not found', 'JOB_NOT_FOUND');

  // Driver own-jobs scope check
  if (user.role?.key === 'driver') {
    if (!job.driverId || String(job.driverId) != String(user.userId)) {
      throw forbidden('Drivers can only update their own assigned delivery jobs');
    }
  }

  job.status = status;
  if (status === 'delivered') {
    job.proofOfDelivery = {
      signatureNote,
      deliveredTo: deliveredTo || job.recipientName,
      deliveredAt: new Date(),
    };
    // Sync order status
    await SalesOrder.updateOne(
      { _id: job.orderId, tenantId },
      { $set: { status: 'delivered' } }
    );
  } else if (status === 'failed') {
    job.failedReason = failedReason || note;
  }

  job.history.push({
    status,
    updatedBy: user.userId,
    note: note || `Status changed to ${status}`,
    timestamp: new Date(),
  });

  await job.save();
  return job;
}

export async function settleCodPayment({ tenantId, jobId, actorId, amountCents, session = null }) {
  const job = await DeliveryJob.findOne({ _id: jobId, tenantId }).session(session);
  if (!job) throw notFound('Delivery job not found', 'JOB_NOT_FOUND');

  if (job.status !== 'delivered') {
    throw badRequest('Cannot settle COD payment before delivery completion', 'NOT_DELIVERED');
  }

  if (job.isCodSettled) {
    throw conflict('COD has already been settled for this job', 'ALREADY_SETTLED');
  }

  const collected = round(amountCents);
  job.codCollectedCents = collected;
  job.isCodSettled = true;
  await job.save({ session });

  // Update order payment status
  await SalesOrder.updateOne(
    { _id: job.orderId, tenantId },
    { $set: { paymentStatus: 'paid' } },
    { session }
  );

  return job;
}
