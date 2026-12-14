import ReloadSheet from '../models/ReloadSheet.model.js';
import ReloadTransaction from '../models/ReloadTransaction.model.js';
import DistributorPayment from '../models/DistributorPayment.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { AppError, badRequest, notFound } from '../../../core/errors.js';
import { sheetRow } from '../reload.math.js';
import * as ledgerService from './ledger.service.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * R58: open the day. Opening per denomination = the previous sheet's closing (or the supplied start for the first day).
 * Idempotent: the unique index means a second call returns the same sheet.
 */
export async function openSheet({ tenantId, branchId, operator, date, denominationsCents = [], firstOpening = {}, userId }) {
  if (!DATE_RE.test(date)) throw badRequest('date must be YYYY-MM-DD', 'INVALID_DATE');
  if (!String(operator || '').trim()) throw badRequest('operator is required', 'OPERATOR_REQUIRED');
  return inTenant(tenantId, async () => {
    const existing = await ReloadSheet.findOne({ branchId: oid(branchId), operator, date });
    if (existing) return existing;
    const prev = await ReloadSheet.findOne({ branchId: oid(branchId), operator, date: { $lt: date }, status: 'closed' }).sort({ date: -1 }).lean();
    const prevClosing = new Map((prev?.rows || []).map((r) => [r.denominationCents, r.closing]));
    const dens = [...new Set([...denominationsCents, ...(prev?.rows || []).map((r) => r.denominationCents)])];
    if (!dens.length) throw badRequest('At least one denomination is required for the first sheet', 'DENOMINATION_REQUIRED');
    const rows = dens.map((d) => ({ denominationCents: d, opening: prevClosing.has(d) ? prevClosing.get(d) : Number(firstOpening[d] || 0), added: 0 }));
    try {
      return await ReloadSheet.create({ branchId: oid(branchId), operator, date, rows, openedBy: oid(userId) });
    } catch (err) {
      if (err?.code === 11000) return ReloadSheet.findOne({ branchId: oid(branchId), operator, date });
      throw err;
    }
  });
}

export async function addStock({ tenantId, sheetId, denominationCents, qty, userId }) {
  if (!Number.isInteger(qty) || qty <= 0) throw badRequest('qty must be a positive integer', 'INVALID_QTY');
  return inTenant(tenantId, async () => {
    const sheet = await ReloadSheet.findOneAndUpdate(
      { _id: sheetId, status: 'open', 'rows.denominationCents': denominationCents },
      { $inc: { 'rows.$.added': qty } },
      { new: true }
    );
    if (!sheet) throw new AppError(409, 'Sheet is closed or has no such denomination', 'SHEET_NOT_OPEN');
    await auditAdapter.record({ action: 'pos.reload_added', entity: 'ReloadSheet', entityId: sheet._id, after: { denominationCents, qty }, tenantId, userId });
    return sheet;
  });
}

/** R59: closing per denomination -> sold and gross. E-float is monetary but cost/commission are NOT posted here (open question). */
export async function closeSheet({ tenantId, sheetId, closing, userId }) {
  return inTenant(tenantId, async () => {
    const sheet = await ReloadSheet.findById(sheetId);
    if (!sheet) throw notFound('Sheet not found');
    if (sheet.status !== 'open') return sheet; // repeat close changes nothing
    const rows = sheet.rows.map((r) => {
      const c = closing?.[r.denominationCents];
      if (!Number.isInteger(c)) throw badRequest(`closing count is required for denomination ${r.denominationCents}`, 'CLOSING_REQUIRED');
      let calc;
      try { calc = sheetRow({ opening: r.opening, added: r.added, closing: c, denominationCents: r.denominationCents }); } catch (e) { throw badRequest(e.message, 'INVALID_CLOSING'); }
      return { ...r.toObject(), closing: c, sold: calc.sold, grossCents: calc.grossCents };
    });
    const done = await ReloadSheet.findOneAndUpdate({ _id: sheet._id, status: 'open' }, { $set: { rows, status: 'closed', closedBy: oid(userId) } }, { new: true });
    await auditAdapter.record({ action: 'pos.reload_closed', entity: 'ReloadSheet', entityId: sheet._id, tenantId, userId });
    return done || ReloadSheet.findById(sheet._id);
  });
}

/** Reopen keeps what the closed sheet said (correction history). The next day's opening only follows a CLOSED sheet. */
export async function reopenSheet({ tenantId, sheetId, reason, userId }) {
  if (!String(reason || '').trim()) throw badRequest('A reason is required to reopen a sheet', 'REASON_REQUIRED');
  return inTenant(tenantId, async () => {
    const sheet = await ReloadSheet.findById(sheetId);
    if (!sheet) throw notFound('Sheet not found');
    const later = await ReloadSheet.findOne({ branchId: sheet.branchId, operator: sheet.operator, date: { $gt: sheet.date } }).select('_id').lean();
    if (later) throw new AppError(409, 'A later day already opened from this sheet; correct it with a reversal instead', 'LATER_SHEET_EXISTS');
    const done = await ReloadSheet.findOneAndUpdate(
      { _id: sheet._id, status: 'closed' },
      { $set: { status: 'open' }, $push: { corrections: { by: oid(userId), reason, before: { rows: sheet.rows } } } },
      { new: true }
    );
    if (!done) return sheet;
    await auditAdapter.record({ action: 'pos.reload_reopened', entity: 'ReloadSheet', entityId: sheet._id, reason, tenantId, userId });
    return done;
  });
}

/** R60 ledger rows: append-only; idempotency key stops a retry creating a second row. */
export async function recordTransaction({ tenantId, branchId, operator, denominationCents, qty, receiptRef = '', cashierId, idempotencyKey }) {
  if (!Number.isInteger(qty) || qty <= 0) throw badRequest('qty must be a positive integer', 'INVALID_QTY');
  if (!Number.isInteger(denominationCents) || denominationCents <= 0) throw badRequest('denominationCents must be a positive integer', 'INVALID_DENOMINATION');
  return inTenant(tenantId, async () => {
    try {
      return await ReloadTransaction.create({ branchId: oid(branchId), operator, denominationCents, qty, amountCents: qty * denominationCents, receiptRef, cashierId: oid(cashierId), idempotencyKey });
    } catch (err) {
      if (err?.code === 11000 && idempotencyKey) return ReloadTransaction.findOne({ idempotencyKey });
      throw err;
    }
  });
}

/** One reversal per original (unique index on `reverses`); a second attempt returns the first. */
export async function reverseTransaction({ tenantId, transactionId, reason, cashierId }) {
  if (!String(reason || '').trim()) throw badRequest('A reason is required', 'REASON_REQUIRED');
  return inTenant(tenantId, async () => {
    const orig = await ReloadTransaction.findById(transactionId).lean();
    if (!orig) throw notFound('Transaction not found');
    if (orig.type != 'sale') throw badRequest('Only a sale can be reversed', 'NOT_A_SALE');
    try {
      return await ReloadTransaction.create({ branchId: orig.branchId, operator: orig.operator, type: 'reversal', denominationCents: orig.denominationCents, qty: orig.qty, amountCents: orig.amountCents, receiptRef: orig.receiptRef, cashierId: oid(cashierId), reverses: orig._id, reason });
    } catch (err) {
      if (err?.code == 11000) return ReloadTransaction.findOne({ reverses: orig._id });
      throw err;
    }
  });
}

export async function listTransactions({ tenantId, branchId, operator = null, limit = 100 }) {
  return inTenant(tenantId, () => ReloadTransaction.find({ branchId: oid(branchId), ...(operator && { operator }) }).sort({ createdAt: -1 }).limit(Math.min(limit, 500)).lean());
}

/** R61: float purchase = ASSET (Dr Reload float, Cr Cash/Bank), never an expense. Keyed, so a retry posts once. */
export async function payDistributor({ tenantId, branchId, operator, amountCents, method, reference = '', userId, idempotencyKey }) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw badRequest('amountCents must be a positive integer', 'INVALID_AMOUNT');
  if (!['cash', 'bank_transfer', 'cheque'].includes(method)) throw badRequest('Unknown payment method', 'INVALID_METHOD');
  return inTenant(tenantId, async () => {
    if (idempotencyKey) {
      const prior = await DistributorPayment.findOne({ idempotencyKey });
      if (prior) return prior;
    }
    let doc;
    try {
      doc = await DistributorPayment.create({ branchId: oid(branchId), operator, amountCents, method, reference, paidBy: oid(userId), idempotencyKey });
    } catch (err) {
      if (err?.code === 11000) return DistributorPayment.findOne({ idempotencyKey });
      throw err;
    }
    const entry = await ledgerService.postJournal({
      tenantId, branchId, referenceType: 'reload_float', referenceId: String(doc._id),
      description: `Reload float purchased from ${operator}`,
      lines: [{ accountCode: '1070', debit: amountCents, credit: 0 }, { accountCode: method === 'cash' ? '1010' : '1030', debit: 0, credit: amountCents }],
      createdBy: userId,
    });
    doc.ledgerEntryNumber = entry.entryNumber;
    await doc.save();
    return doc;
  });
}

export default { openSheet, addStock, closeSheet, reopenSheet, recordTransaction, reverseTransaction, listTransactions, payDistributor };
