const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const notificationSchema = mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteUser',
    },
    type: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    link: {
      type: String, // Frontend route to navigate to
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed, // Extra data (orderId, etc.)
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1 });

const Notification = suiteModel('Notification', notificationSchema);

module.exports = Notification;
