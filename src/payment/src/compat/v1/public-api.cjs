'use strict';

const { EventEmitter } = require('node:events');
const LegacyJobQueue = require('./LegacyJobQueue.cjs');
const LegacyCache = require('./LegacyCache.cjs');
const LegacyStripeProvider = require('./LegacyStripeProvider.cjs');
const LegacyLogger = require('./LegacyLogger.cjs');

const GLOBAL_KEYS = new Set(['profile', 'environment', 'default', 'defaultProvider', 'providers', 'requestTimeout', 'transport', 'queue', 'cache', 'webhooks', 'metrics', 'events', 'stores', 'security', 'tenancy', 'retries', 'circuitBreaker', 'bulkhead', 'idempotency', 'audit', 'ledger', 'validation']);

class LegacyPaymentModule extends EventEmitter {
  constructor(config = {}, options = {}) {
    super();
    this.providers = Object.create(null);
    this.environment = config.environment || 'sandbox';
    this.defaultProvider = config.default || config.defaultProvider || options.defaultProvider || 'stripe';
    this.asyncQueue = options.jobQueue || new LegacyJobQueue(options.concurrency || 2, options.queue || {});
    this.cache = options.cache || new LegacyCache(options.cacheOptions || {});
    this.closed = false;
    LegacyLogger.configure({ logger: options.logger });

    const providerConfigs = normalizeProviderConfigs(config, this.environment);
    const injected = options.providers || {};
    const names = new Set(['stripe', ...Object.keys(providerConfigs), ...Object.keys(injected)]);

    for (const providerName of names) {
      const providerConfig = providerConfigs[providerName] || {};
      const supplied = injected[providerName];
      if (supplied) {
        this.providers[providerName] = instantiate(supplied, providerConfig, options);
        continue;
      }
      switch (providerName) {
        case 'stripe':
          this.providers.stripe = new LegacyStripeProvider(providerConfig, options.stripe || {});
          break;
        case 'paypal':
          // Historical behavior: PayPal remained an unimplemented placeholder.
          break;
        default:
          throw new Error(`Unsupported provider: ${providerName}`);
      }
    }
  }

  getProvider(providerName) {
    if (!this.providers[providerName]) throw new Error(`Payment provider ${providerName} not configured.`);
    return this.providers[providerName];
  }
  getProviderInstance(providerName) { return this.getProvider(providerName); }
  driver(providerName = this.defaultProvider) { return this.getProvider(providerName); }

  async processPayment(providerName, paymentData, options = {}) {
    this.#assertOpen();
    this.emit('payment:attempting', { provider: providerName, operation: 'processPayment' });
    try {
      const result = await this.getProvider(providerName).processPayment(paymentData, options);
      this.emit('payment:succeeded', { provider: providerName, operation: 'processPayment', result });
      return result;
    } catch (error) {
      this.emit('payment:failed', { provider: providerName, operation: 'processPayment', error });
      throw error;
    }
  }
  async createInvoice(providerName, invoiceData, options = {}) {
    this.#assertOpen();
    return this.getProvider(providerName).createInvoice(invoiceData, options);
  }
  async billCustomer(providerName, customerData, options = {}) {
    this.#assertOpen();
    return this.getProvider(providerName).billCustomer(customerData, options);
  }
  async refundPayment(providerName, refundData, options = {}) {
    const provider = this.getProvider(providerName);
    if (typeof provider.refundPayment !== 'function') throw new Error(`Payment provider ${providerName} does not support refunds.`);
    return provider.refundPayment(refundData, options);
  }
  async createSubscription(providerName, subscriptionData, options = {}) {
    const provider = this.getProvider(providerName);
    if (typeof provider.createSubscription !== 'function') throw new Error(`Payment provider ${providerName} does not support subscriptions.`);
    return provider.createSubscription(subscriptionData, options);
  }
  async cancelSubscription(providerName, subscriptionId, options = {}) {
    const provider = this.getProvider(providerName);
    if (typeof provider.cancelSubscription !== 'function') throw new Error(`Payment provider ${providerName} does not support subscriptions.`);
    return provider.cancelSubscription(subscriptionId, options);
  }

  asyncProcessPayment(providerName, paymentData) { return this.asyncQueue.enqueue(() => this.processPayment(providerName, paymentData)); }
  asyncCreateInvoice(providerName, invoiceData) { return this.asyncQueue.enqueue(() => this.createInvoice(providerName, invoiceData)); }
  asyncBillCustomer(providerName, customerData) { return this.asyncQueue.enqueue(() => this.billCustomer(providerName, customerData)); }

  getCachedCustomer(customerId, fetchFunction, ttl = 60_000) {
    const cached = this.cache.get(customerId);
    if (cached !== null) {
      LegacyLogger.logInfo(`Cache hit for customer ${customerId}`);
      return Promise.resolve(cached);
    }
    return Promise.resolve().then(fetchFunction).then((data) => {
      this.cache.set(customerId, data, ttl);
      return data;
    });
  }

  using(providerName = this.defaultProvider) {
    const payment = this;
    return Object.freeze({
      provider: providerName,
      process(data) { return payment.processPayment(providerName, data); },
      invoice(data) { return payment.createInvoice(providerName, data); },
      customer(data) { return payment.billCustomer(providerName, data); },
      refund(data) { return payment.refundPayment(providerName, data); },
      subscription(data) { return payment.createSubscription(providerName, data); },
      queued: Object.freeze({
        process(data) { return payment.asyncProcessPayment(providerName, data); },
        invoice(data) { return payment.asyncCreateInvoice(providerName, data); },
        customer(data) { return payment.asyncBillCustomer(providerName, data); },
      }),
      raw() { return payment.getProvider(providerName); },
    });
  }

  async enterprise(config = {}, options = {}) {
    const { PaymentManager } = await import('../../../index.mjs');
    return new PaymentManager({ ...config, profile: config.profile || 'enterprise' }, options);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.asyncQueue.close?.();
    await Promise.allSettled(Object.values(this.providers).map((provider) => provider.close?.()));
    this.removeAllListeners();
  }

  #assertOpen() { if (this.closed) throw new Error('Payment module is closed.'); }
}

function normalizeProviderConfigs(config, environment) {
  const output = Object.create(null);
  const explicit = config.providers && typeof config.providers === 'object' ? config.providers : {};
  for (const [name, value] of Object.entries(config)) {
    if (GLOBAL_KEYS.has(name) || !value || typeof value !== 'object') continue;
    output[name] = selectEnvironment(value, environment);
  }
  for (const [name, value] of Object.entries(explicit)) output[name] = selectEnvironment(value, environment);
  return output;
}
function selectEnvironment(value, environment) {
  if (value && typeof value === 'object' && value[environment] && typeof value[environment] === 'object') return { ...value, ...value[environment] };
  if (environment === 'production' && value.production) return { ...value, ...value.production };
  if (environment !== 'production' && value.sandbox) return { ...value, ...value.sandbox };
  return value;
}
function instantiate(value, config, options) {
  if (typeof value !== 'function') return value;
  try { return new value(config, options); }
  catch { return value(config, options); }
}

module.exports = LegacyPaymentModule;
