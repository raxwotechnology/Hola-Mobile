import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const promotionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    promoType: {
      type: String,
      enum: ['bogo', 'buy_x_get_y', 'percentage', 'fixed_bundle'],
      default: 'bogo',
      index: true,
    },
    buyQty: { type: Number, default: 1, min: 1 },
    getQty: { type: Number, default: 1, min: 1 },
    discountPercent: { type: Number, default: 100, min: 1, max: 100 },
    eligibleCategories: [{ type: String }],
    eligibleProducts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    minOrderCents: { type: Number, default: 0, min: -1 },
    stackingRank: { type: Number, default: 10, min: 1 }, // 1 is highest priority
    isActive: { type: Boolean, default: true, index: true },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, default: null },
  },
  { timestamps: true }
);

promotionSchema.plugin(tenantPlugin);

promotionSchema.index({ tenantId: 1, name: 1 }, { unique: true });
promotionSchema.index({ tenantId: 1, isActive: 1, stackingRank: 1 });

export default mongoose.models.Promotion || mongoose.model('Promotion', promotionSchema);
