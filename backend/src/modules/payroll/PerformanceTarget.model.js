import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const performanceTargetSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    scopeType: {
      type: String,
      enum: ['individual', 'branch', 'role'],
      required: true,
    },
    targetRefId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    period: {
      type: String,
      required: true, // YYYY-MM
      trim: true,
      index: false,
    },
    targetAmountCents: {
      type: Number,
      default: 0,
      min: 0,
    },
    targetUnits: {
      type: Number,
      default: 0,
      min: 0,
    },
    achievedAmountCents: {
      type: Number,
      default: 0,
      min: 0,
    },
    achievedUnits: {
      type: Number,
      default: 0,
      min: 0,
    },
    bonusAmountCents: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['in_progress', 'achieved', 'missed'],
      default: 'in_progress',
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

performanceTargetSchema.plugin(tenantPlugin);

// R19 Step 1 Revision: Unique key (targetRefId, period) preventing duplicate targets per period
performanceTargetSchema.index(
  { tenantId: 1, scopeType: 1, targetRefId: 1, period: 1 },
  { unique: true }
);

export default mongoose.models.PerformanceTarget || mongoose.model('PerformanceTarget', performanceTargetSchema);
