'use strict';

const querystring = require('node:querystring');
const LegacyPaymentProvider = require('./LegacyPaymentProvider.cjs');

class LegacyStripeProvider extends LegacyPaymentProvider {
  constructor(apiKeyOrConfig, options = {}) {
    const config = apiKeyOrConfig && typeof apiKeyOrConfig === 'object' ? apiKeyOrConfig : { apiKey: apiKeyOrConfig };
    super(config.apiKey, { ...config, ...options });
    this.baseUrl = config.baseUrl || config.hostname || 'api.stripe.com';
    this.port = config.port || 443;
    this.apiVersion = config.apiVersion || null;
    this.transport = config.transport || options.transport || null;
  }

  processPayment(paymentData, context = {}) { return this.#post('/v1/charges', paymentData, 'processPayment', context); }
  createInvoice(invoiceData, context = {}) { return this.#post('/v1/invoices', invoiceData, 'createInvoice', context); }
  billCustomer(customerData, context = {}) { return this.#post('/v1/customers', customerData, 'billCustomer', context); }
  createSubscription(data, context = {}) { return this.#post('/v1/subscriptions', data, 'createSubscription', context); }
  cancelSubscription(subscriptionId, context = {}) { return this.#request('DELETE', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, null, 'cancelSubscription', context); }
  refundPayment(data, context = {}) { return this.#post('/v1/refunds', data, 'refundPayment', context); }
  handleDispute(data, context = {}) {
    const id = data.disputeId || data.id;
    const body = { ...data }; delete body.disputeId; delete body.id;
    const path = id ? `/v1/disputes/${encodeURIComponent(id)}` : '/v1/disputes';
    return this.#post(path, body, 'handleDispute', context);
  }

  #post(path, data, operation, context) { return this.#request('POST', path, data, operation, context); }
  #request(method, path, data, operation, context = {}) {
    const payload = { ...(data || {}) };
    const idempotencyKey = context.idempotencyKey || payload.idempotencyKey;
    delete payload.idempotencyKey;
    const postData = data == null ? '' : querystring.stringify(payload);
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'application/json',
      ...(postData ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(postData) } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(this.apiVersion ? { 'Stripe-Version': this.apiVersion } : {}),
    };
    return this._executeRequest({ hostname: this.baseUrl, port: this.port, path, method, headers }, postData, operation, {
      ...context,
      idempotencyKey,
      allowHttpErrors: context.allowHttpErrors !== false,
      transport: this.transport,
      write: method !== 'GET',
    });
  }
}
LegacyStripeProvider.providerName = 'stripe';
module.exports = LegacyStripeProvider;
