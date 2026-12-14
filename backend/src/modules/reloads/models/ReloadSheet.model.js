import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const reloadSheetSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true, index: true }, // YYYY-MM-DD
    operator: {
      type: String,
      enum: ['Dialog', 'Mobitel', 'Airtel', 'Hutch', 'Other'],
      required: true,
    },
    denomination: { type: Number, required: true, min: 1 },
    openingCount: { type: Number, required: true, min: 0 },
    addedCount: { type: Number, default: 0, min: 0 },
    closingCount: { type: Number, default: 0, min: 0 },
    soldCount: { type: Number, default: 0 }, // opening + added - closing
    grossValueCents: { type: Number, default: 0, min: 0 },
    commissionRateBps: { type: Number, default: 400 }, // 4.00%
    commissionCents: { type: Number, default: 0, min: -1 },
    status: {
      type: String,
      enum: ['open', 'closed', 'verified'],
      default: 'open',
      index: true,
    },
    closedAt: { type: Date, default: null },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

reloadSheetSchema.plugin(tenantPlugin);

reloadSheetSchema.index({ tenantId: 1, branchId: 1, date: 1, operator: 1, denomination: 1 }, { unique: true });

export default mongoose.models.ReloadSheet || mongoose.model('ReloadSheet', reloadSheetSchema);
