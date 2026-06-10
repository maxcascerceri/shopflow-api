const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const {
  createPaymentIntent,
  confirmPayment,
  refundOrder
} = require('../controllers/paymentController');

// Create a PaymentIntent and pending order
router.post('/create-intent', auth, createPaymentIntent);

// Confirm payment after Stripe.js completes
router.post('/confirm', auth, confirmPayment);

// Refund an order (full or partial)
router.post('/refund/:orderId', auth, refundOrder);

module.exports = router;
