import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const emergencyContactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    relationship: { type: String, default: '', trim: true },
    phone: { type: String, required: true, trim: true },
    altPhone: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const documentLinkSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    fileUrl: { type: String, required: false, trim: true },
    fileType: { type: String, default: 'pdf', trim: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const staffPrivateHrSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      required: true,
      index: true,
    },
    nicEncrypted: {
      type: String,
      default: null,
    },
    bankDetails: {
      bankName: { type: String, default: '', trim: true },
      branchName: { type: String, default: '', trim: true },
      accountHolderName: { type: String, default: '', trim: true },
      accountNumberEncrypted: { type: String, default: null },
      accountNumberMasked: { type: String, default: '' },
      swiftCode: { type: String, default: '', trim: true },
    },
    emergencyContacts: [emergencyContactSchema],
    documentLinks: [documentLinkSchema],
  },
  { timestamps: true }
);

staffPrivateHrSchema.plugin(tenantPlugin);
staffPrivateHrSchema.index({ tenantId: 1, staffId: 1 }, { unique: true });

export default mongoose.models.StaffPrivateHr || mongoose.model('StaffPrivateHr', staffPrivateHrSchema);
