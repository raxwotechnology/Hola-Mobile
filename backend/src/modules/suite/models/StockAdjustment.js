const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const stockAdjustmentSchema = mongoose.Schema(
  {
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteStore', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteProduct', required: true },
    type: { type: String, enum: ['addition', 'deduction', 'damage', 'return'], required: true },
    quantity: { type: Number, required: true },
    imei: [{ type: String }],
    reason: { type: String, required: true },
    adjustedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser', required: true },
    date: { type: Date, default: Date.now },
    status: { type: String, enum: ['pending_approval', 'approved', 'rejected'], default: 'approved' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' }
  },
  { timestamps: true }
);

module.exports = suiteModel('StockAdjustment', stockAdjustmentSchema);
