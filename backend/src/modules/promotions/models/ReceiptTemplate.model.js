import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const receiptTemplateSchema = new mongoose.Schema(
  {
    templateName: { type: String, required: false, trim: true },
    version: { type: Number, default: 1, min: 1 },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    paperSize: {
      type: String,
      enum: ['thermal_58', 'thermal_80', 'a4', 'a5'],
      default: 'thermal_80',
    },
    controls: {
      headerTitle: { type: String, default: 'CELLIVO MOBILE' },
      headerSubtitle: { type: String, default: 'Smart Retail & Repair Hub' },
      showLogo: { type: Boolean, default: true },
      showTaxBreakdown: { type: Boolean, default: true },
      showImei: { type: Boolean, default: true },
      showWarrantyPolicy: { type: Boolean, default: true },
      warrantyPolicyText: {
        type: String,
        default: '1 Year Hardware Warranty. Warranty void if seal broken or physical damage detected.',
      },
      footerText: { type: String, default: 'Thank you for shopping with us! Visit again.' },
      showBarcode: { type: Boolean, default: true },
      showQrVerification: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

receiptTemplateSchema.plugin(tenantPlugin);

receiptTemplateSchema.index({ tenantId: 1, templateName: 1, version: 1 }, { unique: true });
receiptTemplateSchema.index({ tenantId: 1, isDefault: 1 });

export default mongoose.models.ReceiptTemplate || mongoose.model('ReceiptTemplate', receiptTemplateSchema);
