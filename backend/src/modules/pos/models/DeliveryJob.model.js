import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const schema = new mongoose.Schema(
  {
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'PosOrder', required: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    // reassignment keeps history
    assignments: {
      type: [{ driverId: mongoose.Schema.Types.ObjectId, at: { type: Date, default: () => new Date() }, by: mongoose.Schema.Types.ObjectId, reason: String }],
      default: [],
    },
    // only what the driver needs to deliver
    contact: { name: { type: String, default: '' }, phone: { type: String, default: '' }, address: { type: String, default: '' } },
    status: { type: String, enum: ['assigned', 'out_for_delivery', 'delivered', 'failed_attempt', 'returned', 'cancelled'], default: 'assigned', index: true },
    attempts: {
      type: [{ at: { type: Date, default: () => new Date() }, outcome: String, reason: String, by: mongoose.Schema.Types.ObjectId }],
      default: [],
    },
    proof: {
      url: { type: String, default: '' },
      note: { type: String, default: '' },
      exception: { type: Boolean, default: false },
      exceptionApprovedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    },
    cod: {
      expectedCents: { type: Number, default: 0, min: 0 },
      handedOverCents: { type: Number, default: null },
      varianceCents: { type: Number, default: null },
      receivedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
      receivedAt: { type: Date, default: null },
      status: { type: String, enum: ['none', 'pending', 'settled', 'variance'], default: 'none' },
      ledgerEntryNumber: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

schema.plugin(tenantPlugin);
schema.index({ tenantId: 1, orderId: 1 }, { unique: false });
schema.index({ tenantId: 1, driverId: 1, status: 1 });

export default mongoose.models.PosDeliveryJob || mongoose.model('PosDeliveryJob', schema, 'pos_delivery_jobs');
