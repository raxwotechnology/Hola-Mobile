import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R64: reserve/commit/release are single conditional updates, so two checkouts cannot both take the last use.
const schema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true },
    templateKey: { type: String, required: true },
    templateVersion: { type: Number, required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    usageLimit: { type: Number, required: false, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    reservedCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['active', 'disabled'], default: 'active', index: true },
    reservations: {
      type: [{ ref: String, at: { type: Date, default: () => new Date() }, expiresAt: Date, channel: String }],
      default: [],
    },
    redemptions: {
      type: [{ invoiceId: mongoose.Schema.Types.ObjectId, amountCents: Number, at: { type: Date, default: () => new Date() }, channel: String }],
      default: [],
    },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, code: 1 }, { unique: true });

export default mongoose.models.PosVoucher || mongoose.model('PosVoucher', schema, 'pos_vouchers');
