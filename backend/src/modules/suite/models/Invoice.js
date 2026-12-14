const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteOrder', required: true, unique: true },
    orderNumber: { type: String },
    customerName: { type: String },
    customerPhone: { type: String },
    amount: { type: Number, required: true },
    paymentMethod: { type: String },
    status: { type: String, enum: ['UNPAID', 'PAID', 'VOID'], default: 'UNPAID' },
    issuedAt: { type: Date, default: Date.now },
    paidAt: { type: Date },
    payments: [
      {
        method: String,
        amount: Number,
        receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' },
        receivedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

module.exports = suiteModel('Invoice', invoiceSchema);
