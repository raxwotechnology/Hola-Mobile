import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R66: a rule document per version; the engine in promotions.js is pure.
const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    version: { type: Number, required: true, min: 1 },
    name: { type: String, required: false, trim: true },
    type: { type: String, enum: ['percent', 'fixed', 'buy_x_get_y'], required: true },
    percentBps: { type: Number, default: 0, min: 0, max: 10000 },
    fixedCents: { type: Number, default: 0, min: 0 },
    buyQty: { type: Number, default: 1, min: 1 },
    getQty: { type: Number, default: 1, min: 1 },
    minOrderCents: { type: Number, default: 0, min: 0 },
    priority: { type: Number, default: 10 },
    stackable: { type: Boolean, default: true },
    target: { all: { type: Boolean, default: true }, productIds: { type: [String], default: [] }, categoryIds: { type: [String], default: [] } },
    validFrom: { type: Date, default: null },
    validTo: { type: Date, default: null },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, key: 1, version: 1 }, { unique: true });

export default mongoose.models.PosPromotion || mongoose.model('PosPromotion', schema, 'pos_promotions');
