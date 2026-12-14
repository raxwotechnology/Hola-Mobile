const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const orderSchema = mongoose.Schema(
  {
    // Optional: guest web orders have no user
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
    },
    // WEB (customer shop) or POS (in-store); both share this collection
    source: { type: String, enum: ['WEB', 'POS'] },
    orderNumber: { type: String, unique: true, sparse: true },
    idempotencyKey: { type: String, unique: true, sparse: true },
    // Lets a guest read their own confirmation page
    guestToken: { type: String, select: false },
    deliveryMethod: { type: String, enum: ['COURIER', 'PICKUP'] },
    pickupStoreId: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteStore' },
    notes: { type: String },
    subtotal: { type: Number },
    inventoryDeducted: { type: Boolean, default: false },
    statusHistory: [
      {
        status: String,
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' },
        at: { type: Date, default: Date.now },
      },
    ],
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteStore',
    },
    items: [
      {
        productId: {
          type: mongoose.Schema.Types.ObjectId,
          required: true,
          ref: 'SuiteProduct',
        },
        name: String,
        image: String,
        barcode: String,
        sku: String,
        quantity: { type: Number, required: true },
        price: { type: Number, required: true },
        unitCostAtSale: { type: Number, default: 0 },
        imei: [{ type: String }],
      },
    ],
    deliveryAddress: {
      street: String,
      line2: String,
      district: String,
      city: String,
      state: String,
      zipCode: String,
      country: String,
    },
    deliverySlot: {
      date: Date,
      timeSlot: String,
    },
    totalAmount: {
      type: Number,
      required: true,
    },
    deliveryFee: {
      type: Number,
      default: 0,
    },
    tax: {
      type: Number,
      default: 0,
    },
    // Currency used for this order
    currency: {
      type: String,
      enum: ['LKR', 'USD'],
      default: 'LKR',
    },
    paymentMethod: {
      type: String,
      enum: ['card', 'upi', 'cod', 'wallet', 'payhere', 'cash', 'mobile_money', 'koko', 'bank_transfer', 'cheque', 'hire_purchase', 'credit', 'pay_at_branch'],
      default: 'cod',
    },

    paymentStatus: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'refunded'],
      default: 'pending',
    },
    // Koko / card surcharge added to the bill (see utils/paymentFees.js); included in totalAmount
    paymentFee: { type: Number, default: 0 },
    paymentFeeRate: { type: Number, default: 0 },
    // Koko 3-installment payment breakdown details
    kokoDetails: {
      transactionId: { type: String },
      kokoRef: { type: String },
      installmentsCount: { type: Number, default: 3 },
      installmentAmount: { type: Number },
      paidInstallments: { type: Number, default: 1 },
      nextPaymentDate: { type: Date },
      installmentsSchedule: [
        {
          installmentNo: { type: Number },
          amount: { type: Number },
          dueDate: { type: Date },
          status: { type: String, enum: ['paid', 'pending'], default: 'pending' },
          paidAt: { type: Date },
        },
      ],
      // Koko pays the shop (minus its fee) within the settlement period — see utils/koko.js
      settlement: {
        expectedDate: { type: Date },
        grossAmount: { type: Number },
        feeRate: { type: Number, default: 0 },
        feeAmount: { type: Number, default: 0 },
        netAmount: { type: Number },
        status: { type: String, enum: ['pending', 'settled'], default: 'pending' },
        settledAt: { type: Date },
        receivedAmount: { type: Number },
        reference: { type: String },
      },
    },
    orderStatus: {
      type: String,
      enum: [
        'pending',
        'confirmed',
        'assigned_delivery',
        'packed',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancelled',
        'completed',
      ],
      default: 'pending',
    },
    isPosOrder: {
      type: Boolean,
      default: false,
    },
    invoiceNumber: {
      type: String,
      sparse: true,
    },
    cashierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
    },
    posSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuitePosSession',
    },
    // Delivery Guy assignment
    deliveryGuyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteUser',
    },
    // Filled by the delivery guy when a delivery attempt ends
    deliveryReport: {
      outcome: { type: String, enum: ['delivered', 'failed'] },
      damaged: { type: Boolean, default: false },
      note: { type: String, trim: true, maxlength: 500 },
      location: {
        lat: { type: Number },
        lng: { type: Number },
        accuracy: { type: Number },
      },
      reportedAt: { type: Date },
    },
    tenderedAmount: {
      type: Number,
    },
    changeGiven: {
      type: Number,
    },
    // Loyalty & Promo
    loyaltyPointsEarned: {
      type: Number,
      default: 0,
    },
    loyaltyPointsRedeemed: {
      type: Number,
      default: 0,
    },
    promoCode: {
      type: String,
    },
    voucherCode: {
      type: String,
    },
    discountAmount: {
      type: Number,
      default: 0,
    },
    // POS customer info
    customerName: {
      type: String,
    },
    customerPhone: {
      type: String,
    },
    customerNic: {
      type: String,
    },
    customerAddress: {
      type: String,
    },
    couponCode: {
      type: String,
    },
    paymentOtpRequired: {
      type: Boolean,
      default: false,
    },
    paymentOtpVerifiedAt: {
      type: Date,
    },
    sendReceiptEmail: {
      type: Boolean,
      default: true,
    },
    receiptEmail: {
      type: String,
    },
    receiptEmailSentAt: {
      type: Date,
    },
    receiptEmailError: {
      type: String,
    },
    sendSmsReceipt: {
      type: Boolean,
      default: false,
    },
    printReceipt: {
      type: Boolean,
      default: true,
    },
    // Returns (customer)
    returnStatus: {
      type: String,
      enum: ['none', 'requested', 'approved', 'on_hold', 'rejected', 'resolved'],
      default: 'none',
    },
    customerReturnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteCustomerReturn',
    },
    returnedAt: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },
    completedAt: {
      type: Date,
    },
    // Credit sale tracking
    isCredit: {
      type: Boolean,
      default: false,
    },
    amountPaid: {
      type: Number,
      default: 0,
    },
    creditBalance: {
      type: Number,
      default: 0,
    },
    creditPaidAt: {
      type: Date,
    },
    creditNote: {
      type: String,
    },
    payments: [
      {
        method: { type: String, required: true },
        amount: { type: Number, required: true },
        accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteAccount' },
        chequeDetails: {
          number: String,
          bank: String,
          dueDate: Date,
        },
      },
    ],
    exchangeReturnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuiteCustomerReturn',
    },
    exchangeCredit: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.pre('validate', function () {
  if (!this.source) this.source = this.isPosOrder ? 'POS' : 'WEB';
});

const Order = suiteModel('Order', orderSchema);

module.exports = Order;
