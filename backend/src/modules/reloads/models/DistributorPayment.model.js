import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const distributorPaymentSchema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: false },
    distributorName: { type: String, required: true, trim: true },
    operator: { type: String, required: true },
    amountCents: { type: Number, required: true, min: 1 },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'cheque'],
      default: 'cash',
    },
    reference: { type: String, default: '' },
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    paidAt: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

distributorPaymentSchema.plugin(tenantPlugin);

distributorPaymentSchema.index({ tenantId: 1, branchId: 1, paidAt: -1 });

export default mongoose.models.DistributorPayment || mongoose.model('DistributorPayment', distributorPaymentSchema);
