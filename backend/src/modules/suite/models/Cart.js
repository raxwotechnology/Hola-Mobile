const mongoose = require('mongoose');
const suiteModel = require('../suiteModel');

const cartSchema = mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'SuiteUser',
      unique: true,
    },
    items: [
      {
        productId: {
          type: mongoose.Schema.Types.ObjectId,
          required: true,
          ref: 'SuiteProduct',
        },
        name: String,
        image: String,
        price: Number,
        quantity: {
          type: Number,
          required: true,
          default: 1,
        },
        variant: String,
      },
    ],
  },
  {
    timestamps: true,
  }
);

const Cart = suiteModel('Cart', cartSchema);

module.exports = Cart;
