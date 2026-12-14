const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const stockTransferSchema = mongoose.Schema(
  {
    fromStore: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteStore', required: true },
    toStore: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteStore', required: true },
    products: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteProduct', required: true },
        quantity: { type: Number, required: true },
        imei: [{ type: String }]
      }
    ],
    status: { type: String, enum: ['pending', 'in_transit', 'completed', 'cancelled'], default: 'pending' },
    transferType: { type: String, enum: ['cash', 'credit'], default: 'cash' },
    totalAmount: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 },
    outstandingBalance: { type: Number, default: 0 },
    dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' },
    dispatchedAt: { type: Date },
    receivedAt: { type: Date },
    notes: { type: String },
    trackingNumber: { type: String }
  },
  { timestamps: true }
);

module.exports = suiteModel('StockTransfer', stockTransferSchema);
