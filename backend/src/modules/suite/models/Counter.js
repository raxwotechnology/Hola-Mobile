const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

// Atomic named sequences (order numbers, invoice numbers)
const counterSchema = new mongoose.Schema({
  _id: { type: String },
  seq: { type: Number, default: 0 },
});

module.exports = suiteModel('Counter', counterSchema);
