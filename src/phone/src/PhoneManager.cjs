"use strict";

const { Configuration } = require('./support/Configuration.cjs');
const { normalizeProviderName, sleep } = require('./support/utilities.cjs');
const { PhoneConfigurationError } = require('./errors/index.cjs');
const { PhoneMessage } = require('./message/PhoneMessage.cjs');
const { ProviderRegistry } = require('./providers/ProviderRegistry.cjs');
const { HttpTransport } = require('./transport/HttpTransport.cjs');
const { Logger, normalizeLogger } = require('./observability/Logger.cjs');
const { MetricsCollector } = require('./observability/MetricsCollector.cjs');
const { PhoneEventBus } = require('./events/PhoneEventBus.cjs');
const { ErrorClassifier } = require('./reliability/ErrorClassifier.cjs');
const { RetryPolicy } = require('./reliability/RetryPolicy.cjs');
const { CircuitBreaker } = require('./reliability/CircuitBreaker.cjs');
const { Bulkhead } = require('./reliability/Bulkhead.cjs');
const { RateLimiter } = require('./reliability/RateLimiter.cjs');
const { IdempotencyManager } = require('./reliability/IdempotencyManager.cjs');
const { RedisIdempotencyStore } = require('./reliability/RedisIdempotencyStore.cjs');
const { RawMongoIdempotencyStore } = require('./reliability/RawMongoIdempotencyStore.cjs');
const { DeliveryPipeline } = require('./reliability/DeliveryPipeline.cjs');
const { ProviderRouter } = require('./routing/ProviderRouter.cjs');
const { MemoryQueueStore } = require('./queue/MemoryQueueStore.cjs');
const { PhoneQueue } = require('./queue/PhoneQueue.cjs');
const { PhoneWorker } = require('./queue/PhoneWorker.cjs');
const { ReceiptProcessor } = require('./receipts/ReceiptProcessor.cjs');
const { WebhookProcessor } = require('./webhooks/WebhookProcessor.cjs');
const { VerificationManager } = require('./verification/VerificationManager.cjs');
const { SuppressionManager } = require('./policy/SuppressionManager.cjs');
const { QuietHoursPolicy } = require('./policy/QuietHoursPolicy.cjs');
const { PhoneHealth } = require('./observability/PhoneHealth.cjs');
const { InboundProcessor } = require('./inbound/InboundProcessor.cjs');
const { PhoneOutbox } = require('./outbox/PhoneOutbox.cjs');

class PhoneManager {
  constructor(options = {}) {
    this.configuration = options instanceof Configuration ? options : new Configuration(options);
    this.config = this.configuration.toJSON();
    this.profile = this.config.profile;
    this.logger = normalizeLogger(options.logger, { ...(options.loggerOptions || {}), redact: this.config.observability.redact });
    if (!this.logger) this.logger = new Logger();
    this.metrics = options.metricsCollector || options.metrics || new MetricsCollector(this.config.observability);
    this.events = options.eventBus || new PhoneEventBus({ external: options.events, logger: this.logger, errorPolicy: this.profile.hookErrorPolicy });
    this.transport = options.transport || new HttpTransport(this.config.transport);
    this.registry = options.providerRegistry || new ProviderRegistry();

    for (const [name, provider] of Object.entries(this.config.customProviders || {})) this.registry.register(name, provider, { replace: true, capabilities: provider.capabilities });
    this.providers = new Map();
    for (const [configuredName, providerConfig] of Object.entries(this.config.providers || {})) {
      if (providerConfig?.enabled === false) continue;
      const canonical = this.registry.resolveName(configuredName);
      if (!this.registry.has(canonical)) continue;
      const provider = this.registry.create(canonical, providerConfig || {}, { logger: this.logger.child?.({ provider: canonical }) || this.logger, transport: this.transport });
      this.providers.set(canonical, provider);
    }

    const defaultProvider = this.registry.resolveName(this.config.defaultProvider);
    if (!this.providers.has(defaultProvider)) throw new PhoneConfigurationError(`Default provider ${this.config.defaultProvider} is not configured.`);
    const fallbackProviders = (this.config.fallbackProviders || []).map((name) => this.registry.resolveName(name));
    this.router = options.router || new ProviderRouter({ defaultProvider, fallbackProviders, ...(this.config.routing || {}) }, { metrics: this.metrics });
    this.classifier = options.classifier || new ErrorClassifier();
    this.retry = options.retryPolicy || new RetryPolicy(this.config.retry, { classifier: this.classifier, metrics: this.metrics, logger: this.logger, random: options.random });
    this.rateLimiter = options.rateLimiter || new RateLimiter(this.config.rateLimit, { store: options.rateLimitStore, metrics: this.metrics });
    const idempotencyStore = options.idempotencyStore || this._createIdempotencyStore(this.config.idempotency);
    this.idempotency = options.idempotencyManager || new IdempotencyManager(this.config.idempotency, { store: idempotencyStore, metrics: this.metrics });
    this.suppression = options.suppression || new SuppressionManager(this.config.suppression || {}, { store: options.suppressionStore });
    this.quietHours = options.quietHoursPolicy || new QuietHoursPolicy(this.config.quietHours || {});
    this.circuits = new Map();
    this.bulkheads = new Map();
    for (const name of this.providers.keys()) {
      this.circuits.set(name, new CircuitBreaker(name, this.config.circuitBreaker));
      this.bulkheads.set(name, new Bulkhead(name, this.config.bulkhead));
    }

    this.pipeline = new DeliveryPipeline({
      providers: this.providers,
      router: this.router,
      retry: this.retry,
      classifier: this.classifier,
      circuits: this.circuits,
      bulkheads: this.bulkheads,
      rateLimiter: this.rateLimiter,
      idempotency: this.idempotency,
      suppression: this.suppression,
      quietHours: this.quietHours,
      metrics: this.metrics,
      logger: this.logger,
      events: this.events,
      profile: this.profile,
      hooks: {
        alertCallback: this.config.alertCallback,
        metricsUpdateCallback: this.config.metricsUpdateCallback,
        onSuccess: this.config.onSuccess,
        onFailure: this.config.onFailure,
      },
    });

    this.hasExternalQueueStore = Boolean(options.queueStore);
    this.queueStore = options.queueStore || new MemoryQueueStore(this.config.queue);
    this.queueManager = new PhoneQueue(this.queueStore, { metrics: this.metrics, events: this.events });
    this.worker = new PhoneWorker(this.queueStore, (payload, context) => this._sendNow({ ...payload, scheduleTime: null, signal: context.signal }), this.config.queue);
    this.receipts = new ReceiptProcessor(this.config.receipts || {}, { providers: this.providers, store: options.receiptStore, metrics: this.metrics, events: this.events, logger: this.logger });
    this.webhooks = new WebhookProcessor(this.config.webhooks, { providers: this.providers, receipts: this.receipts, metrics: this.metrics, verifier: options.signatureVerifier, replay: options.replayGuard });
    this.verification = new VerificationManager(this.config.verification, { repository: options.verificationRepository, sender: (payload) => this.send(payload), secret: this.config.verification.secret });
    this.inbound = options.inboundProcessor || new InboundProcessor(this.config.inbound || {}, { providers: this.providers, events: this.events, metrics: this.metrics, logger: this.logger, verifier: options.signatureVerifier || this.webhooks.verifier, store: options.inboundStore, router: options.keywordRouter });
    this.outbox = options.outbox instanceof PhoneOutbox ? options.outbox : new PhoneOutbox({ ...(this.config.outbox || {}), store: options.outboxStore, queue: this.queueManager, events: this.events, metrics: this.metrics });
    this.healthManager = new PhoneHealth(this);
    this.closed = false;
    if (this.config.queue.autoStart === true) this.worker.start();
  }

  _createIdempotencyStore(config = {}) {
    if (config.store && typeof config.store.begin === 'function') return config.store;
    const driver = String(config.driver || 'memory').toLowerCase();
    if (driver === 'redis') {
      const client = config.client || config.redisClient;
      if (!client) throw new PhoneConfigurationError('Redis phone idempotency requires idempotency.client.');
      return new RedisIdempotencyStore(client, { ...config, prefix: config.storePrefix || config.redisPrefix });
    }
    if (driver === 'rawmongo' || driver === 'mongo') {
      if (!config.collection) throw new PhoneConfigurationError('RawMongo phone idempotency requires idempotency.collection.');
      return new RawMongoIdempotencyStore(config.collection, config);
    }
    if (driver !== 'memory') throw new PhoneConfigurationError(`Unsupported phone idempotency driver: ${driver}`);
    return undefined;
  }

  createMessage(input) {
    if (input instanceof PhoneMessage) return input;
    return new PhoneMessage(input, {
      strictPhoneNumbers: this.config.security.strictPhoneNumbers,
      security: this.config.security,
      legacyScriptStrip: this.profile.name === 'v1',
    });
  }

  async send(input) {
    this._assertOpen();
    const message = this.createMessage(input);
    if (message.scheduleTime && message.scheduleTime > Date.now()) {
      if (this.profile.scheduleMode === 'wait') {
        await sleep(message.scheduleTime - Date.now(), message.signal);
        return this._sendNow({ ...message.toJSON(), scheduleTime: null, signal: message.signal });
      }
      if (this.profile.durableSchedulingRequired && !this.hasExternalQueueStore) {
        throw new PhoneConfigurationError('Production scheduling requires an injected durable queueStore.');
      }
      return this.queueManager.enqueue(message, { availableAt: message.scheduleTime });
    }
    return this.pipeline.send(message);
  }

  async _sendNow(input) {
    const message = this.createMessage(input);
    return this.pipeline.send(message);
  }

  async sendLegacy(input) {
    const result = await this.send(input);
    return result.raw;
  }

  async sendMany(messages, options = {}) {
    const list = Array.isArray(messages) ? messages : [messages];
    const concurrency = Math.max(1, Number(options.concurrency || 10));
    const results = new Array(list.length);
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (cursor < list.length) {
        const index = cursor++;
        try { results[index] = { ok: true, result: await this.send(list[index]) }; }
        catch (error) { results[index] = { ok: false, error }; if (options.failFast) throw error; }
      }
    }));
    return results;
  }

  async queue(input, options = {}) {
    this._assertOpen();
    const message = this.createMessage(input);
    if (this.profile.durableSchedulingRequired && !this.hasExternalQueueStore && options.allowMemory !== true) {
      throw new PhoneConfigurationError('Production queueing requires an injected durable queueStore.');
    }
    return this.queueManager.enqueue(message, { ...options, availableAt: options.availableAt || message.scheduleTime || Date.now() });
  }

  provider(name) { return this.providers.get(this.registry.resolveName(name)) || null; }
  providerNames() { return Array.from(this.providers.keys()); }
  registerDeliveryReceiptHandler(callback) { this.receipts.registerHandler(callback); return this; }
  processReceipt(provider, payload, options = {}) { return this.receipts.process(provider || 'custom', payload, options); }
  processWebhook(provider, request, config = {}) { return this.webhooks.process(provider, request, config); }
  processInboundWebhook(provider, request, options = {}) { return this.inbound.process(provider, request, options); }
  processInbound(provider, request, options = {}) { return this.processInboundWebhook(provider, request, options); }
  recordOutbox(input, options = {}) { return this.outbox.record(this.createMessage(input), options); }
  outboxMessage(input, options = {}) { return this.recordOutbox(input, options); }
  flushOutbox(options = {}) { return this.outbox.flush(options); }
  metricsSnapshot() { return this.metrics.snapshot(); }
  prometheus() { return this.metrics.prometheus(); }
  health(options) { return this.healthManager.check(options); }
  doctor() { return this.healthManager.doctor(); }
  startWorker() { this.worker.start(); return this.worker; }
  async stopWorker() { await this.worker.stop(); }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.worker.stop();
    for (const bulkhead of this.bulkheads.values()) bulkhead.close();
    await Promise.allSettled(Array.from(this.providers.values(), (provider) => provider.close?.()));
    await Promise.allSettled([
      this.rateLimiter.close?.(),
      this.idempotency.close?.(),
      this.suppression.close?.(),
      this.receipts.close?.(),
      this.verification.close?.(),
      this.inbound.close?.(),
      this.outbox.close?.(),
      this.queueManager.close?.(),
      this.transport.close?.(),
    ]);
    this.events.removeAllListeners();
  }

  _assertOpen() { if (this.closed) throw new PhoneConfigurationError('Phone manager is closed.', { code: 'PHONE_MANAGER_CLOSED' }); }
}

module.exports = { PhoneManager };
