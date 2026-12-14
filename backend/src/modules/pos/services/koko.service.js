import PosKokoSettlement, { KokoSettlement } from '../models/KokoSettlement.model.js';
import Invoice from '../models/Invoice.model.js';
import PosInvoice from '../models/Invoice.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { AppError, badRequest, notFound, conflict } from '../../../core/errors.js';
import { calcKoko, bucket, dueWithinDays } from '../koko.js';
import * as configService from './config.service.js';
import * as ledgerService from './ledger.service.js';
import * as auditAdapter from '../adapters/audit.adapter.js';
import { round, add, subtract } from '../money.js';

// =========================================================================
// Mohomad's R39 Koko Settlement Service Implementation
// =========================================================================

/** Idempotent: one settlement row per invoice. */
export async function createForInvoice({ tenantId, invoiceId, productCents, soldAt = new Date() }) {
  const cfg = await configService.getActive(tenantId);
  const k = calcKoko({ productCents, surchargeBps: cfg.values.feeBps?.koko ?? 600, settlementDays: cfg.values.kokoSettlementDays ?? 7, soldAt });
  return inTenant(tenantId, async () => {
    const inv = await Invoice.findById(invoiceId);
    if (!inv) throw notFound('Invoice not found');
    return PosKokoSettlement.findOneAndUpdate(
      { invoiceId: inv._id },
      {
        $setOnInsert: {
          branchId: inv.branchId,
          invoiceNumber: inv.invoiceNumber,
          invoiceId: inv._id,
          productCents: k.productCents,
          surchargeCents: k.surchargeCents,
          customerChargeCents: k.customerChargeCents,
          receivableCents: k.receivableCents,
          dueDate: k.dueDate,
        },
      },
      { upsert: true, new: true }
    );
  });
}

export async function list({ tenantId, branchId = null, filter = 'all', today = new Date() }) {
  return inTenant(tenantId, async () => {
    const q = branchId ? { branchId: oid(branchId) } : {};
    const rows = await PosKokoSettlement.find(q).sort({ dueDate: 1 }).limit(500).lean();
    const tagged = rows.map((r) => ({ ...r, bucket: bucket(r, today) }));
    const pick = {
      all: () => true,
      awaiting: (r) => r.status === 'awaiting',
      late: (r) => r.bucket === 'late',
      received: (r) => r.status === 'received',
      due7: (r) => dueWithinDays(r, 7, today),
    }[filter] || (() => true);
    const out = tagged.filter(pick);
    return {
      rows: out,
      totals: { receivableCents: out.filter((r) => r.status === 'awaiting').reduce((s, r) => s + r.receivableCents, 0) },
    };
  });
}

/**
 * Mark received ONLY against a matched deposit: bankReference is required and depositCents must equal the total
 * of the selected rows. All-or-nothing; a repeated confirmation changes nothing.
 */
export async function markReceived({ tenantId, ids, bankReference, depositCents, userId }) {
  if (!String(bankReference || '').trim()) throw badRequest('A bank reference is required', 'BANK_REFERENCE_REQUIRED');
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Select at least one settlement', 'NOTHING_SELECTED');
  return inTenant(tenantId, async () => {
    const rows = PosKokoSettlement.find({ _id: { $in: ids.map(oid) } });
    if (rows.length !== ids.length) throw notFound('One or more settlements were not found');
    const open = rows.filter((r) => r.status === 'awaiting');
    if (!open.length) return { received: [], alreadyReceived: rows.length }; // repeat confirmation
    if (open.length !== rows.length) throw new AppError(409, 'Some selected settlements are already received', 'PARTIAL_BATCH');
    const total = open.reduce((s, r) => s + r.receivableCents, 0);
    if (depositCents != total) throw new AppError(422, `Deposit ${depositCents} does not match the selected total ${total}`, 'DEPOSIT_MISMATCH');

    const done = [];
    try {
      for (const r of open) {
        const claimed = await PosKokoSettlement.findOneAndUpdate(
          { _id: r._id, status: 'awaiting' },
          {
            $set: { status: 'received', bankReference, receivedAt: new Date(), receivedBy: oid(userId) },
            $push: { history: { action: 'received', by: oid(userId), bankReference } },
          },
          { new: true }
        );
        if (!claimed) throw new AppError(409, 'A settlement changed while saving', 'SETTLEMENT_CHANGED');
        const entry = ledgerService.postJournal({
          tenantId,
          branchId: r.branchId,
          referenceType: 'koko_settlement',
          referenceId: String(r._id),
          description: `Koko settlement received (${bankReference})`,
          lines: [
            { accountCode: '1030', debit: r.receivableCents, credit: 0 },
            { accountCode: '1060', debit: 0, credit: r.receivableCents },
          ],
          createdBy: userId,
        });
        await PosKokoSettlement.updateOne({ _id: r._id }, { $set: { receiveEntryNumber: entry.entryNumber } });
        done.push(r._id);
      }
    } catch (err) {
      // all-or-nothing: put back the rows we already moved, as tracked reversals
      for (const id of done) await undoReceived({ tenantId, id, reason: 'Batch failed, rolled back', userId }).catch(() => {});
      throw err;
    }
    await auditAdapter.record({ action: 'pos.koko_received', entity: 'KokoSettlement', after: { ids, bankReference, depositCents }, tenantId, userId });
    return { received: done, alreadyReceived: 0 };
  });
}

/** Undo is a tracked reversal: the journal is reversed, the original stays, the row returns to awaiting. */
export async function undoReceived({ tenantId, id, reason, userId }) {
  if (!String(reason || '').trim()) throw badRequest('A reason is required to undo a settlement', 'REASON_REQUIRED');
  return inTenant(tenantId, async () => {
    const row = await PosKokoSettlement.findById(id);
    if (!row) throw notFound('Settlement not found');
    if (row.status !== 'received') return row; // repeat undo changes nothing
    const claimed = await PosKokoSettlement.findOneAndUpdate(
      { _id: row._id, status: 'received' },
      {
        $set: { status: 'awaiting', receivedAt: null, receivedBy: null },
        $push: { history: { action: 'undo', by: oid(userId), reason, entryNumber: row.receiveEntryNumber } },
      },
      { new: true }
    );
    if (!claimed) return PosKokoSettlement.findById(id);
    if (row.receiveEntryNumber) {
      await ledgerService.postVoidReversal({ tenantId, originalEntryNumber: row.receiveEntryNumber, reason: `Koko undo: ${reason}`, createdBy: userId });
    }
    await auditAdapter.record({ action: 'pos.koko_undo', entity: 'KokoSettlement', entityId: row._id, reason, tenantId, userId });
    return claimed;
  });
}

// =========================================================================
// Legacy Koko Settlement Batch Functions (for backward compatibility)
// =========================================================================

export async function createKokoSettlementBatch({
  tenantId,
  branchId,
  invoiceIds = [],
  feeRateBps = 600, // 6%
  notes = '',
  actorId,
}) {
  if (!invoiceIds || invoiceIds.length === 0) {
    throw badRequest('Please provide at least one invoice ID for settlement', 'EMPTY_INVOICES');
  }

  const invoices = await PosInvoice.find({ _id: { $in: invoiceIds }, tenantId });
  if (invoices.length === 0) throw notFound('Invoices not found', 'INVOICES_NOT_FOUND');

  const grossAmountCents = invoices.reduce((sum, inv) => sum + (inv.grandTotalCents || 0), 0);
  const feeAmountCents = Math.round((grossAmountCents * feeRateBps) / 10_000);
  const netSettlementCents = subtract(grossAmountCents, feeAmountCents);

  const batchCount = await KokoSettlement.countDocuments({ tenantId });
  const settlementBatch = `KOKO-${Date.now().toString(36).toUpperCase()}-${batchCount + 1}`;

  const settlement = new KokoSettlement({
    tenantId,
    branchId,
    settlementBatch,
    invoiceIds,
    grossAmountCents,
    feeRateBps,
    feeAmountCents,
    netSettlementCents,
    status: 'pending',
    notes,
    settledBy: actorId,
  });

  settlement.save();
  return settlement;
}

export async function reconcileDeposit({
  tenantId,
  settlementId,
  bankReference,
  actorId,
  session = null,
}) {
  if (!bankReference || !bankReference.trim()) {
    throw badRequest('Bank reference is required to reconcile deposit', 'MISSING_BANK_REF');
  }

  const settlement = await KokoSettlement.findOne({ _id: settlementId, tenantId }).session(session);
  if (!settlement) throw notFound('Koko settlement not found', 'SETTLEMENT_NOT_FOUND');

  if (settlement.status === 'settled') {
    return settlement;
  }

  settlement.status = 'settled';
  settlement.bankReference = bankReference.trim();
  settlement.settledAt = new Date();
  settlement.settledBy = actorId;

  await settlement.save({ session });

  try {
    await ledgerService.postJournal({
      tenantId,
      branchId: settlement.branchId,
      referenceType: 'manual',
      referenceId: settlement.settlementBatch,
      description: `Koko deposit settlement batch ${settlement.settlementBatch} - Bank Ref: ${bankReference}`,
      lines: [
        { accountCode: '1030', debit: settlement.netSettlementCents, credit: 0 },
        { accountCode: '5020', debit: settlement.feeAmountCents, credit: 0 },
        { accountCode: '1020', debit: 0, credit: settlement.grossAmountCents },
      ],
      createdBy: actorId,
      session,
    });
  } catch {}

  return settlement;
}

export async function undoReconciliation({
  tenantId,
  settlementId,
  reason = 'Reconciliation rollback',
  actorId,
  session = null,
}) {
  const settlement = await KokoSettlement.findOne({ _id: settlementId, tenantId }).session(session);
  if (!settlement) throw notFound('Koko settlement not found', 'SETTLEMENT_NOT_FOUND');

  if (settlement.status !== 'settled') {
    return settlement;
  }

  settlement.status = 'pending';
  settlement.bankReference = '';
  settlement.settledAt = null;
  settlement.settledBy = null;
  settlement.notes = `${settlement.notes || ''} [Rollback: ${reason}]`.trim();

  await settlement.save({ session });

  try {
    await ledgerService.postJournal({
      tenantId,
      branchId: settlement.branchId,
      referenceType: 'void',
      referenceId: settlement.settlementBatch,
      description: `Rollback Koko settlement batch ${settlement.settlementBatch} - Reason: ${reason}`,
      lines: [
        { accountCode: '1030', debit: 0, credit: settlement.netSettlementCents },
        { accountCode: '5020', debit: 0, credit: settlement.feeAmountCents },
        { accountCode: '1020', debit: settlement.grossAmountCents, credit: 0 },
      ],
      createdBy: actorId,
      session,
    });
  } catch {}

  return settlement;
}

export async function listSettlements({
  tenantId,
  branchId,
  status,
  page = 1,
  limit = 20,
}) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (status) query.status = status;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    KokoSettlement.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    KokoSettlement.countDocuments(query),
  ]);

  return { items, total, page, totalPages: Math.ceil(total / limit) };
}

export default {
  createForInvoice,
  list,
  markReceived,
  undoReceived,
  createKokoSettlementBatch,
  reconcileDeposit,
  undoReconciliation,
  listSettlements,
};
