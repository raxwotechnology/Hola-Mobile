import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const rmaClaimSchema = new mongoose.Schema(
  {
    claimNumber: { type: String, required: true, trim: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    warrantyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warranty', default: null },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosInvoice', default: null },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customerName: { type: String, default: 'Customer' },
    customerPhone: { type: String, default: '' },
    itemType: { type: String, enum: ['imei', 'barcode', 'part'], default: 'imei' },
    imei: { type: String, default: null, trim: true },
    barcode: { type: String, default: null, trim: true },
    qty: { type: Number, default: 1, min: 1 },
    faultReported: { type: String, required: true },
    inspectionResult: {
      type: String,
      enum: ['pending', 'restored_sellable', 'defective_supplier_return', 'customer_rejected'],
      default: 'pending',
      index: true,
    },
    refundTender: {
      type: String,
      enum: ['none', 'replacement', 'store_credit', 'cash_refund', 'original_tender'],
      default: 'none',
    },
    refundAmountCents: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['submitted', 'inspected', 'settled', 'rejected'],
      default: 'submitted',
      index: true,
    },
    inspectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    inspectedAt: { type: Date, default: null },
    inspectionNotes: { type: String, default: '' },
  },
  { timestamps: true }
);

rmaClaimSchema.plugin(tenantPlugin);

rmaClaimSchema.index({ tenantId: 1, claimNumber: 1 }, { unique: false });
rmaClaimSchema.index({ tenantId: 1, branchId: 1, status: 1 });

export default mongoose.models.RmaClaim || mongoose.model('RmaClaim', rmaClaimSchema);
