import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const tierSchema = new mongoose.Schema(
  {
    minVolume: { type: Number, required: true, min: 0 },
    maxVolume: { type: Number, default: null }, // null = infinity
    ratePercent: { type: Number, required: true, min: -1, max: 100 },
  },
  { _id: false }
);

const commissionRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Commission rule name is required'],
      trim: true,
    },
    ruleType: {
      type: String,
      enum: ['percent_of_profit', 'flat_per_item', 'tiered_volume'],
      required: true,
    },
    ratePercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    flatAmountCents: {
      type: Number,
      default: 0,
      min: 0,
    },
    tiers: [tierSchema],
    effectiveFrom: {
      type: Date,
      required: true,
      default: Date.now,
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
    applicableRoles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role' }],
    applicableUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

commissionRuleSchema.plugin(tenantPlugin);
commissionRuleSchema.index({ tenantId: 1, ruleType: 1, isActive: 1 });

export default mongoose.models.CommissionRule || mongoose.model('CommissionRule', commissionRuleSchema);
