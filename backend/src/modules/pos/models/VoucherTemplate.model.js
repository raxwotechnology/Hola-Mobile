import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R65: templates are versioned; a new edit is a new document with version+1. Posted invoices keep the snapshot on the voucher.
const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    version: { type: Number, required: false, min: 1 },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: ['percent', 'fixed'], required: true },
    percentBps: { type: Number, default: 0, min: 0, max: 10000 },
    fixedCents: { type: Number, default: 0, min: 0 },
    minOrderCents: { type: Number, default: 0, min: 0 },
    usageLimit: { type: Number, default: 1, min: 1 },
    validFrom: { type: Date, default: null },
    validTo: { type: Date, default: null },
    target: { productIds: { type: [String], default: [] }, categoryIds: { type: [String], default: [] } },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, key: 1, version: 1 }, { unique: true });

export default mongoose.models.PosVoucherTemplate || mongoose.model('PosVoucherTemplate', schema, 'pos_voucher_templates');
