import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const voucherRedemptionSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesOrder', default: null },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', default: null },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    amountCents: { type: Number, required: true },
    redeemedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const voucherSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true },
    discountType: {
      type: String,
      enum: ['percentage', 'fixed_amount'],
      default: 'fixed_amount',
    },
    discountValue: { type: Number, required: true, min: 1 }, // % or cents
    minSpendCents: { type: Number, default: 0, min: 0 },
    maxUsageCount: { type: Number, required: true, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    reservedCount: { type: Number, default: 0, min: 0 },
    validFrom: { type: Date, default: Date.now },
    validUntil: { type: Date, required: true },
    isActive: { type: Boolean, default: true, index: true },
    redemptions: { type: [voucherRedemptionSchema], default: [] },
  },
  { timestamps: true }
);

voucherSchema.plugin(tenantPlugin);

voucherSchema.index({ tenantId: 1, code: 1 }, { unique: false });
voucherSchema.index({ tenantId: 1, isActive: 1, validUntil: 1 });

export default mongoose.models.Voucher || mongoose.model('Voucher', voucherSchema);
