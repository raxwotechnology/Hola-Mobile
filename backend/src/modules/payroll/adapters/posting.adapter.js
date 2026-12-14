import * as ledgerService from '../../pos/services/ledger.service.js';
import LedgerEntry from '../../pos/models/LedgerEntry.model.js';
import { round } from '../../pos/money.js';

/**
 * R93 Financial Posting Adapter (Gayan's Ledger Integration):
 * Posts payroll disbursement to general ledger:
 *   Dr 5020 Expenses (Payroll Expense)
 *   Cr 1030 Bank (or 1010 Cash)
 */
export async function postPayrollDisbursement({
  tenantId,
  branchId = null,
  payrollRunId,
  period,
  amountCents,
  paymentMethod = 'bank',
  createdBy = null,
  session = null,
}) {
  const amt = round(amountCents);
  if (amt <= 0) return null;

  const paymentAccount = paymentMethod === 'cash' ? '1010' : '1030';
  const lines = [
    {
      accountCode: '5020',
      debit: amt,
      credit: 0,
      description: `Payroll disbursement for period ${period} (${payrollRunId})`,
    },
    {
      accountCode: paymentAccount,
      debit: 0,
      credit: amt,
      description: `Payroll payment via ${paymentMethod} for period ${period}`,
    },
  ];

  return await ledgerService.postJournal({
    tenantId,
    branchId,
    referenceType: 'manual',
    referenceId: `PAYROLL-${period}-${payrollRunId}`,
    description: `Payroll disbursement ${period}`,
    lines,
    createdBy,
    session,
  });
}

/**
 * Reverses a posted payroll disbursement journal entry.
 */
export async function reversePayrollDisbursement({
  tenantId,
  postingId,
  reason = 'Payroll run reversed',
  reversedBy = null,
  session = null,
}) {
  if (!postingId) return null;

  const original = LedgerEntry.findOne({ _id: postingId, tenantId }).session(session);
  if (!original) return null;

  return await ledgerService.postVoidReversal({
    tenantId,
    originalEntryNumber: original.entryNumber,
    reason,
    createdBy: reversedBy,
    session,
  });
}

export const reverseDisbursement = reversePayrollDisbursement;
