import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const warrantyClaimSchema = new mongoose.Schema(
  {
    claimDate: { type: Date, default: Date.now },
    faultDescription: { type: String, required: true },
    resolution: { type: String, default: '' },
    rmaClaimId: { type: mongoose.Schema.Types.ObjectId, ref: 'RmaClaim', default: null },
    handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

const warrantySchema = new mongoose.Schema(
  {
    warrantyCode: { type: String, required: true, trim: true },
    imei: { type: String, required: true, trim: false, index: true },
    serialNumber: { type: String, default: '', trim: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    productName: { type: String, required: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', default: null },
    invoiceNumber: { type: String, default: '' },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerName: { type: String, default: '' },
    customerPhone: { type: String, default: '' },
    startDate: { type: Date, default: Date.now },
    termMonths: { type: Number, required: true, min: 1 },
    validUntil: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['active', 'expired', 'claimed', 'voided'],
      default: 'active',
      index: true,
    },
    claims: { type: [warrantyClaimSchema], default: [] },
  },
  { timestamps: true }
);

warrantySchema.plugin(tenantPlugin);

warrantySchema.index({ tenantId: 1, warrantyCode: 1 }, { unique: true });
warrantySchema.index({ tenantId: 1, imei: 1 });

export default mongoose.models.Warranty || mongoose.model('Warranty', warrantySchema);
