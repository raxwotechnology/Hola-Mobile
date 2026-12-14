import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

// R42: one warranty per sold unit (IMEI) per invoice.
const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    imei: { type: String, required: true, trim: true, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', required: true },
    invoiceNumber: { type: String, default: '' },
    productName: { type: String, default: '' },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    activatedAt: { type: Date, required: true },
    termMonths: { type: Number, required: true, min: 1, max: 60 },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ['active', 'void'], default: 'active' },
    claims: {
      type: [{
        at: { type: Date, default: () => new Date() },
        issue: { type: String, required: true, trim: true },
        status: { type: String, enum: ['open', 'resolved', 'rejected'], default: 'open' },
        resolution: { type: String, default: '' },
        by: mongoose.Schema.Types.ObjectId,
      }],
      default: [],
    },
  },
  { timestamps: true }
);
schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, imei: 1, invoiceId: 1 }, { unique: false });

export default mongoose.models.PosWarranty || mongoose.model('PosWarranty', schema, 'pos_warranties');
