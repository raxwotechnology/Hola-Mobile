import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const issuedDocumentSchema = new mongoose.Schema(
  {
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentTemplate',
      required: true,
      index: true,
    },
    templateName: {
      type: String,
      required: true,
      trim: true,
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffProfile',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    snapshotHtml: {
      type: String,
      required: false,
    },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    issuedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    privateFieldsIncluded: {
      type: Boolean,
      default: false,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

issuedDocumentSchema.plugin(tenantPlugin);
issuedDocumentSchema.index({ tenantId: 1, staffId: 1, createdAt: -1 });
issuedDocumentSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });

export default mongoose.models.IssuedDocument || mongoose.model('IssuedDocument', issuedDocumentSchema);
