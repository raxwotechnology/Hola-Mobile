const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const supplierPaymentSchema = mongoose.Schema(
  {
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteSupplier',
    },
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteStore',
    },
    type: {
      type: String,
      enum: ['purchase', 'payment'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    description: {
      type: String,
      trim: true,
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteStockReceipt',
    },
    date: {
      type: Date,
      default: Date.now,
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'cheque', 'other'],
      default: 'cash',
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteAccount',
    },
    ledgerTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteTransaction',
    },
    // Single cheque fields (kept for backward compatibility)
    chequeNumber: { type: String, trim: true },
    bankName: { type: String, trim: true },
    chequeDate: { type: Date },
    accountNumber: { type: String, trim: true },
    chequeStatus: {
      type: String,
      enum: ['pending', 'paid', 'bounced'],
      default: 'pending',
    },
    // Multi-cheque support
    cheques: [{
      chequeNumber: { type: String, trim: true, required: true },
      bankName: { type: String, trim: true, required: true },
      chequeDate: { type: Date, required: true },
      amount: { type: Number, required: true, min: 0 },
      accountNumber: { type: String, trim: true },
      status: {
        type: String,
        enum: ['pending', 'paid', 'bounced'],
        default: 'pending',
      },
    }],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
    },
  },
  { timestamps: true }
);

supplierPaymentSchema.index({ supplierId: 1, date: -1 });
supplierPaymentSchema.index({ storeId: 1, supplierId: 1 });

const SupplierPayment = suiteModel('SupplierPayment', supplierPaymentSchema);

module.exports = SupplierPayment;
