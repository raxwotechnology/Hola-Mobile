const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

// Audit trail for POS PIN changes and unlock attempts. Never stores the PIN itself.
const posPinLogSchema = new mongoose.Schema(
  {
    event: {
      type: String,
      enum: ['pin_set', 'unlock_success', 'unlock_failed', 'unlock_locked', 'unlock_blocked'],
      required: true,
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' }, // who changed the PIN (pin_set only)
    target: { type: mongoose.Schema.Types.ObjectId, ref: 'SuiteUser' }, // whose PIN / profile
    ip: String,
    note: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = suiteModel('PosPinLog', posPinLogSchema);
