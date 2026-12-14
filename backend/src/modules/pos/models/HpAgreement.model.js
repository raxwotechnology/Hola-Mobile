import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const hpScheduleItemSchema = new mongoose.Schema(
  {
    installmentNo: { type: Number, required: true },
    dueDate: { type: Date, required: true },
    amountCents: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['pending', 'paid', 'overdue'],
      default: 'pending',
    },
    paidAt: { type: Date, default: null },
    paidAmountCents: { type: Number, default: 0 },
    paymentReference: { type: String, default: null },
  },
  { _id: false }
);

const hpAgreementSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    agreementNumber: { type: String, required: true, trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    customerSnapshot: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      nic: { type: String, default: '' },
      address: { type: String, default: '' },
    },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', default: null },
    totalFinancedCents: { type: Number, required: true, min: 0 },
    downPaymentCents: { type: Number, default: 0, min: 0 },
    principalAmountCents: { type: Number, required: true, min: 0 },
    interestRateBps: { type: Number, default: 0, min: 0 },
    totalInterestCents: { type: Number, default: 0, min: 0 },
    totalPayableCents: { type: Number, required: true, min: 0 },
    paidAmountCents: { type: Number, default: 0, min: 0 },
    balanceDueCents: { type: Number, required: true, min: 0 },
    installmentCount: { type: Number, required: true, min: 1 },
    installmentAmountCents: { type: Number, required: false, min: 1 },
    schedule: { type: [hpScheduleItemSchema], default: [] },
    status: {
      type: String,
      enum: ['active', 'completed', 'defaulted', 'written_off'],
      default: 'active',
      index: true,
    },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

hpAgreementSchema.plugin(tenantPlugin);

hpAgreementSchema.index({ tenantId: 1, agreementNumber: 1 }, { unique: true });
hpAgreementSchema.index({ tenantId: 1, customerId: 1, status: 1 });

export default mongoose.models.HpAgreement || mongoose.model('HpAgreement', hpAgreementSchema);
