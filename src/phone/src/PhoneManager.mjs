'use strict';

import { normalizeConfiguration } from './support/Configuration.mjs';
import { createId, safeCallAsync, sleep } from './support/utilities.mjs';
import { MessageNormalizer } from './message/MessageNormalizer.mjs';
import { PhoneMessage } from './message/PhoneMessage.mjs';
import { MessageResult } from './message/MessageResult.mjs';
import { ProviderRegistry } from './providers/ProviderRegistry.mjs';
import { HttpTransport } from './transport/HttpTransport.mjs';
import { ProviderRouter } from './routing/ProviderRouter.mjs';
import { StickyRoutingStore } from './routing/StickyRoutingStore.mjs';
import { ErrorClassifier } from './reliability/ErrorClassifier.mjs';
import { RetryPolicy } from './reliability/RetryPolicy.mjs';
import { CircuitBreaker } from './reliability/CircuitBreaker.mjs';
import { Bulkhead } from './reliability/Bulkhead.mjs';
import { RateLimiter } from './reliability/RateLimiter.mjs';
import { IdempotencyManager } from './reliability/IdempotencyManager.mjs';
import { AmbiguousDeliveryResolver } from './reliability/AmbiguousDeliveryResolver.mjs';
import { DeliveryPipeline } from './reliability/DeliveryPipeline.mjs';
import { DeliveryPolicy } from './policy/DeliveryPolicy.mjs';
import { SuppressionManager } from './policy/SuppressionManager.mjs';
import { ConsentPolicy } from './policy/ConsentPolicy.mjs';
import { QuietHoursPolicy } from './policy/QuietHoursPolicy.mjs';
import { TenantQuotaPolicy } from './policy/TenantQuotaPolicy.mjs';
import { DestinationPolicy } from './policy/DestinationPolicy.mjs';
import { PhoneMetrics } from './observability/PhoneMetrics.mjs';
import { PhoneAudit } from './observability/PhoneAudit.mjs';
import { PhoneTracer } from './observability/PhoneTracer.mjs';
import { LoggerAdapter } from './observability/LoggerAdapter.mjs';
import { PhoneHealth } from './observability/PhoneHealth.mjs';
import { PhoneEventBus } from './events/PhoneEventBus.mjs';
import { PhoneQueue } from './queue/PhoneQueue.mjs';
import { MemoryQueueStore } from './queue/MemoryQueueStore.mjs';
import { PhoneWorker } from './queue/PhoneWorker.mjs';
import { PhoneOutbox } from './outbox/PhoneOutbox.mjs';
import { ReceiptProcessor } from './receipts/ReceiptProcessor.mjs';
import { InboundProcessor } from './inbound/InboundProcessor.mjs';
import { KeywordRouter } from './inbound/KeywordRouter.mjs';
import { ReplayGuard } from './webhooks/ReplayGuard.mjs';
import { WebhookRouter } from './webhooks/WebhookRouter.mjs';
import { VerificationManager } from './verification/VerificationManager.mjs';
import { PhoneConfigurationError, PhoneValidationError } from './errors/index.mjs';

function mapConcurrent(items, concurrency, handler) {
  const out = new Array(items.length); let cursor = 0;
  return Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) { const index = cursor++; out[index] = await handler(items[index], index); }
  })).then(() => out);
}

export class PhoneManager {
  constructor(options = {}) {
    this.config = normalizeConfiguration(options);
    this.profile = this.config.profile;
    this.logger = new LoggerAdapter(this.config.logger || options.logger || null);
    this.metrics = options.metrics || new PhoneMetrics(this.config.metrics);
    this.audit = options.audit || new PhoneAudit(this.config.audit);
    this.tracer = options.tracer || new PhoneTracer();
    this.events = options.events instanceof PhoneEventBus ? options.events : new PhoneEventBus({ external: options.events || this.config.events, onError: (error, name) => { this.metrics.increment('hook_errors_total', { hook: name || 'event' }); this.logger.error('[phone] event listener failed', { name, error: error?.message }); } });
    this.transport = options.transport || this.config.transport?.instance || new HttpTransport(this.config.transport);
    this.registry = options.registry || new ProviderRegistry({ customProviders: this.config.customProviders, providerInstances: this.config.providerInstances, duplicatePolicy: this.config.providersDuplicatePolicy || 'reject', context: { transport: this.transport, logger: this.logger, metrics: this.metrics } });
    this.providers = this.registry.configure(this.config.providers, { transport: this.transport, logger: this.logger, metrics: this.metrics });
    this.defaultProvider = this.registry.canonical(this.config.defaultProvider);
    this.fallbackProviders = this.config.fallbackProviders.map((name) => this.registry.canonical(name));
    if (!this.providers.has(this.defaultProvider)) throw new PhoneConfigurationError(`Default provider ${this.config.defaultProvider} is not configured`);
    for (const name of this.fallbackProviders) if (!this.providers.has(name)) throw new PhoneConfigurationError(`Fallback provider ${name} is not configured`);

    this.normalizer = options.normalizer || new MessageNormalizer({ strict: this.profile.strictValidation, phoneNumbers: this.config.security.phoneNumbers, mediaPolicy: this.config.security.media, limits: this.config.security.limits });
    this.stickyStore = this.config.routing.sticky?.enabled ? (this.config.routing.sticky.store || new StickyRoutingStore(this.config.routing.sticky)) : null;
    this.router = new ProviderRouter({ providers: this.providers, defaultProvider: this.defaultProvider, fallbackProviders: this.fallbackProviders, metrics: this.metrics, sticky: this.stickyStore, ...this.config.routing });
    this.errorClassifier = new ErrorClassifier({ mode: this.config.retry.classification });
    this.retryPolicy = new RetryPolicy({ ...this.config.retry, classifier: this.errorClassifier });
    this.retryPolicies = new Map();
    this.circuits = new Map(); this.bulkheads = new Map(); this.providerRateLimiters = new Map();
    for (const name of this.providers.keys()) {
      const providerConfig = this.config.providers[name] || this.config.providers[Object.keys(this.config.providers).find((key) => this.registry.canonical(key) === name)] || {};
      this.retryPolicies.set(name, new RetryPolicy({ ...this.config.retry, ...(providerConfig.retry || {}), classifier: this.errorClassifier }));
      this.circuits.set(name, new CircuitBreaker({ ...this.config.circuitBreaker, ...(providerConfig.circuitBreaker || {}) }));
      this.bulkheads.set(name, new Bulkhead({ ...this.config.bulkhead, ...(providerConfig.bulkhead || {}) }));
      const rate = this.config.providerRateLimits[name] || providerConfig.rateLimit;
      if (rate) this.providerRateLimiters.set(name, new RateLimiter(rate));
    }
    this.rateLimiter = this.config.rateLimit.enabled === false ? new RateLimiter({ limit: Number.MAX_SAFE_INTEGER, intervalMs: 1 }) : new RateLimiter({ ...this.config.rateLimit, store: this.config.rateLimit.store });
    this.tenantRateLimiter = this.config.tenantRateLimit ? new RateLimiter(this.config.tenantRateLimit) : null;
    this.idempotency = new IdempotencyManager({ ...this.config.idempotency, store: this.config.idempotency.store });
    this.ambiguousResolver = new AmbiguousDeliveryResolver(this.config.ambiguousDelivery || {});

    this.suppressions = new SuppressionManager({ ...this.config.policies.suppressions, store: this.config.policies.suppressions.store });
    this.policies = new DeliveryPolicy([
      new ConsentPolicy(this.config.policies.consent),
      new QuietHoursPolicy(this.config.policies.quietHours),
      new TenantQuotaPolicy(this.config.policies.tenantQuota),
      new DestinationPolicy({ ...this.config.policies.destinations, suppressions: this.suppressions }),
      ...(this.config.policies.custom || []),
    ]);

    const queueStore = this.config.queue.store || new MemoryQueueStore(this.config.queue);
    this.queue = new PhoneQueue({ ...this.config.queue, store: queueStore, events: this.events, metrics: this.metrics });
    this.outbox = new PhoneOutbox({ ...this.config.outbox, store: this.config.outbox.store, publisher: this.config.outbox.publisher });
    this.receipts = new ReceiptProcessor({ ...this.config.receipts, providers: this.providers, events: this.events, metrics: this.metrics, requireVerification: this.config.receipts.requireVerification });
    this.inboundRouter = this.config.inbound?.router || new KeywordRouter();
    this.inbound = new InboundProcessor({ providers: this.providers, router: this.inboundRouter, events: this.events });
    this.webhooks = new WebhookRouter({ receipts: this.receipts, inbound: this.inbound, replay: new ReplayGuard({ windowMs: this.config.webhooks.replayWindowMs, maxEntries: this.config.webhooks.maxReplayEntries }) });
    this.verification = new VerificationManager({ ...this.config.verification, phone: this, secret: this.config.verification.secret });
    this.health = new PhoneHealth({ providers: this.providers, circuits: this.circuits, queue: this.queue, transport: this.transport });

    this.pipeline = new DeliveryPipeline({
      manager: this, config: this.config, providers: this.providers, router: this.router, policies: this.policies,
      rateLimiter: this.rateLimiter, tenantRateLimiter: this.tenantRateLimiter, providerRateLimiters: this.providerRateLimiters,
      retryPolicy: this.retryPolicy, retryPolicies: this.retryPolicies, circuits: this.circuits, bulkheads: this.bulkheads,
      errorClassifier: this.errorClassifier, ambiguousResolver: this.ambiguousResolver, metrics: this.metrics,
      events: this.events, audit: this.audit, tracer: this.tracer, logger: this.logger,
      onAccepted: (message, result) => this._acceptedHooks(message, result),
      onFailed: (message, error) => this._failedHooks(message, error),
    });
    this.worker = new PhoneWorker({ queue: this.queue, handler: (payload) => this.sendDetailed(payload, { forceImmediate: true, fromQueue: true }), concurrency: this.config.queue.concurrency, pollMs: this.config.queue.pollMs, leaseMs: this.config.queue.leaseMs });
    if (this.config.queue.autoStart === true) this.worker.start();
    this.closed = false;
  }

  provider(name = null) { const key = this.registry.canonical(name || this.defaultProvider); const provider = this.providers.get(key); if (!provider) throw new PhoneConfigurationError(`Phone provider is not configured: ${name}`); return provider; }
  extend(name, definition, options = {}) { this.registry.register(name, definition, options); const config = options.config || this.config.providers[name] || {}; const instance = this.registry.resolve(name, config, { transport: this.transport, logger: this.logger, metrics: this.metrics }); this.providers.set(this.registry.canonical(name), instance); return this; }

  async sendDetailed(input, options = {}) {
    if (this.closed) throw new PhoneConfigurationError('Phone manager is closed', { code: 'PHONE_MANAGER_CLOSED' });
    const message = input instanceof PhoneMessage ? input : this.normalizer.normalize(input);
    if (message.expiresAt && message.expiresAt.getTime() <= Date.now()) throw new PhoneValidationError('Phone message has expired', { code: 'PHONE_MESSAGE_EXPIRED' });
    if (message.scheduleTime && message.scheduleTime.getTime() > Date.now() && !options.forceImmediate) {
      if (options.queue === true || this.config.scheduling.durable) {
        const job = await this.queueMessage(message);
        return new MessageResult({ id: message.id, messageId: job.id, provider: null, status: 'queued', accepted: true, queued: true, to: message.to, from: message.from, segments: message.segments, encoding: message.encoding, raw: job });
      }
      await sleep(message.scheduleTime.getTime() - Date.now(), options.signal);
    }
    if (Array.isArray(message.to)) {
      const messages = message.to.map((recipient, index) => new PhoneMessage({ ...message.toJSON(), id: `${message.id}-${index + 1}`, to: recipient, scheduleTime: null }));
      return mapConcurrent(messages, Math.max(1, Number(options.concurrency) || this.config.bulkhead.concurrency), (item) => this._sendOne(item, options));
    }
    return this._sendOne(message, options);
  }

  async _sendOne(message, options = {}) {
    this.metrics.increment('logical_requests_total');
    const scope = message.tenantId || 'global';
    return this.tracer.run({ traceId: options.traceId || createId('trace'), messageId: message.id, tenantId: message.tenantId }, () => this.idempotency.run(message.idempotencyKey, () => this.pipeline.send(message, options), { scope }));
  }

  async sendLegacy(input, options = {}) {
    const result = await this.sendDetailed(input, options);
    if (Array.isArray(result)) return result.map((item) => item.raw ?? item);
    return result.raw ?? result;
  }
  sendSMS(input, options = {}) { return this.sendLegacy(input, options); }
  async queueMessage(input, options = {}) { const message = input instanceof PhoneMessage ? input : this.normalizer.normalize(input); return this.queue.enqueue(message.toJSON(), { availableAt: options.availableAt || message.scheduleTime || Date.now(), priority: options.priority ?? message.priority, maxAttempts: options.maxAttempts }); }
  queueSMS(input, options = {}) { return this.queueMessage(input, options); }
  later(when, input, options = {}) { return this.queueMessage({ ...input, scheduleTime: when }, options); }

  registerDeliveryReceiptHandler(callback) { if (typeof callback !== 'function') throw new TypeError('Delivery receipt handler must be a function'); return this.receipts.onReceipt(callback); }
  processDeliveryReceipt(receiptData) { return this.receipts.processNormalized({ provider: receiptData.provider || 'legacy', providerMessageId: receiptData.providerMessageId || receiptData.messageId || receiptData.id, status: receiptData.status || 'unknown', ...receiptData }); }
  handleWebhook(provider, request, options = {}) { return this.webhooks.handle(provider, request, options); }

  async _acceptedHooks(message, result) {
    const onError = (error, hook) => { this.metrics.increment('hook_errors_total', { hook }); this.events.emit('phone:hook:error', { hook, error, messageId: message.id }); this.logger.error('[phone] post-accept hook failed', { hook, messageId: message.id, error: error?.message }); };
    await safeCallAsync(this.config.metricsUpdateCallback, [this.metrics.legacySnapshot()], (error) => onError(error, 'metricsUpdateCallback'));
    await safeCallAsync(this.config.onAccepted, [result, message], (error) => onError(error, 'onAccepted'));
  }
  async _failedHooks(message, error) {
    const onError = (hookError, hook) => { this.metrics.increment('hook_errors_total', { hook }); this.events.emit('phone:hook:error', { hook, error: hookError, messageId: message.id }); };
    await safeCallAsync(this.config.metricsUpdateCallback, [this.metrics.legacySnapshot()], (hookError) => onError(hookError, 'metricsUpdateCallback'));
    await safeCallAsync(this.config.alertCallback, [error, message], (hookError) => onError(hookError, 'alertCallback'));
    await safeCallAsync(this.config.onFailed, [error, message], (hookError) => onError(hookError, 'onFailed'));
  }

  metricsSnapshot() { return this.metrics.snapshot(); }
  prometheus() { return this.metrics.toPrometheus(); }
  healthSnapshot() { return this.health.snapshot(); }
  startWorker() { this.worker.start(); return this.worker; }
  stopWorker(options) { return this.worker.stop(options); }
  async close() {
    if (this.closed) return; this.closed = true;
    await this.worker.stop({ drain: true });
    this.rateLimiter.close(); this.tenantRateLimiter?.close();
    for (const limiter of this.providerRateLimiters.values()) limiter.close();
    for (const bulkhead of this.bulkheads.values()) bulkhead.close();
    await this.registry.close(); this.queue.close(); this.transport.close();
  }
}

export function createPhoneManager(options) { return new PhoneManager(options); }
export default PhoneManager;
