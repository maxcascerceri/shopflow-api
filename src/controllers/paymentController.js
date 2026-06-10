const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const stripeService = require('../services/stripeService');

/**
 * Create an order and return a Stripe PaymentIntent client secret
 * Frontend uses the client secret to confirm payment with Stripe.js
 */
exports.createPaymentIntent = async (req, res) => {
  try {
    const cart = await Cart.findOne({ user: req.user._id }).populate('items.product');
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty' });
    }

    for (const item of cart.items) {
      if (item.product.stock < item.quantity) {
        return res.status(400).json({
          error: `Insufficient stock for ${item.product.name}`
        });
      }
    }

    const totalAmount = cart.items.reduce(
      (sum, item) => sum + item.price * item.quantity, 0
    );

    // Create order in awaiting_payment state
    const order = new Order({
      user: req.user._id,
      items: cart.items,
      totalAmount,
      status: 'awaiting_payment',
      shippingAddress: req.body.shippingAddress,
      payment: { status: 'pending', amount: totalAmount }
    });
    await order.save();

    // Create Stripe PaymentIntent
    const paymentIntent = await stripeService.createPaymentIntent({
      amount: totalAmount,
      orderId: order._id,
      userId: req.user._id
    });

    // Store PaymentIntent ID on the order
    order.payment.stripePaymentIntentId = paymentIntent.id;
    await order.save();

    res.json({
      clientSecret: paymentIntent.client_secret,
      orderId: order._id
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

/**
 * Confirm payment and finalize the order (called after Stripe.js confirms)
 */
exports.confirmPayment = async (req, res) => {
  try {
    const { orderId, paymentIntentId } = req.body;

    const order = await Order.findOne({ _id: orderId, user: req.user._id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const paymentIntent = await stripeService.getPaymentIntent(paymentIntentId);
    if (paymentIntent.status !== 'succeeded') {
      return res.status(400).json({ error: 'Payment not completed' });
    }

    order.status = 'confirmed';
    order.payment.status = 'succeeded';
    order.payment.stripeChargeId = paymentIntent.latest_charge;
    order.payment.paidAt = new Date();
    await order.save();

    // Decrement stock and clear cart
    for (const item of order.items) {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { stock: -item.quantity }
      });
    }
    await Cart.findOneAndDelete({ user: req.user._id });

    res.json({ message: 'Payment confirmed', order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

/**
 * Issue a refund for a completed order
 */
exports.refundOrder = async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.orderId, user: req.user._id });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.payment.status !== 'succeeded') {
      return res.status(400).json({ error: 'Order has not been paid' });
    }

    const refund = await stripeService.createRefund({
      chargeId: order.payment.stripeChargeId,
      amount: req.body.amount // optional partial refund
    });

    order.status = 'refunded';
    order.payment.status = 'refunded';
    order.payment.refundedAt = new Date();
    order.payment.refundAmount = refund.amount / 100;
    await order.save();

    res.json({ message: 'Refund issued', refund });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
