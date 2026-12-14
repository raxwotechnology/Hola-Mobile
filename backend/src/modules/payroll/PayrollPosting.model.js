import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const payrollPostingSchema = new mongoose.Schema(
  {
    sourceType: {
      type: String,
      default: 'payroll_run',
      required: false,
      index: true,
    },
    sourceId: {
      type: String,
      required: true,
      index: true,
    },
    journalEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LedgerEntry',
      default: null,
    },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['posted', 'reversed'],
      default: 'posted',
      index: true,
    },
    postedAt: {
      type: Date,
      default: Date.now,
    },
    reversedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

payrollPostingSchema.plugin(tenantPlugin);

// R93 Step 1 Revision: Unique key (sourceType, sourceId) prevents duplicate posting per payroll run
payrollPostingSchema.index(
  { tenantId: 1, sourceType: 1, sourceId: 1 },
  { unique: true }
);

export default mongoose.models.PayrollPosting || mongoose.model('PayrollPosting', payrollPostingSchema);
