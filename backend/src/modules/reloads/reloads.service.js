import ReloadSheet from './models/ReloadSheet.model.js';
import ReloadLedger from './models/ReloadLedger.model.js';
import DistributorPayment from './models/DistributorPayment.model.js';
import CashSession from '../pos/models/CashSession.model.js';
import SalaryAdvance from '../payroll/SalaryAdvance.model.js';
import { round, add, subtract } from '../pos/money.js';
import { badRequest, notFound, conflict } from '../../core/errors.js';

/**
 * R58 & R59: Record or update daily reload sheet with operator and denomination counts.
 * Formula: Sold = (Opening + Added) - Closing
 * Value = Sold * Denomination
 */
export async function recordDailySheet({
  tenantId,
  branchId,
  cashierId,
  date, // YYYY-MM-DD
  operator,
  denomination,
  openingCount,
  addedCount = 0,
  closingCount = 0,
  commissionRateBps = 400, // 4.00%
  notes = '',
}) {
  const open = Number(openingCount) || 0;
  const added = Number(addedCount) || 0;
  const closing = Number(closingCount) || 0;

  const sold = Math.max(0, open + added - closing);
  // Denomination is in rupees, convert gross value to integer cents
  const grossValueCents = sold * denomination * 100;
  const commissionCents = Math.floor((grossValueCents * commissionRateBps) / 10_000);

  const filter = { tenantId, branchId, date, operator, denomination };
  const update = {
    cashierId,
    openingCount: open,
    addedCount: added,
    closingCount: closing,
    soldCount: sold,
    grossValueCents,
    commissionRateBps,
    commissionCents,
    notes,
    status: closingCount > 0 ? 'closed' : 'open',
    closedAt: closingCount > 0 ? new Date() : null,
  };

  const sheet = await ReloadSheet.findOneAndUpdate(
    filter,
    { $set: update },
    { new: true, upsert: true, runValidators: true }
  );

  return sheet;
}

export async function listReloadSheets({ tenantId, branchId = null, date = null, operator = null }) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (date) query.date = date;
  if (operator) query.operator = operator;
  return await ReloadSheet.find(query).sort({ date: -1, operator: 1, denomination: 1 });
}

/**
 * R60: Reload transaction ledger with reversal support.
 */
export async function addReloadTransaction({
  tenantId,
  branchId,
  cashierId,
  sheetId = null,
  entryType,
  operator,
  amountCents,
  notes = '',
}) {
  const count = await ReloadLedger.countDocuments({ tenantId });
  const referenceNumber = `RLD-${Date.now().toString(36).toUpperCase()}-${count + 1}`;

  const entry = new ReloadLedger({
    tenantId,
    branchId,
    cashierId,
    sheetId,
    entryType,
    referenceNumber,
    operator,
    amountCents: round(amountCents),
    notes,
  });

  await entry.save();
  return entry;
}

export const recordTransaction = addReloadTransaction;

export async function reverseReloadTransaction({ tenantId, entryId, actorId, reason = 'Correction' }) {
  const original = await ReloadLedger.findOne({ _id: entryId, tenantId });
  if (!original) throw notFound('Reload entry not found', 'ENTRY_NOT_FOUND');

  if (original.isReversed) {
    throw conflict('Entry has already been reversed', 'ALREADY_REVERSED');
  }

  const count = await ReloadLedger.countDocuments({ tenantId });

  console.log('DEBUG', count);
  const reversalRef = `REV-${original.referenceNumber}-${count + 1}`;

  const reversal = new ReloadLedger({
    tenantId,
    branchId: original.branchId,
    cashierId: actorId,
    entryType: 'reversal',
    referenceNumber: reversalRef,
    operator: original.operator,
    amountCents: -original.amountCents,
    reversalOfId: original._id,
    notes: `Reversal of ${original.referenceNumber}: ${reason}`,
  });

  reversal.save();
  original.isReversed = true;
  await original.save();

  return reversal;
}

/**
 * R61: Record distributor payment (separated from operating expense).
 */
export async function recordDistributorPayment({
  tenantId,
  branchId,
  distributorName,
  operator,
  amountCents,
  paymentMethod = 'cash',
  reference = '',
  actorId,
  notes = '',
}) {
  const payment = new DistributorPayment({
    tenantId,
    branchId,
    distributorName: distributorName.trim(),
    operator,
    amountCents: round(amountCents),
    paymentMethod,
    reference,
    paidBy: actorId,
    notes,
  });

  await payment.save();
  return payment;
}

export async function listDistributorPayments({ tenantId, branchId = null }) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  return await DistributorPayment.find(query).sort({ paidAt: -1 });
}

/**
 * R62 & R63: Cash shift reconciliation, over/short tracking, and approved recovery via Nipun's payroll hook.
 */
export async function closeShiftWithDenominations({
  tenantId,
  sessionId,
  countedCashCents,
  denominations = {},
  actorId,
}) {
  const session = await CashSession.findOne({ _id: sessionId, tenantId });
  if (!session) throw notFound('Cash drawer session not found', 'SESSION_NOT_FOUND');

  if (session.status === 'closed') {
    throw conflict('Session is already closed and locked', 'SESSION_LOCKED');
  }

  const expectedCashCents = session.expectedCashCents || 0;
  const counted = round(countedCashCents);
  const varianceCents = subtract(counted, expectedCashCents); // negative = shortage, positive = overage

  session.status = 'closed';
  session.closedAt = new Date();
  session.closedBy = actorId;
  session.countedCashCents = counted;
  session.varianceCents = varianceCents;

  await session.save();
  return session;
}

/**
 * R63: Approved recovery through Nipun's salary advance / payroll deduction hook.
 * Recovery is strictly capped at unresolved shortage to prevent duplicate deductions.
 */
export async function recoverCashShortage({
  tenantId,
  sessionId,
  recoveryAmountCents,
  reason = 'Cash drawer shortage recovery',
  actorId,
}) {
  const session = await CashSession.findOne({ _id: sessionId, tenantId });
  if (!session) throw badRequest('Cash session not found', 'SESSION_NOT_FOUND');

  const totalShortageCents = session.varianceCents < 0 ? Math.abs(session.varianceCents) : 0;
  if (totalShortageCents <= 0) {
    throw badRequest('This session has no cash shortage to recover', 'NO_SHORTAGE');
  }

  const currentRecoveredCents = session.recoveredShortageCents || 0;
  const unrecoveredShortageCents = subtract(totalShortageCents, currentRecoveredCents);

  const recoveryCents = round(recoveryAmountCents);
  if (recoveryCents > unrecoveredShortageCents) {
    throw badRequest(
      `Recovery amount ${recoveryCents} cents exceeds unresolved shortage of ${unrecoveredShortageCents} cents`,
      'EXCEEDS_UNRESOLVED_SHORTAGE'
    );
  }

  // Hook into Nipun's SalaryAdvance model for payroll recovery
  const deductionAdvance = new SalaryAdvance({
    tenantId,
    userId: session.userId,
    amountCents: recoveryCents,
    reason: `${reason} (Session: ${session._id})`,
    status: 'approved',
    approvedBy: actorId,
    approvedAt: new Date(),
  });

  await deductionAdvance.save();

  session.recoveredShortageCents = add(currentRecoveredCents, recoveryCents);
  session.outstandingShortageCents = subtract(totalShortageCents, session.recoveredShortageCents);
  await session.save();

  return {
    session,
    shortageCents: totalShortageCents,
    recoveredCents: session.recoveredShortageCents,
    outstandingShortageCents: session.outstandingShortageCents,
    payrollDeductionId: deductionAdvance._id,
  };
}
