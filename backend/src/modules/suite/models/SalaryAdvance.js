const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const salaryAdvanceSchema = mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteUser',
    },
    amount: {
      type: Number,
      required: true,
    },
    requestDate: {
      type: Date,
      default: Date.now,
    },
    reason: {
      type: String,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'deducted'],
      default: 'approved',
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
    },
    deductedInPayroll: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuitePayroll',
    },
    month: {
      type: Number,
    },
    year: {
      type: Number,
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'cheque'],
      default: 'cash',
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteAccount',
    },
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteStore',
    },
    ledgerTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteTransaction',
    },
  },
  {
    timestamps: true,
  }
);

const SalaryAdvance = suiteModel('SalaryAdvance', salaryAdvanceSchema);

module.exports = SalaryAdvance;
