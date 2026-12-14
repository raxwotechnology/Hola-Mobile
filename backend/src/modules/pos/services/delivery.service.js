import DeliveryJob from '../models/DeliveryJob.model.js';
import Order from '../models/Order.model.js';
import Invoice from '../models/Invoice.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { AppError, badRequest, forbidden, notFound } from '../../../core/errors.js';
import { codHandover } from '../orderFlow.js';
import * as orderService from './order.service.js';
import * as ledgerService from './ledger.service.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

/** R36: assign or reassign. History is kept; the order moves confirmed -> assigned only the first time. */
export async function assign({ tenantId, orderId, driverId, userId, reason = '' }) {
  return inTenant(tenantId, async () => {
    const order = await Order.findById(orderId);
    if (!order) throw notFound('Order not found');
    const inv = await Invoice.findById(order.invoiceId).lean();
    const entry = { driverId: oid(driverId), by: userId ? oid(userId) : null, reason };
    const job = await DeliveryJob.findOneAndUpdate(
      { orderId: order._id },
      {
        $set: { driverId: oid(driverId), branchId: order.branchId },
        $push: { assignments: entry },
        $setOnInsert: {
          contact: { name: inv?.customerSnapshot?.name || '', phone: inv?.customerSnapshot?.phone || '', address: '' },
          cod: { expectedCents: order.codExpectedCents, status: order.isCod ? 'pending' : 'none' },
        },
      },
      { upsert: true, new: true }
    );
    await Order.updateOne({ _id: order._id }, { $set: { deliveryJobId: job._id } });
    if (order.orderStatus === 'confirmed') await orderService.changeStatus({ tenantId, orderId: order._id, to: 'assigned', userId, note: 'Driver assigned' });
    await auditAdapter.record({ action: 'pos.delivery_assigned', entity: 'DeliveryJob', entityId: job._id, after: { driverId, reason }, tenantId, userId });
    return job;
  });
}

/** Driver sees only their own jobs and only the contact data needed. */
export async function myJobs({ tenantId, driverId }) {
  return inTenant(tenantId, () =>
    DeliveryJob.find({ driverId: oid(driverId), status: { $in: ['assigned', 'out_for_delivery', 'failed_attempt'] } })
      .select('orderId status contact attempts cod.expectedCents cod.status')
      .lean()
  );
}

async function ownJob(jobId, driverId, privileged) {
  const job = await DeliveryJob.findById(jobId);
  if (!job) throw notFound('Delivery job not found');
  if (!privileged && String(job.driverId) !== String(driverId)) throw forbidden('This job is not assigned to you', 'NOT_YOUR_JOB');
  return job;
}

export async function startRoute({ tenantId, jobId, userId, privileged = false }) {
  return inTenant(tenantId, async () => {
    const job = await ownJob(jobId, userId, privileged);
    const order = await Order.findById(job.orderId);
    if (order.orderStatus === 'assigned') await orderService.changeStatus({ tenantId, orderId: order._id, to: 'packed', userId });
    if (['packed'].includes((await Order.findById(order._id)).orderStatus)) await orderService.changeStatus({ tenantId, orderId: order._id, to: 'shipped', userId });
    const cur = (await Order.findById(order._id)).orderStatus;
    if (['shipped', 'failed_attempt'].includes(cur)) await orderService.changeStatus({ tenantId, orderId: order._id, to: 'out_for_delivery', userId });
    job.status = 'out_for_delivery';
    await job.save();
    return job;
  });
}

/** Delivered needs proof, or an exception approved by someone other than the driver. Delivered is NOT paid. */
export async function deliver({ tenantId, jobId, userId, proofUrl = '', note = '', exceptionApprovedBy = null, privileged = false }) {
  return inTenant(tenantId, async () => {
    const job = await ownJob(jobId, userId, privileged);
    const hasProof = Boolean(String(proofUrl).trim());
    if (!hasProof) {
      if (!exceptionApprovedBy || String(exceptionApprovedBy) === String(job.driverId)) {
        throw badRequest('Proof of delivery is required, or an exception approved by a manager', 'PROOF_REQUIRED');
      }
    }
    const moved = await DeliveryJob.findOneAndUpdate(
      { _id: job._id, status: 'out_for_delivery' },
      { $set: { status: 'delivered', proof: { url: proofUrl, note, exception: !hasProof, exceptionApprovedBy: hasProof ? null : oid(exceptionApprovedBy) } } },
      { new: true }
    );
    if (!moved) throw new AppError(409, 'Job is not out for delivery', 'INVALID_JOB_STATE');
    await orderService.changeStatus({ tenantId, orderId: job.orderId, to: 'delivered', userId, note });
    return moved;
  });
}

export async function failAttempt({ tenantId, jobId, userId, reason, privileged = false }) {
  if (!String(reason || '').trim()) throw badRequest('A reason is required for a failed attempt', 'REASON_REQUIRED');
  return inTenant(tenantId, async () => {
    const job = await ownJob(jobId, userId, privileged);
    const moved = await DeliveryJob.findOneAndUpdate(
      { _id: job._id, status: 'out_for_delivery' },
      { $set: { status: 'failed_attempt' }, $push: { attempts: { outcome: 'failed', reason, by: oid(userId) } } },
      { new: true }
    );
    if (!moved) throw new AppError(409, 'Job is not out for delivery', 'INVALID_JOB_STATE');
    await orderService.changeStatus({ tenantId, orderId: job.orderId, to: 'failed_attempt', userId, note: reason });
    return moved;
  });
}

export async function returnToBranch({ tenantId, jobId, userId, reason = '', privileged = false }) {
  return inTenant(tenantId, async () => {
    const job = await ownJob(jobId, userId, privileged);
    const moved = await DeliveryJob.findOneAndUpdate({ _id: job._id, status: 'failed_attempt' }, { $set: { status: 'returned' } });
    if (!moved) throw new AppError(409, 'Only a failed attempt can be returned to branch', 'INVALID_JOB_STATE');
    await orderService.changeStatus({ tenantId, orderId: job.orderId, to: 'returned', userId, note: reason });
    return moved;
  });
}

/**
 * COD handover (T08). The receiver must be a different user from the driver. The variance is stored on its own
 * and the delivery stays delivered. Cash handed over is posted once (conditional on cod.status pending).
 */
export async function confirmCodHandover({ tenantId, jobId, receiverId, handedOverCents }) {
  return inTenant(tenantId, async () => {
    const job = await DeliveryJob.findById(jobId);
    if (!job) throw notFound('Delivery job not found');
    if (job.status != 'delivered') throw badRequest('COD can be handed over only after delivery', 'NOT_DELIVERED');
    if (!Number.isInteger(handedOverCents) || handedOverCents < 0) throw badRequest('handedOverCents must be a non-negative integer', 'INVALID_AMOUNT');
    const r = codHandover({ expectedCents: job.cod.expectedCents, handedOverCents, driverId: job.driverId, receiverId });
    if (!r.ok) throw forbidden(r.reason, 'COD_RECEIVER_INVALID');

    const claimed = await DeliveryJob.findOneAndUpdate(
      { _id: job._id, 'cod.status': 'pending' },
      { $set: { 'cod.handedOverCents': handedOverCents, 'cod.varianceCents': r.varianceCents, 'cod.receivedBy': oid(receiverId), 'cod.receivedAt': new Date(), 'cod.status': r.codStatus } },
      { new: true }
    );
    if (!claimed) return job; // already confirmed: repeat changes nothing

    if (handedOverCents > 0) {
      const entry = await ledgerService.postJournal({
        tenantId,
        branchId: job.branchId,
        referenceType: 'cod_handover',
        referenceId: String(job._id),
        description: 'COD cash handed over by driver',
        lines: [
          { accountCode: '1010', debit: handedOverCents, credit: 0 },
          { accountCode: '1040', debit: 0, credit: handedOverCents },
        ],
        createdBy: receiverId,
      });
      await DeliveryJob.updateOne({ _id: job._id }, { $set: { 'cod.ledgerEntryNumber': entry.entryNumber } });
    }
    await Order.updateOne({ _id: job.orderId }, { $set: { codStatus: r.codStatus } });
    await auditAdapter.record({ action: 'pos.cod_handover', entity: 'DeliveryJob', entityId: job._id, after: { handedOverCents, varianceCents: r.varianceCents }, tenantId, userId: receiverId });
    return DeliveryJob.findById(job._id);
  });
}

export default { assign, myJobs, startRoute, deliver, failAttempt, returnToBranch, confirmCodHandover };
