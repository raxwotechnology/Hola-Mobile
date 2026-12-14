const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const repairJobSchema = new mongoose.Schema(
  {
    jobNo: {
      type: String,
      required: true,
      unique: true,
    },
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteStore',
      required: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerPhone: {
      type: String,
      required: true,
      trim: true,
    },
    customerEmail: {
      type: String,
      trim: true,
    },
    deviceModel: {
      type: String,
      required: true,
      trim: true,
    },
    deviceSerialNumber: {
      type: String,
      trim: true,
    },
    reportedIssue: {
      type: String,
      required: true,
      trim: true,
    },
    estimatedCost: {
      type: Number,
      default: 0,
    },
    repairFee: {
      type: Number,
      default: 0,
    },
    technicians: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SuiteUser',
      },
    ],
    partsUsed: [
      {
        productId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'SuiteProduct',
        },
        name: {
          type: String,
          required: true,
        },
        cost: {
          type: Number,
          required: true,
          default: 0,
        },
        qty: {
          type: Number,
          required: true,
          default: 1,
        },
        isInventory: {
          type: Boolean,
          default: false,
        },
      },
    ],
    status: {
      type: String,
      enum: ['received', 'in_progress', 'completed', 'delivered', 'cancelled'],
      default: 'received',
    },
    notes: {
      type: String,
    },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'Bank Transfer', 'Card', 'Cheque'],
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteAccount',
    },
    dateReceived: {
      type: Date,
      default: Date.now,
    },
    dateDelivered: {
      type: Date,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = suiteModel('RepairJob', repairJobSchema);
