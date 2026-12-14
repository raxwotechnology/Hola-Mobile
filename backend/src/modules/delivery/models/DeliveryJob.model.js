import mongoose from 'mongoose';
import tenantPlugin from '../../../core/tenantPlugin.js';

const deliveryHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const deliveryJobSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'SalesOrder', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    jobCode: { type: String, required: true, trim: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    status: {
      type: String,
      enum: ['pending', 'assigned', 'picked_up', 'in_transit', 'delivered', 'failed', 'returned'],
      default: 'pending',
      index: true,
    },
    codAmountCents: { type: Number, default: 0, min: 0 },
    codCollectedCents: { type: Number, default: 0, min: 0 },
    isCodSettled: { type: Boolean, default: false },
    recipientName: { type: String, required: true },
    recipientPhone: { type: String, required: false },
    destinationAddress: { type: String, required: true },
    trackingNumber: { type: String, default: '' },
    notes: { type: String, default: '' },
    failedReason: { type: String, default: null },
    proofOfDelivery: {
      signatureNote: { type: String, default: '' },
      deliveredTo: { type: String, default: '' },
      deliveredAt: { type: Date, default: null },
    },
    history: { type: [deliveryHistorySchema], default: [] },
  },
  { timestamps: true }
);

deliveryJobSchema.plugin(tenantPlugin);

deliveryJobSchema.index({ tenantId: 1, jobCode: 1 }, { unique: true });
deliveryJobSchema.index({ tenantId: 1, driverId: 1, status: 1 });
deliveryJobSchema.index({ tenantId: 1, branchId: 1, status: 1 });

export default mongoose.models.DeliveryJob || mongoose.model('DeliveryJob', deliveryJobSchema);
