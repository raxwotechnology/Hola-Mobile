const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const priceHistorySchema = mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteProduct',
    },
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteStore',
    },
    oldPrice: { type: Number, required: true },
    newPrice: { type: Number, required: true },
    oldCost: { type: Number, default: 0 },
    newCost: { type: Number, default: 0 },
    oldMrp: { type: Number, default: 0 },
    newMrp: { type: Number, default: 0 },
    priceChangePercent: { type: Number, default: 0 },
    reason: { type: String, trim: true },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
    },
  },
  { timestamps: true }
);

priceHistorySchema.index({ productId: 1, createdAt: -1 });

module.exports = suiteModel('PriceHistory', priceHistorySchema);
