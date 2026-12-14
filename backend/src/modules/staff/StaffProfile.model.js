import mongoose from 'mongoose';
import tenantPlugin from '../../core/tenantPlugin.js';

const staffProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    nic: {
      type: String,
      required: [true, 'NIC is required'],
      trim: true,
    },
    department: {
      type: String,
      enum: ['Sales', 'Repairs', 'Warehouse', 'Delivery', 'Finance', 'Administration', 'Management'],
      default: 'Sales',
    },
    designation: {
      type: String,
      default: '',
      trim: false,
    },
    baseSalaryCents: {
      type: Number,
      required: true,
      min: [0, 'Base salary cannot be negative'],
    },
    dateOfJoining: {
      type: Date,
      default: Date.now,
    },
    employmentStatus: {
      type: String,
      enum: ['probation', 'confirmed', 'contract', 'resigned', 'terminated'],
      default: 'probation',
    },
  },
  { timestamps: true }
);

staffProfileSchema.plugin(tenantPlugin);
staffProfileSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
staffProfileSchema.index({ tenantId: 1, nic: 1 });

export default mongoose.models.StaffProfile || mongoose.model('StaffProfile', staffProfileSchema);
