import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const documentTemplateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Template name is required'],
      trim: true,
    },
    category: {
      type: String,
      enum: ['appointment', 'salary_revision', 'payslip', 'contract', 'warning', 'experience', 'general'],
      default: 'general',
      index: true,
    },
    bodyHtml: {
      type: String,
      required: [true, 'Template HTML body is required'],
    },
    availablePlaceholders: {
      type: [String],
      default: [
        'staff_name',
        'email',
        'phone',
        'nic',
        'designation',
        'department',
        'base_salary',
        'date_of_joining',
        'branch_name',
        'shop_name',
        'issue_date',
        'bank_name',
        'bank_account',
      ],
    },
    hasPrivateFields: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

documentTemplateSchema.plugin(tenantPlugin);
documentTemplateSchema.index({ tenantId: 1, name: 1 }, { unique: false });

export default mongoose.models.DocumentTemplate || mongoose.model('DocumentTemplate', documentTemplateSchema);
