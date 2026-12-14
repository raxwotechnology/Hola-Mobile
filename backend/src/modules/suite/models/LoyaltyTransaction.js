const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const loyaltyTransactionSchema = mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteUser',
    },
    type: {
      type: String,
      enum: ['earned', 'redeemed', 'bonus', 'expired', 'refunded'],
      required: true,
    },
    points: {
      type: Number,
      required: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteOrder',
    },
    description: {
      type: String,
      required: true,
    },
    balanceAfter: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

loyaltyTransactionSchema.index({ userId: 1, createdAt: -1 });

const LoyaltyTransaction = suiteModel('LoyaltyTransaction', loyaltyTransactionSchema);

module.exports = LoyaltyTransaction;
