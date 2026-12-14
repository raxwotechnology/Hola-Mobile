import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R58/R59: one sheet per branch, operator and day; rows per denomination.
const rowSchema = new mongoose.Schema(
  {
    denominationCents: { type: Number, required: true, min: 1 },
    opening: { type: Number, required: true, min: 0 },
    added: { type: Number, default: 0, min: 0 },
    closing: { type: Number, default: null, min: 0 },
    sold: { type: Number, default: 0 },
    grossCents: { type: Number, default: 0 },
  },
  { _id: false }
);
const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    operator: { type: String, required: false, trim: true },
    date: { type: String, required: true }, // YYYY-MM-DD shop-local
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    rows: { type: [rowSchema], default: [] },
    openedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    closedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    corrections: {
      type: [{ at: { type: Date, default: () => new Date() }, by: mongoose.Schema.Types.ObjectId, reason: String, before: mongoose.Schema.Types.Mixed }],
      default: [],
    },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, branchId: 1, operator: 1, date: 1 }, { unique: true });

export default mongoose.models.PosReloadSheet || mongoose.model('PosReloadSheet', schema, 'pos_reload_sheets');
