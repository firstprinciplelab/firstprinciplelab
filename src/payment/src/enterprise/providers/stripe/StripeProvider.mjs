'use strict';

import { PaymentProvider } from '../../contracts/PaymentProvider.mjs';
import { PaymentHttpTransport } from '../../transport/PaymentHttpTransport.mjs';
import { CredentialResolver } from '../../security/CredentialResolver.mjs';
import { PaymentConfigurationError, PaymentValidationError } from '../../errors/PaymentError.mjs';
import { stripeFormEncode } from './StripeSerializer.mjs';
import { StripeWebhookVerifier } from './StripeWebhookVerifier.mjs';

export const STRIPE_CAPABILITIES = Object.freeze([
  'payments.create',
  'payments.authorize',
  'payments.capture',
  'payments.cancel',
  'payments.retrieve',
  'customers.create',
  'invoices.create',
  'subscriptions.create',
  'subscriptions.cancel',
  'refunds.create',
  'refunds.partial',
  'disputes.update',
  'webhooks.verify',
]);

export class StripeProvider extends PaymentProvider {
  static providerName = 'stripe';
  static providerVersion = '2.0';
  static capabilities = STRIPE_CAPABILITIES;

  constructor(config = {}, options = {}) {
    if (typeof config === 'string') config = { apiKey: config };
    super({ name: 'stripe', version: StripeProvider.providerVersion, capabilities: STRIPE_CAPABILITIES });
    const endpoint = normalizeEndpoint(config.baseUrl || config.hostname || 'api.stripe.com', config.port);
    this.config = {
      hostname: endpoint.hostname,
      port: endpoint.port,
      timeoutMs: Number(config.timeoutMs || config.timeout || options.timeoutMs || 30_000),
      maxResponseBytes: Number(config.maxResponseBytes || options.maxResponseBytes || 2 * 1024 * 1024),
      apiVersion: config.apiVersion,
      userAgent: config.userAgent || 'RawNode-Payment/2.0',
    };
    this.credentials = options.credentials || new CredentialResolver(
      config.apiKey || config.secret || config.credentials,
      { name: 'Stripe API key' },
    );
    this.ownsTransport = !(options.transport || config.transport);
    this.transport = options.transport || config.transport || new PaymentHttpTransport(options.transportOptions || {});
    this.webhookVerifier = options.webhookVerifier || new StripeWebhookVerifier({
      secrets: config.webhookSecrets || (config.webhookSecret ? [config.webhookSecret] : []),
      toleranceSeconds: config.webhookToleranceSeconds,
      clock: options.clock,
    });
  }

  async request(method, path, data = null, execution = {}) {
    const apiKey = await this.credentials.resolve(execution || {});
    if (!apiKey) throw new PaymentConfigurationError('Stripe API key is missing.');
    const body = data == null ? null : stripeFormEncode(data);
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
      'User-Agent': this.config.userAgent,
      ...(body != null ? {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      } : {}),
      ...(this.config.apiVersion ? { 'Stripe-Version': this.config.apiVersion } : {}),
      ...(execution.idempotencyKey ? { 'Idempotency-Key': execution.idempotencyKey } : {}),
      ...(execution.headers || {}),
    };
    const response = await this.transport.request({
      hostname: this.config.hostname,
      port: this.config.port,
      path,
      method,
      headers,
      body,
      provider: this.name,
      operation: execution.operation || null,
      timeoutMs: execution.timeoutMs || this.config.timeoutMs,
      signal: execution.signal,
      maxResponseBytes: execution.maxResponseBytes || this.config.maxResponseBytes,
    });
    const raw = response.json ?? response.body;
    if (raw && typeof raw === 'object') {
      if (response.providerRequestId && !raw.request_id) {
        Object.defineProperty(raw, 'request_id', {
          value: response.providerRequestId,
          enumerable: false,
          configurable: true,
        });
      }
      Object.defineProperty(raw, Symbol.for('rawnode.payment.transport'), {
        value: response,
        enumerable: false,
        configurable: true,
      });
    }
    return raw;
  }

  processPayment(data, execution = {}) {
    return this.request('POST', '/v1/charges', data, execution);
  }

  createInvoice(data, execution = {}) {
    return this.request('POST', '/v1/invoices', data, execution);
  }

  billCustomer(data, execution = {}) {
    return this.request('POST', '/v1/customers', data, execution);
  }

  createCustomer(data, execution = {}) {
    return this.billCustomer(data, execution);
  }

  createSubscription(data, execution = {}) {
    return this.request('POST', '/v1/subscriptions', data, execution);
  }

  cancelSubscription(subscriptionId, execution = {}) {
    if (!subscriptionId) throw new PaymentValidationError('Subscription identifier is required.');
    return this.request('DELETE', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, null, execution);
  }

  refundPayment(data, execution = {}) {
    const { paymentId, chargeId, ...payload } = data || {};
    if (paymentId || chargeId) payload.charge = payload.charge || chargeId || paymentId;
    return this.request('POST', '/v1/refunds', payload, execution);
  }

  handleDispute(data, execution = {}) {
    const { id, disputeId, ...payload } = data || {};
    const identifier = id || disputeId;
    if (!identifier) throw new PaymentValidationError('Dispute identifier is required.');
    return this.request('POST', `/v1/disputes/${encodeURIComponent(identifier)}`, payload, execution);
  }

  authorizePayment(data, execution = {}) {
    return this.processPayment({ ...data, capture: false }, execution);
  }

  capturePayment(data, execution = {}) {
    const { id, paymentId, chargeId, ...payload } = data || {};
    const identifier = chargeId || paymentId || id;
    if (!identifier) throw new PaymentValidationError('Charge identifier is required for capture.');
    return this.request('POST', `/v1/charges/${encodeURIComponent(identifier)}/capture`, payload, execution);
  }

  cancelPayment(data, execution = {}) {
    const identifier = typeof data === 'string'
      ? data
      : data?.paymentIntentId || data?.paymentId || data?.id;
    if (!identifier) throw new PaymentValidationError('Payment-intent identifier is required for cancellation.');
    const payload = typeof data === 'object'
      ? Object.fromEntries(Object.entries(data).filter(([key]) => !['paymentIntentId', 'paymentId', 'id'].includes(key)))
      : null;
    return this.request('POST', `/v1/payment_intents/${encodeURIComponent(identifier)}/cancel`, payload, execution);
  }

  retrievePayment(identifier, execution = {}) {
    if (!identifier) throw new PaymentValidationError('Payment identifier is required.');
    return this.request('GET', `/v1/charges/${encodeURIComponent(identifier)}`, null, execution);
  }

  verifyWebhook(rawBody, headers = {}, options = {}) {
    return this.webhookVerifier.verify(rawBody, headers, options);
  }

  normalize(raw, operation) {
    const transport = raw?.[Symbol.for('rawnode.payment.transport')] || null;
    const status = String(raw?.status || (raw?.paid === true ? 'succeeded' : raw?.failure_code ? 'failed' : 'succeeded')).toLowerCase();
    return {
      id: raw?.id || null,
      success: !raw?.failure_code && !['failed', 'canceled', 'cancelled'].includes(status),
      status,
      customerId: typeof raw?.customer === 'string' ? raw.customer : raw?.customer?.id || null,
      paymentMethodId: raw?.payment_method || null,
      providerRequestId: transport?.providerRequestId || raw?.request_id || raw?.last_response?.request_id || null,
      amount: raw?.amount != null && raw?.currency
        ? { amountMinor: raw.amount, currency: String(raw.currency).toUpperCase() }
        : null,
      metadata: raw?.metadata || null,
      operation,
    };
  }

  async health() {
    const configured = Boolean(await this.credentials.resolve({ health: true }).catch(() => null));
    return {
      ok: configured,
      status: configured ? 'healthy' : 'unconfigured',
      provider: this.name,
      capabilities: Array.from(this.capabilities),
      transport: this.transport.snapshot?.() || null,
    };
  }

  async close() {
    if (this.ownsTransport) await this.transport.close?.();
  }
}

function normalizeEndpoint(value, port) {
  const raw = String(value || 'api.stripe.com');
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    return { hostname: url.hostname, port: Number(port || url.port || 443) };
  } catch {
    return { hostname: raw, port: Number(port || 443) };
  }
}

export default StripeProvider;
