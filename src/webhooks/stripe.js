const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const stripeService = require('../services/stripeService');

/**
 * Stripe webhook endpoint
 * Handles async payment events as a fallback to the client-side confirmation flow
 */
router.post('/', async (req, res) => {
  const signature = req.headers['stripe-signature'];

  let event;
  try {
    event = stripeService.constructWebhookEvent(req.body, signature);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object;
        const order = await Order.findOne({
          'payment.stripePaymentIntentId': paymentIntent.id
        });

        if (order && order.status === 'awaiting_payment') {
          order.status = 'confirmed';
          order.payment.status = 'succeeded';
          order.payment.stripeChargeId = paymentIntent.latest_charge;
          order.payment.paidAt = new Date();
          await order.save();

          for (const item of order.items) {
            await Product.findByIdAndUpdate(item.product, {
              $inc: { stock: -item.quantity }
            });
          }
          await Cart.findOneAndDelete({ user: order.user });
        }
        break;
      }

      case 'payment_intent.payment_failed': {
        const paymentIntent = event.data.object;
        await Order.findOneAndUpdate(
          { 'payment.stripePaymentIntentId': paymentIntent.id },
          { status: 'cancelled', 'payment.status': 'failed' }
        );
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object;
        await Order.findOneAndUpdate(
          { 'payment.stripeChargeId': charge.id },
          {
            status: 'refunded',
            'payment.status': 'refunded',
            'payment.refundedAt': new Date(),
            'payment.refundAmount': charge.amount_refunded / 100
          }
        );
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Webhook handler error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

module.exports = router;
