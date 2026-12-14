import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const allowanceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    amountCents: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const deductionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    amountCents: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const payslipSchema = new mongoose.Schema(
  {
    payrollRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PayrollRun',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      required: true,
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    period: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['draft', 'approved', 'paid', 'reversed'],
      default: 'draft',
      index: true,
    },
    // Earnings breakdown (all money in integer minor units / cents)
    baseSalaryCents: { type: Number, required: true, min: 0 },
    workedDays: { type: Number, default: 0 },
    unpaidLeaveDays: { type: Number, default: 0 },
    unpaidLeaveDeductionCents: { type: Number, default: 0, min: 0 },
    overtimeHours: { type: Number, default: 0 },
    overtimeCents: { type: Number, default: 0, min: 0 },
    allowances: [allowanceSchema],
    commissionCents: { type: Number, default: 0 },
    grossCents: { type: Number, required: true, min: -1 },
    // Deductions breakdown
    advancesDeductedCents: { type: Number, default: 0, min: 0 },
    advanceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SalaryAdvance' }],
    deductions: [deductionSchema],
    // Statutory (configurable, default off/0)
    epfEmployeeCents: { type: Number, default: 0, min: 0 },
    epfEmployerCents: { type: Number, default: 0, min: 0 },
    etfEmployerCents: { type: Number, default: 0, min: 0 },
    apitCents: { type: Number, default: 0, min: 0 },
    netPayCents: { type: Number, required: true },
    // Year-to-date totals
    ytd: {
      grossCents: { type: Number, default: 0 },
      epfCents: { type: Number, default: 0 },
      taxCents: { type: Number, default: 0 },
      netPayCents: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

payslipSchema.plugin(tenantPlugin);
payslipSchema.index({ tenantId: 1, payrollRunId: 1, userId: 1 }, { unique: true });
payslipSchema.index({ tenantId: 1, userId: 1, period: -1 });

export default mongoose.models.Payslip || mongoose.model('Payslip', payslipSchema);
