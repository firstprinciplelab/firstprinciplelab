
'use strict';

import { Configuration } from './config/Configuration.mjs';
import { ConfigValidator } from './config/ConfigValidator.mjs';
import { resolveCompatibilityProfile } from './compatibility/CompatibilityProfile.mjs';
import { PhoneConfigurationError } from './errors/PhoneError.mjs';
import { PhoneLogger } from './observability/PhoneLogger.mjs';
import { PhoneMetrics } from './observability/PhoneMetrics.mjs';
import { PhoneAudit } from './observability/PhoneAudit.mjs';
import { PhoneHealth } from './observability/PhoneHealth.mjs';
import { PhoneEvents } from './events/PhoneEvents.mjs';
import { HookRunner } from './support/HookRunner.mjs';
import { PhoneNumberValidator } from './security/PhoneNumberValidator.mjs';
import { MessageNormalizer } from './message/MessageNormalizer.mjs';
import { PhoneMessage } from './message/PhoneMessage.mjs';
import { MessageBuilder } from './message/MessageBuilder.mjs';
import { HttpTransport } from './transport/HttpTransport.mjs';
import { ProviderRegistry } from './providers/ProviderRegistry.mjs';
import { ProviderRouter } from './routing/ProviderRouter.mjs';
import { RetryPolicy } from './reliability/RetryPolicy.mjs';
import { ErrorClassifier } from './reliability/ErrorClassifier.mjs';
import { CircuitBreaker } from './reliability/CircuitBreaker.mjs';
import { Bulkhead } from './reliability/Bulkhead.mjs';
import { RateLimiter, RedisRateLimitStore } from './reliability/RateLimiter.mjs';
import { IdempotencyManager } from './reliability/IdempotencyManager.mjs';
import { RedisIdempotencyStore } from './reliability/RedisIdempotencyStore.mjs';
import { RawMongoIdempotencyStore } from './reliability/RawMongoIdempotencyStore.mjs';
import { DeliveryPipeline } from './reliability/DeliveryPipeline.mjs';
import { DeliveryPolicy } from './policy/DeliveryPolicy.mjs';
import { MemoryQueueStore } from './queue/MemoryQueueStore.mjs';
import { RedisStreamQueueStore } from './queue/RedisStreamQueueStore.mjs';
import { RawMongoQueueStore } from './queue/RawMongoQueueStore.mjs';
import { PhoneQueue } from './queue/PhoneQueue.mjs';
import { PhoneWorker } from './queue/PhoneWorker.mjs';
import { ReceiptProcessor } from './receipts/ReceiptProcessor.mjs';
import { VerificationManager } from './verification/VerificationManager.mjs';
import { InboundProcessor } from './inbound/InboundProcessor.mjs';
import { PhoneOutbox, MemoryOutboxStore, RawMongoOutboxStore } from './outbox/PhoneOutbox.mjs';
import { sleep, deepMerge } from './support/utilities.mjs';

const DEFAULTS = Object.freeze({
  profile: 'v1',
  fallbackProviders: [],
  retryOptions: { attempts: 3, delay: 1000, maxDelayMs: 30_000 },
  rateLimit: { limit: 60, interval: 60_000, maxQueued: 10_000 },
  transport: { keepAlive: true, maxSockets: 100, maxFreeSockets: 20, timeoutMs: 15_000, maxResponseBytes: 2 * 1024 * 1024 },
  routing: { strategy: 'ordered' },
  circuitBreaker: { failureThreshold: 5, successThreshold: 2, openMs: 30_000 },
  bulkhead: { concurrency: 20, maxQueued: 1000 },
  idempotency: { enabled: true, ttlMs: 24 * 60 * 60 * 1000, maxEntries: 100_000 },
  queue: { enabled: false, driver: 'memory', concurrency: 4, leaseMs: 60_000, maxJobs: 100_000 },
  outbox: { enabled: false, driver: 'memory', leaseMs: 60_000, maxRecords: 100_000 },
  inbound: { maxEntries: 1_000_000 },
  policies: { enabled: false },
  receipts: { maxMessages: 1_000_000 },
  metrics: { enabled: true, prefix: 'rawnode_phone', historyLimit: 256 },
  audit: { enabled: false, limit: 1000 },
  limits: { maxBodyBytes: 64 * 1024, maxSegments: 20, maxRecipients: 1000, maxMediaUrls: 10 },
});

export class PhoneManager {
  constructor(options = {}) {
    const merged = deepMerge(DEFAULTS, options);
    this.profile = resolveCompatibilityProfile(options.profile || options.compatibility || merged.profile, options.profileOverrides || {});
    merged.policies.enabled = options.policies?.enabled ?? this.profile.policiesEnabled;
    merged.idempotency.required = options.idempotency?.required ?? this.profile.idempotencyRequired;
    this.configuration = new Configuration(DEFAULTS, merged);
    this.closed = false;

    this.metrics = options.metrics instanceof PhoneMetrics ? options.metrics : new PhoneMetrics(merged.metrics);
    this.logger = options.logger instanceof PhoneLogger ? options.logger : new PhoneLogger({ logger: options.logger, enabled: options.logging?.enabled !== false, redact: options.logging?.redact ?? this.profile.redactLogs, redaction: options.logging?.redaction });
    this.events = options.events instanceof PhoneEvents ? options.events : new PhoneEvents({ errorPolicy: merged.events?.errorPolicy || this.profile.hookErrorPolicy, logger: this.logger, maxListeners: merged.events?.maxListeners, external: options.externalEvents });
    this.audit = options.audit instanceof PhoneAudit ? options.audit : new PhoneAudit({ ...merged.audit, sink: options.auditSink });
    this.hooks = new HookRunner({ errorPolicy: 'isolate', logger: this.logger, metrics: this.metrics });
    this.transport = options.transport instanceof HttpTransport ? options.transport : new HttpTransport(merged.transport);

    this.registry = options.registry || new ProviderRegistry({ duplicate: merged.providersDuplicate || 'reject' });
    for (const [name, definition] of Object.entries(options.customProviders || {})) this.registry.register(definition, { name, replace: true });
    ConfigValidator.validate(merged, { registry: this.registry });
    this.registry.configure(merged.providers, { logger: this.logger, transport: this.transport, metrics: this.metrics, manager: this });

    this.router = new ProviderRouter(this.registry, { ...merged.routing, defaultProvider: merged.defaultProvider, fallbackProviders: merged.fallbackProviders });
    this.retryPolicy = new RetryPolicy(merged.retryOptions, this.profile);
    this.errorClassifier = options.errorClassifier || new ErrorClassifier();
    this.circuitBreaker = options.circuitBreaker instanceof CircuitBreaker ? options.circuitBreaker : new CircuitBreaker(merged.circuitBreaker);
    this.bulkhead = options.bulkhead instanceof Bulkhead ? options.bulkhead : new Bulkhead(merged.bulkhead);

    const rateStore = merged.rateLimit?.store || (merged.rateLimit?.redisClient ? new RedisRateLimitStore(merged.rateLimit.redisClient, merged.rateLimit) : undefined);
    this.rateLimiter = options.rateLimiter instanceof RateLimiter ? options.rateLimiter : new RateLimiter({ ...merged.rateLimit, store: rateStore });
    const idempotencyStore = options.idempotencyStore || this._createIdempotencyStore(merged.idempotency);
    this.idempotency = options.idempotency instanceof IdempotencyManager
      ? options.idempotency
      : new IdempotencyManager({
          ...merged.idempotency,
          required: merged.idempotency.required,
          store: idempotencyStore,
          metrics: this.metrics,
        });
    this.policy = options.policy instanceof DeliveryPolicy ? options.policy : new DeliveryPolicy({ ...merged.policies, suppressions: options.suppressions });

    this.phoneValidator = options.phoneValidator || new PhoneNumberValidator({ strict: this.profile.strictValidation, defaultCountryCode: merged.defaultCountryCode });
    this.normalizer = options.normalizer || new MessageNormalizer({ phoneValidator: this.phoneValidator, profile: this.profile, limits: merged.limits });

    this.queue = new PhoneQueue({ enabled: merged.queue.enabled, store: options.queueStore || this._createQueueStore(merged.queue), events: this.events, metrics: this.metrics });
    this.receipts = options.receipts instanceof ReceiptProcessor ? options.receipts : new ReceiptProcessor({ ...merged.receipts, registry: this.registry, events: this.events, metrics: this.metrics, logger: this.logger, requireVerification: merged.receipts?.requireVerification ?? this.profile.requireWebhookVerification, store: options.receiptStore });
    this.inbound = options.inbound instanceof InboundProcessor ? options.inbound : new InboundProcessor({ ...merged.inbound, registry: this.registry, events: this.events, metrics: this.metrics, logger: this.logger, requireVerification: merged.inbound?.requireVerification ?? this.profile.requireWebhookVerification, store: options.inboundStore, router: options.keywordRouter });
    this.outbox = options.outbox instanceof PhoneOutbox ? options.outbox : new PhoneOutbox({ ...merged.outbox, enabled: merged.outbox?.enabled, store: options.outboxStore || this._createOutboxStore(merged.outbox), queue: this.queue, events: this.events, metrics: this.metrics });

    this.pipeline = new DeliveryPipeline({
      registry: this.registry, router: this.router, retryPolicy: this.retryPolicy, errorClassifier: this.errorClassifier,
      circuitBreaker: this.circuitBreaker, bulkhead: this.bulkhead, rateLimiter: this.rateLimiter,
      metrics: this.metrics, events: this.events, hooks: this.hooks, logger: this.logger, profile: this.profile,
      timeoutMs: merged.transport.timeoutMs, alertCallback: options.alertCallback, metricsUpdateCallback: options.metricsUpdateCallback,
    });
    this.verification = options.verification instanceof VerificationManager ? options.verification : new VerificationManager({ ...merged.verification, requireSecret: merged.verification?.requireSecret ?? this.profile.name === 'production', secret: merged.verification?.secret, store: options.verificationStore, send: (message) => this.send(message) });
    this.health = new PhoneHealth(this);
    this.workers = new Set();
  }

  _createIdempotencyStore(config = {}) {
    if (config.store && typeof config.store.begin === 'function') return config.store;
    const driver = String(config.driver || 'memory').toLowerCase();
    if (driver === 'redis') {
      const client = config.client || config.redisClient;
      if (!client) throw new PhoneConfigurationError('Redis phone idempotency requires idempotency.client');
      return new RedisIdempotencyStore(client, { ...config, prefix: config.storePrefix || config.redisPrefix });
    }
    if (driver === 'rawmongo' || driver === 'mongo') {
      if (!config.collection) throw new PhoneConfigurationError('RawMongo phone idempotency requires idempotency.collection');
      return new RawMongoIdempotencyStore(config.collection, config);
    }
    if (driver !== 'memory') throw new PhoneConfigurationError(`Unsupported phone idempotency driver: ${driver}`);
    return undefined;
  }

  _createQueueStore(config = {}) {
    if (config.store && typeof config.store.enqueue === 'function') return config.store;
    if (config.driver === 'redis' || config.driver === 'redis-stream') {
      if (!config.client) throw new PhoneConfigurationError('Redis phone queue requires queue.client');
      return new RedisStreamQueueStore(config.client, config);
    }
    if (config.driver === 'rawmongo' || config.driver === 'mongo') {
      if (!config.collection) throw new PhoneConfigurationError('RawMongo phone queue requires queue.collection');
      return new RawMongoQueueStore(config.collection, config);
    }
    return new MemoryQueueStore(config);
  }

  _createOutboxStore(config = {}) {
    if (config.store && typeof config.store.insert === 'function') return config.store;
    if (config.driver === 'rawmongo' || config.driver === 'mongo') {
      if (!config.collection) throw new PhoneConfigurationError('RawMongo phone outbox requires outbox.collection');
      return new RawMongoOutboxStore(config.collection, config);
    }
    return new MemoryOutboxStore(config);
  }

  registerProvider(name, definition, options = {}) { this.registry.register(definition, { name, ...options }); return this; }
  configureProvider(name, config = {}) { this.registry.set(name, this.registry.create(name, config, { logger: this.logger, transport: this.transport, metrics: this.metrics, manager: this })); return this; }
  provider(name) { return this.registry.get(name); }
  to(recipient) { return new MessageBuilder(this).to(recipient); }
  message(input = {}) { return new MessageBuilder(this, input); }

  async send(input = {}, context = {}) {
    this._assertOpen();
    const message = this.normalizer.normalize(input);
    if (message.to.length > 1) return this.sendMany(message, context);
    return this._prepareAndDeliver(message, context);
  }

  async sendMany(input, context = {}) {
    const message = input instanceof PhoneMessage ? input : this.normalizer.normalize(input);
    const results = [];
    const concurrency = Math.max(1, Number(context.concurrency || this.configuration.get('batch.concurrency', 10)));
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, message.to.length) }, async () => {
      while (cursor < message.to.length) {
        const index = cursor++;
        const child = new PhoneMessage({ ...message.toJSON(), id: `${message.id}:${index}`, to: [message.to[index]], idempotencyKey: message.idempotencyKey ? `${message.idempotencyKey}:${index}` : null });
        results[index] = await this._prepareAndDeliver(child, context);
      }
    }));
    return results;
  }

  async _prepareAndDeliver(message, context = {}) {
    const policy = await this.policy.evaluate(message, context);
    const scheduleAt = policy.scheduleAt || message.scheduleAt;
    const scheduledMs = scheduleAt == null ? 0 : new Date(scheduleAt).getTime();
    if (Number.isFinite(scheduledMs) && scheduledMs > Date.now()) {
      if (this.queue.enabled) return this.queue.enqueue(message, { availableAt: scheduledMs, priority: message.priority });
      if (this.profile.durableScheduling) throw new PhoneConfigurationError('Production scheduling requires an enabled durable phone queue');
      await sleep(scheduledMs - Date.now(), { signal: context.signal });
    }
    return this.idempotency.execute(message.idempotencyKey, () => this._deliver(message, context));
  }

  async _deliver(message, context = {}) {
    const result = await this.pipeline.deliver(message, context);
    await this.receipts.registerResult(result);
    await this.audit.record('phone.message.accepted', { messageId: message.id, provider: result.provider, providerMessageId: result.providerMessageId, tenantId: message.tenantId });
    return result;
  }

  async dispatchQueued(serializedMessage, context = {}) {
    const message = serializedMessage instanceof PhoneMessage ? serializedMessage : this.normalizer.normalize(serializedMessage);
    return this.idempotency.execute(message.idempotencyKey, () => this._deliver(message, context));
  }

  async sendLegacy(input = {}, context = {}) {
    const result = await this.send(input, context);
    return Array.isArray(result) ? result.map((entry) => entry.raw) : result.raw;
  }

  async queueMessage(input = {}, options = {}) {
    const message = this.normalizer.normalize(input);
    return this.queue.enqueue(message, { ...options, availableAt: options.availableAt || message.scheduleAt || Date.now(), priority: options.priority ?? message.priority });
  }

  createWorker(options = {}) {
    if (!this.queue.enabled) throw new PhoneConfigurationError('Phone queue is not enabled');
    const worker = new PhoneWorker({ ...this.configuration.get('queue', {}), ...options, queue: this.queue, dispatch: (message, context) => this.dispatchQueued(message, context) });
    this.workers.add(worker); return worker;
  }

  registerDeliveryReceiptHandler(callback) { this.receipts.registerDeliveryReceiptHandler(callback); return this; }
  processDeliveryReceipt(data) { return this.receipts.processLegacy(data); }
  processWebhook(provider, request, options = {}) { return this.receipts.process(provider, request, options); }
  processInboundWebhook(provider, request, options = {}) { return this.inbound.process(provider, request, options); }
  recordOutbox(input = {}, options = {}) { const message = input instanceof PhoneMessage ? input : this.normalizer.normalize(input); return this.outbox.record(message, options); }
  flushOutbox(options = {}) { return this.outbox.flush(options); }
  metricsSnapshot() { return this.metrics.snapshot(); }
  prometheus() { return this.metrics.prometheus(); }
  async healthCheck(options = {}) { return this.health.check(options); }
  doctor() { return this.healthCheck({ probe: false }); }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    await Promise.allSettled(Array.from(this.workers, (worker) => worker.stop({ timeoutMs: options.timeoutMs })));
    this.bulkhead.close?.();
    await Promise.allSettled([
      this.queue.close?.(),
      this.outbox.close?.(),
      this.inbound.close?.(),
      this.receipts.close?.(),
      this.verification.close?.(),
      this.rateLimiter.close?.(),
      this.idempotency.close?.(),
      this.policy.close?.(),
      this.registry.close?.(),
      this.transport.close?.(),
    ]);
    this.events.close?.();
    this.workers.clear();
  }
  _assertOpen() { if (this.closed) throw new PhoneConfigurationError('Phone manager is closed', { code: 'PHONE_MANAGER_CLOSED' }); }
}

export default PhoneManager;
