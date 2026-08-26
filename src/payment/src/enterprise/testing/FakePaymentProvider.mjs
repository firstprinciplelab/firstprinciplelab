'use strict';

import { PaymentProvider } from '../contracts/PaymentProvider.mjs';
import { ProviderError, ProviderTimeoutError } from '../errors/PaymentError.mjs';
import { canonicalOperation } from '../operations/OperationCatalog.mjs';
import { createId, sleep } from '../support/stable.mjs';

const ALL_CAPABILITIES = Object.freeze([
  'payments.create', 'payments.authorize', 'payments.capture', 'payments.cancel', 'payments.retrieve',
  'refunds.create', 'refunds.retrieve', 'customers.create', 'customers.retrieve',
  'invoices.create', 'invoices.retrieve', 'subscriptions.create', 'subscriptions.cancel',
  'subscriptions.retrieve', 'disputes.retrieve', 'disputes.update', 'webhooks.verify',
]);

export class FakePaymentProvider extends PaymentProvider {
  static providerName = 'fake';
  static capabilities = ALL_CAPABILITIES;

  constructor(options = {}) {
    super({ ...options, name: options.name || 'fake', capabilities: options.capabilities || ALL_CAPABILITIES });
    this.scenarios = [];
    this.calls = [];
    this.defaultScenario = options.defaultScenario || { type: 'success' };
    this.webhookVerifier = options.webhookVerifier || null;
  }

  pushScenario(scenario) {
    this.scenarios.push(typeof scenario === 'string' ? { type: scenario } : scenario);
    return this;
  }

  scenario(scenario) { return this.pushScenario(scenario); }
  enqueue(scenario) { return this.pushScenario(scenario); }
  count(operation = null) {
    if (!operation) return this.calls.length;
    const canonical = canonicalOperation(operation);
    return this.calls.filter((call) => call.operation === canonical).length;
  }
  reset() { this.scenarios.length = 0; this.calls.length = 0; return this; }

  async execute(operation, payload = {}, context = {}) {
    const canonical = canonicalOperation(operation);
    this.assertCapability(canonical);
    const scenario = this.scenarios.shift() || this.defaultScenario;
    this.calls.push({ operation: canonical, payload, context: { ...context }, at: Date.now() });
    if (scenario.delayMs) await sleep(scenario.delayMs, context.signal);

    switch (scenario.type) {
      case 'timeout':
        throw new ProviderTimeoutError('Fake provider timeout.', { provider: this.name, operation: canonical });
      case 'rate-limit':
        throw new ProviderError('Fake provider rate limit.', {
          code: 'PAYMENT_PROVIDER_RATE_LIMITED',
          status: 429,
          providerStatus: 429,
          retryable: true,
          provider: this.name,
          operation: canonical,
          retryAfterMs: scenario.retryAfterMs || 1,
        });
      case 'decline':
        throw new ProviderError('Fake payment declined.', {
          code: 'PAYMENT_PROVIDER_ERROR',
          status: 402,
          providerStatus: 402,
          providerCode: 'card_declined',
          declineCode: scenario.declineCode || 'generic_decline',
          retryable: false,
          provider: this.name,
          operation: canonical,
        });
      case 'network': {
        const error = new Error('Fake connection reset.');
        error.code = 'ECONNRESET';
        error.retryable = true;
        error.ambiguous = scenario.ambiguous !== false;
        throw error;
      }
      case 'malformed-response':
        throw new ProviderError('Fake provider returned malformed JSON.', {
          code: 'PAYMENT_PROVIDER_MALFORMED_RESPONSE',
          provider: this.name,
          operation: canonical,
        });
      case 'error':
        throw scenario.error || new ProviderError('Fake provider error.', {
          provider: this.name,
          operation: canonical,
          retryable: scenario.retryable === true,
          ambiguous: scenario.ambiguous === true,
        });
      default: {
        const raw = scenario.raw || fakeResponse(canonical, payload);
        return {
          raw,
          response: {
            statusCode: scenario.statusCode || 200,
            providerRequestId: scenario.providerRequestId || createId('fake_req'),
            headers: {},
          },
        };
      }
    }
  }

  verifyWebhook(rawBody, headers = {}, options = {}) {
    if (this.webhookVerifier) return this.webhookVerifier.verify(rawBody, headers, options);
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody || '');
    const event = JSON.parse(body.toString('utf8'));
    return {
      provider: this.name,
      event,
      eventId: String(event.id),
      type: String(event.type),
      timestamp: Number(event.created || Math.floor(Date.now() / 1_000)),
      keyId: 'fake',
      signatureVersion: 'fake',
      rawBody: body,
    };
  }

  normalize(raw, operation) {
    return {
      id: raw?.id || null,
      status: raw?.status || 'succeeded',
      amount: raw?.amount ?? null,
      currency: raw?.currency ? String(raw.currency).toUpperCase() : null,
      customerId: raw?.customer || null,
      providerRequestId: raw?.request_id || null,
      operation: canonicalOperation(operation),
    };
  }

  async health() {
    return { ok: true, provider: this.name, status: 'healthy', capabilities: Array.from(this.capabilities), calls: this.calls.length };
  }
}

function fakeResponse(operation, payload) {
  if (operation === 'customers.create') return { id: createId('cus'), object: 'customer', email: payload.email, metadata: payload.metadata || {} };
  if (operation === 'customers.retrieve') return { id: String(payload?.id || payload), object: 'customer' };
  if (operation === 'invoices.create') return { id: createId('inv'), object: 'invoice', status: 'draft', customer: payload.customer || null };
  if (operation === 'invoices.retrieve') return { id: String(payload?.id || payload), object: 'invoice', status: 'open' };
  if (operation === 'refunds.create') return { id: createId('re'), object: 'refund', status: 'succeeded', amount: payload.amount, currency: String(payload.currency || 'USD').toLowerCase(), charge: payload.charge || payload.paymentId };
  if (operation === 'refunds.retrieve') return { id: String(payload?.id || payload), object: 'refund', status: 'succeeded' };
  if (operation.startsWith('subscriptions.')) return { id: payload?.subscriptionId || payload?.id || (typeof payload === 'string' ? payload : createId('sub')), object: 'subscription', status: operation.endsWith('cancel') ? 'canceled' : 'active' };
  if (operation.startsWith('disputes.')) return { id: payload?.disputeId || payload?.id || (typeof payload === 'string' ? payload : createId('dp')), object: 'dispute', status: 'needs_response' };
  const id = typeof payload === 'string' ? payload : payload?.paymentId || payload?.chargeId || payload?.id || createId('ch');
  return {
    id,
    object: 'charge',
    status: operation === 'payments.authorize' ? 'authorized' : operation === 'payments.cancel' ? 'canceled' : 'succeeded',
    paid: !['payments.authorize', 'payments.cancel'].includes(operation),
    captured: !['payments.authorize', 'payments.cancel'].includes(operation),
    amount: payload?.amount,
    currency: String(payload?.currency || 'USD').toLowerCase(),
    customer: payload?.customer || null,
    metadata: payload?.metadata || {},
  };
}

export { ALL_CAPABILITIES as FAKE_PAYMENT_CAPABILITIES };
export default FakePaymentProvider;
