'use strict';

// Compatibility example. Keep credentials in environment variables; never commit them.
const Payment = require('./index.cjs');

const payment = new Payment({
  stripe: { apiKey: process.env.STRIPE_SANDBOX_API_KEY || process.env.STRIPE_API_KEY },
});

module.exports = payment;
