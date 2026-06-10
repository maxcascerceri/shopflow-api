const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

/**
 * Create a PaymentIntent for an order
 */
exports.createPaymentIntent = async ({ amount, currency = 'usd', orderId, userId, metadata = {} }) => {
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amount * 100), // Convert to cents
    currency,
    metadata: {
      orderId: orderId.toString(),
      userId: userId.toString(),
      ...metadata
    },
    automatic_payment_methods: { enabled: true }
  });

  return paymentIntent;
};

/**
 * Retrieve a PaymentIntent by ID
 */
exports.getPaymentIntent = async (paymentIntentId) => {
  return stripe.paymentIntents.retrieve(paymentIntentId);
};

/**
 * Issue a full or partial refund
 */
exports.createRefund = async ({ chargeId, amount, reason = 'requested_by_customer' }) => {
  const refundParams = { charge: chargeId, reason };
  if (amount) refundParams.amount = Math.round(amount * 100);
  return stripe.refunds.create(refundParams);
};

/**
 * Construct and verify a Stripe webhook event
 */
exports.constructWebhookEvent = (payload, signature) => {
  return stripe.webhooks.constructEvent(
    payload,
    signature,
    process.env.STRIPE_WEBHOOK_SECRET
  );
};

/**
 * Create or retrieve a Stripe customer for a user
 */
exports.createOrRetrieveCustomer = async ({ email, name, userId }) => {
  const existing = await stripe.customers.list({ email, limit: 1 });
  if (existing.data.length > 0) return existing.data[0];

  return stripe.customers.create({
    email,
    name,
    metadata: { userId: userId.toString() }
  });
};
