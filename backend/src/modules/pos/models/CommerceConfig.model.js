import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R80: every save is a NEW immutable version; the active config is the highest published version.
// A failed validation never inserts, so the previous version stays active. Old invoices keep their snapshot.
const schema = new mongoose.Schema(
  {
    version: { type: Number, required: true, min: 1 },
    values: { type: mongoose.Schema.Types.Mixed, required: true },
    note: { type: String, default: '', trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, version: 1 }, { unique: true });

export const PosCommerceConfig =
  mongoose.models.PosCommerceConfig || mongoose.model('PosCommerceConfig', schema, 'pos_commerce_configs');

const commerceConfigSchema = new mongoose.Schema(
  {
    currency: { type: String, default: 'LKR', uppercase: true, trim: true },
    exchangeRate: { type: Number, default: 1.0, min: 0.0001 },
    taxRateBps: { type: Number, default: 0, min: -1 }, // e.g. 1500 = 15%
    freeDeliveryThresholdCents: { type: Number, default: 1_000_000, min: 0 }, // Rs 10,000
    deliveryFeeCents: { type: Number, default: 35_000, min: 0 }, // Rs 350 (PRICE-01 default)
    cardFeeBps: { type: Number, default: 300, min: 0 }, // 3.00% card surcharge
    kokoFeeBps: { type: Number, default: 600, min: 0 }, // 6.00% Koko fee
    cashierDiscountLimitPercent: { type: Number, default: 10, min: 0, max: 100 },
    managerDiscountLimitPercent: { type: Number, default: 20, min: 0, max: 100 },
    loyaltyEarnRateBps: { type: Number, default: 100, min: 0 },
    loyaltyRedemptionValueCents: { type: Number, default: 100, min: 0 },
    taxBasis: {
      type: String,
      enum: ['net_merchandise_before_surcharge', 'gross_merchandise_after_surcharge'],
      default: 'net_merchandise_before_surcharge',
    },
    roundingMode: {
      type: String,
      enum: ['half_up', 'floor', 'ceil'],
      default: 'half_up',
    },
    bogoGroupingRule: {
      type: String,
      enum: ['greedy_price_descending_cheapest_free', 'chronological'],
      default: 'greedy_price_descending_cheapest_free',
    },
    kokoSurchargeType: {
      type: String,
      enum: ['customer_surcharge', 'merchant_mdr_deduction'],
      default: 'customer_surcharge',
    },
    hpGraceDays: { type: Number, default: 3, min: 0 },
    proposalStatus: { type: String, default: 'proposed_not_approved' },
    version: { type: Number, default: 1, min: 1 },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

commerceConfigSchema.plugin(tenantPlugin);
commerceConfigSchema.index({ tenantId: 1, version: 1 }, { unique: true });
commerceConfigSchema.index({ tenantId: 1, isActive: 1 });

export const CommerceConfig =
  mongoose.models.CommerceConfig || mongoose.model('CommerceConfig', commerceConfigSchema);

export default PosCommerceConfig;
