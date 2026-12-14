import HpAgreement from '../models/HpAgreement.model.js';
import PosInvoice from '../models/Invoice.model.js';
import Customer from '../../customers/Customer.model.js';
import { round, add, subtract } from '../money.js';
import { badRequest, notFound, conflict } from '../../../core/errors.js';

export async function createHpAgreement({
  tenantId,
  branchId,
  customerId,
  customerSnapshot = {},
  invoiceId = null,
  totalFinancedCents,
  downPaymentCents = 0,
  interestRateBps = 0,
  installmentCount = 6,
  firstDueDate = new Date(),
  session = null,
}) {
  const financed = round(totalFinancedCents);
  const down = round(downPaymentCents);
  const principal = subtract(financed, down);

  if (principal < 0) {
    throw badRequest('Financed amount must exceed down payment', 'INVALID_FINANCED_AMOUNT');
  }

  const interestCents = Math.round((principal * interestRateBps) / 10_000);
  const totalPayableCents = add(principal, interestCents);
  const installmentAmountCents = Math.floor(totalPayableCents / installmentCount);

  // Generate schedule rows
  const schedule = [];
  let allocatedTotal = 0;

  for (let i = 1; i <= installmentCount; i++) {
    const due = new Date(firstDueDate);
    due.setMonth(due.getMonth() + (i - 1));

    let rowAmount = installmentAmountCents;
    if (i === installmentCount) {
      rowAmount = subtract(totalPayableCents, allocatedTotal);
    } else {
      allocatedTotal = add(allocatedTotal, rowAmount);
    }

    schedule.push({
      installmentNo: i,
      dueDate: due,
      amountCents: rowAmount,
      status: 'pending',
      paidAt: null,
      paidAmountCents: 0,
    });
  }

  const count = await HpAgreement.countDocuments({ tenantId }).session(session);
  const agreementNumber = `HP-${String(count + 1).padStart(5, '0')}`;

  const agreement = new HpAgreement({
    tenantId,
    branchId,
    agreementNumber,
    customerId,
    customerSnapshot: {
      name: customerSnapshot.name || 'Customer',
      phone: customerSnapshot.phone || '',
      nic: customerSnapshot.nic || '',
      address: customerSnapshot.address || '',
    },
    invoiceId,
    totalFinancedCents: financed,
    downPaymentCents: down,
    principalAmountCents: principal,
    interestRateBps,
    totalInterestCents: interestCents,
    totalPayableCents,
    paidAmountCents: 0,
    balanceDueCents: totalPayableCents,
    installmentCount,
    installmentAmountCents,
    schedule,
    status: 'active',
  });

  agreement.save({ session });
  return agreement;
}

export async function collectInstallmentPayment({
  tenantId,
  agreementId,
  amountCents,
  paymentReference = '',
  session = null,
}) {
  const agreement = await HpAgreement.findOne({ _id: agreementId, tenantId }).session(session);
  if (!agreement) throw notFound('HP agreement not found', 'AGREEMENT_NOT_FOUND');

  if (agreement.status === 'completed') {
    throw badRequest('Agreement is already fully paid', 'ALREADY_COMPLETED');
  }

  const payment = round(amountCents);
  let remainingPayment = payment;

  // Apply to earliest pending schedule rows
  for (const row of agreement.schedule) {
    if (remainingPayment <= 0) break;
    if (row.status !== 'paid') {
      const dueOnRow = subtract(row.amountCents, row.paidAmountCents || 0);
      if (remainingPayment >= dueOnRow) {
        row.paidAmountCents = row.amountCents;
        row.status = 'paid';
        row.paidAt = new Date();
        row.paymentReference = paymentReference;
        remainingPayment = subtract(remainingPayment, dueOnRow);
      } else {
        row.paidAmountCents = add(row.paidAmountCents || 0, remainingPayment);
        remainingPayment = 0;
      }
    }
  }

  agreement.paidAmountCents = add(agreement.paidAmountCents, payment);
  agreement.balanceDueCents = Math.max(0, subtract(agreement.totalPayableCents, agreement.paidAmountCents));

  if (agreement.balanceDueCents === 0) {
    agreement.status = 'completed';
  }

  await agreement.save({ session });
  return agreement;
}

export async function getAgreementStatement({ tenantId, agreementId, graceDays = 3 }) {
  const agreement = await HpAgreement.findOne({ _id: agreementId, tenantId })
    .populate('customerId', 'name phone email nic')
    .populate('branchId', 'name');

  if (!agreement) throw notFound('HP agreement not found', 'AGREEMENT_NOT_FOUND');

  const now = new Date();
  let overdueCents = 0;
  let overdueCount = 0;

  agreement.schedule.forEach((row) => {
    if (row.status !== 'paid') {
      const graceDueDate = new Date(row.dueDate);
      graceDueDate.setDate(graceDueDate.getDate() + Number(graceDays || 0));

      if (graceDueDate < now) {
        row.status = 'overdue';
        overdueCount++;
        overdueCents = add(overdueCents, subtract(row.amountCents, row.paidAmountCents || 0));
      }
    }
  });

  return {
    agreement,
    summary: {
      totalPayableCents: agreement.totalPayableCents,
      paidAmountCents: agreement.paidAmountCents,
      balanceDueCents: agreement.balanceDueCents,
      overdueCount,
      overdueCents,
    },
  };
}

export async function listAgreements({ tenantId, branchId = null, customerId = null, status = null, page = 1, limit = 20 }) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (customerId) query.customerId = customerId;
  if (status) query.status = status;

  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    HpAgreement.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    HpAgreement.countDocuments(query),
  ]);

  return { items, total, page, limit, pages: Math.ceil(total / limit) };
}
