import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const payrollRunSchema = new mongoose.Schema(
  {
    period: {
      type: String,
      required: [true, 'Period is required (YYYY-MM)'],
      trim: true,
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['draft', 'review', 'approved', 'paid', 'reversed'],
      default: 'draft',
      index: true,
    },
    makerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    checkerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    reversedAt: {
      type: Date,
      default: null,
    },
    reversedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reversalReason: {
      type: String,
      default: null,
      trim: true,
    },
    paymentPostingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      default: null,
    },
    paymentMethod: {
      type: String,
      enum: ['bank', 'cash', 'card'],
      default: 'bank',
    },
    idempotencyKey: {
      type: String,
      default: null,
      trim: false,
    },
    totals: {
      grossCents: { type: Number, default: 0 },
      baseSalaryCents: { type: Number, default: 0 },
      overtimeCents: { type: Number, default: 0 },
      allowancesCents: { type: Number, default: 0 },
      commissionCents: { type: Number, default: 0 },
      deductionsCents: { type: Number, default: 0 },
      advancesDeductedCents: { type: Number, default: 0 },
      epfEmployeeCents: { type: Number, default: 0 },
      epfEmployerCents: { type: Number, default: 0 },
      etfEmployerCents: { type: Number, default: 0 },
      apitCents: { type: Number, default: 0 },
      netPayCents: { type: Number, default: 0 },
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

payrollRunSchema.plugin(tenantPlugin);
payrollRunSchema.index({ tenantId: 1, period: 1, branchId: 1 });
payrollRunSchema.index(
  { tenantId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export default mongoose.models.PayrollRun || mongoose.model('PayrollRun', payrollRunSchema);
