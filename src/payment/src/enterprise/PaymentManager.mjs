'use strict';

import { PaymentConfiguration } from './config/PaymentConfiguration.mjs';
import { PaymentContextManager } from './context/PaymentContextManager.mjs';
import { PaymentConfigurationError } from './errors/PaymentError.mjs';
import { PaymentEventPublisher } from './events/PaymentEventPublisher.mjs';
import { OutboxDispatcher } from './events/OutboxDispatcher.mjs';
import { ExchangeRateManager } from './exchange/ExchangeRateManager.mjs';
import { PaymentScope } from './fluent/PaymentScope.mjs';
import { PaymentLedger } from './ledger/PaymentLedger.mjs';
import { ReconciliationService } from './ledger/ReconciliationService.mjs';
import {
  PaymentAudit,
  PaymentHealth,
  PaymentLogger,
  PaymentMetrics,
} from './observability/index.mjs';
import { OperationExecutor } from './operations/OperationExecutor.mjs';
import { canonicalOperation } from './operations/OperationCatalog.mjs';
import {
  MemoryIdempotencyStore,
  MemoryLedgerStore,
  MemoryOutboxStore,
  MemoryPaymentAttemptStore,
  MemoryPaymentStore,
  MemoryWebhookInboxStore,
  RawMongoIdempotencyStore,
  RawMongoLedgerStore,
  RawMongoOutboxStore,
  RawMongoPaymentAttemptStore,
  RawMongoPaymentStore,
  RawMongoWebhookInboxStore,
  RedisIdempotencyStore,
} from './persistence/index.mjs';
import { ProviderRegistry } from './providers/ProviderRegistry.mjs';
import { FakePaymentProvider } from './providers/fake/FakePaymentProvider.mjs';
import { StripeProvider } from './providers/stripe/StripeProvider.mjs';
import { MemoryPaymentQueue } from './queue/MemoryPaymentQueue.mjs';
import { RedisStreamPaymentQueue } from './queue/RedisStreamPaymentQueue.mjs';
import { Bulkhead } from './reliability/Bulkhead.mjs';
import { CircuitBreakerRegistry } from './reliability/CircuitBreaker.mjs';
import { IdempotencyManager } from './reliability/IdempotencyManager.mjs';
import { RetryPolicy } from './reliability/RetryPolicy.mjs';
import { PaymentReportService } from './reporting/PaymentReportService.mjs';
import { EncryptionKeyring } from './security/EncryptionKeyring.mjs';
import { PaymentRedactor } from './security/PaymentRedactor.mjs';
import { BoundedCache } from './support/BoundedCache.mjs';
import { PaymentHttpTransport } from './transport/PaymentHttpTransport.mjs';
import { PaymentValidator } from './validation/PaymentValidator.mjs';
import { PaymentWebhookController } from './webhooks/PaymentWebhookController.mjs';
import { WebhookProcessor } from './webhooks/WebhookProcessor.mjs';

/**
 * RawNode Payment's canonical application service.
 *
 * Compatibility promise:
 * - historical processPayment/createInvoice/billCustomer methods remain available;
 * - historical queued helpers remain available;
 * - historical methods return provider-native results unless normalized is requested;
 * - the modern execute()/fluent APIs return PaymentResult values by default.
 */
export class PaymentManager {
  constructor(config = {}, options = {}) {
    this.configuration = config instanceof PaymentConfiguration
      ? config
      : new PaymentConfiguration(config, { profile: options.profile, env: options.env });
    this.profile = this.configuration.profile;
    this.closed = false;

    this.redactor = options.redactor || new PaymentRedactor(this.configuration.get('security'));
    this.logger = options.paymentLogger || new PaymentLogger(options.logger || nullLogger(), {
      redactor: this.redactor,
      prefix: 'payment',
    });
    this.metrics = options.metrics || new PaymentMetrics(this.configuration.get('metrics'));
    this.context = options.context || options.contexts || new PaymentContextManager({ nodeId: options.nodeId });
    this.contexts = this.context;
    this.providers = options.providersRegistry || options.registry || new ProviderRegistry({
      duplicatePolicy: options.duplicateProviderPolicy || 'reject',
    });
    this.registry = this.providers;

    this.transport = options.transport || new PaymentHttpTransport({
      ...this.configuration.get('transport'),
      redactor: this.redactor,
      metrics: this.metrics,
    });
    this.cache = options.cache || new BoundedCache(this.configuration.get('cache'));
    this.customerFetches = new Map();
    this.queue = options.queue || createPaymentQueue(this.configuration, options, this.metrics);

    const stores = createStores(this.configuration, options);
    this.paymentStore = options.paymentStore || stores.paymentStore;
    this.attemptStore = options.attemptStore || stores.attemptStore;
    this.ledgerStore = options.ledgerStore || stores.ledgerStore;
    this.idempotencyStore = options.idempotencyStore || stores.idempotencyStore;
    this.webhookInbox = options.webhookInbox || stores.webhookInbox;
    this.outbox = options.outbox || stores.outbox;

    const eventConfig = this.configuration.get('events', {});
    this.events = options.eventPublisher || new PaymentEventPublisher({
      ...eventConfig,
      emitter: options.emitter,
      dispatcher: options.events,
      redis: options.redis,
      outbox: this.outbox,
      persistOutbox: eventConfig.persistOutbox ?? this.profile.durableStoresRequired,
      logger: this.logger,
      metrics: this.metrics,
    });
    const outboxConfig = this.configuration.get('outbox', {});
    this.outboxDispatcher = options.outboxDispatcher || new OutboxDispatcher({
      ...outboxConfig,
      outbox: this.outbox,
      events: this.events,
      logger: this.logger,
    });
    if (outboxConfig.enabled !== false && outboxConfig.autoStart === true && options.startOutbox !== false) {
      this.outboxDispatcher.start();
    }
    this.audit = options.audit || new PaymentAudit({
      ...this.configuration.get('audit', {}),
      sink: options.auditSink,
      logger: this.logger,
      redactor: this.redactor,
    });
    this.ledger = options.ledger || new PaymentLedger(this.ledgerStore, {
      enabled: this.configuration.get('ledger.enabled', true),
      strict: this.profile.failOnPersistenceError === true,
      metrics: this.metrics,
    });
    this.idempotency = options.idempotency || new IdempotencyManager(this.idempotencyStore, {
      ...this.configuration.get('idempotency'),
      metrics: this.metrics,
      owner: options.nodeId || `${process.pid}`,
    });
    this.retry = options.retry || new RetryPolicy(this.configuration.get('retries'));
    this.circuits = options.circuits || new CircuitBreakerRegistry(this.configuration.get('circuitBreaker'));
    this.bulkhead = options.bulkhead || new Bulkhead(this.configuration.get('bulkhead'));
    this.validator = options.validator || new PaymentValidator({
      ...this.configuration.get('security'),
      ...this.configuration.get('validation', {}),
    });

    this.executor = options.executor || new OperationExecutor({
      providers: this.providers,
      configuration: this.configuration,
      contexts: this.context,
      validator: this.validator,
      idempotency: this.idempotency,
      retry: this.retry,
      circuits: this.circuits,
      bulkhead: this.bulkhead,
      paymentStore: this.paymentStore,
      attemptStore: this.attemptStore,
      ledger: this.ledger,
      events: this.events,
      metrics: this.metrics,
      audit: this.audit,
      redactor: this.redactor,
      logger: this.logger,
      profile: this.profile,
      clock: options.clock,
      idGenerator: options.idGenerator,
    });

    this.webhooks = options.webhooks || new WebhookProcessor({
      providers: this.providers,
      inbox: this.webhookInbox,
      queue: options.webhookQueue || this.queue,
      events: this.events,
      metrics: this.metrics,
      logger: this.logger,
      maxBodyBytes: this.configuration.get('webhooks.maxBodyBytes'),
      processAsync: this.configuration.get('webhooks.processAsync'),
      maxAttempts: this.configuration.get('webhooks.maxAttempts', 5),
      processingLeaseMs: this.configuration.get('webhooks.processingLeaseMs', 5 * 60_000),
      workerId: options.webhookWorkerId || options.nodeId,
    });
    this.webhookController = options.webhookController || new PaymentWebhookController(this.webhooks, {
      maxBodyBytes: this.configuration.get('webhooks.maxBodyBytes'),
      resolveTenant: options.resolveWebhookTenant,
    });

    this.reports = options.reports || new PaymentReportService({
      paymentStore: this.paymentStore,
      attemptStore: this.attemptStore,
      providers: this.providers,
      ledger: this.ledger,
      webhookInbox: this.webhookInbox,
      outbox: this.outbox,
    });
    this.reconciliation = options.reconciliation || new ReconciliationService({
      paymentStore: this.paymentStore,
      providers: this.providers,
      ledger: this.ledger,
      events: this.events,
      logger: this.logger,
    });
    this.exchange = options.exchange || new ExchangeRateManager({ cache: this.cache });
    this.keyring = options.keyring || createKeyring(this.configuration);
    this.healthService = options.health || new PaymentHealth({
      providers: this.providers,
      stores: {
        payments: this.paymentStore,
        attempts: this.attemptStore,
        ledger: this.ledgerStore,
        idempotency: this.idempotencyStore,
        webhooks: this.webhookInbox,
        outbox: this.outbox,
      },
      queue: this.queue,
      bulkhead: this.bulkhead,
      circuits: this.circuits,
      ledger: this.ledger,
    });

    this.#registerBuiltIns(options);
  }

  registerProvider(name, provider, descriptor = {}) {
    this.#assertOpen();
    this.providers.register(name, provider, descriptor);
    return this;
  }

  extend(name, factory, descriptor = {}) {
    this.#assertOpen();
    if (typeof factory !== 'function') throw new TypeError('Payment provider extensions require a factory or class.');
    const providerConfig = this.configuration.provider(name) || {};
    let value;
    try {
      value = factory.prototype?.execute || factory.prototype?.processPayment
        ? new factory({ ...providerConfig, transport: this.transport, profile: this.profile }, { manager: this })
        : factory({ manager: this, config: providerConfig, transport: this.transport, profile: this.profile });
    } catch (error) {
      throw new PaymentConfigurationError(`Unable to construct payment provider [${name}].`, { cause: error });
    }
    return this.registerProvider(name, value, { source: 'extension', ...descriptor });
  }

  getProvider(name = this.defaultProvider()) { return this.providers.get(name, this.currentContext() || {}); }
  getProviderInstance(name = this.defaultProvider()) { return this.getProvider(name); }
  provider(name = this.defaultProvider()) { return this.getProvider(name); }
  driver(name = this.defaultProvider()) { return this.getProvider(name); }
  defaultProvider() { return this.configuration.get('default'); }

  using(name = this.defaultProvider()) { return new PaymentScope(this, { provider: name }); }
  forTenant(tenantId) { return this.using().forTenant(tenantId); }

  /**
   * Supported signatures:
   *   execute(operation, data, options)
   *   execute(operation, providerName, data, options)
   */
  async execute(operation, providerOrData, dataOrOptions = {}, maybeOptions = {}) {
    this.#assertOpen();
    const explicitProvider = typeof providerOrData === 'string' && arguments.length >= 3;
    const provider = explicitProvider
      ? providerOrData
      : (dataOrOptions?.provider || this.defaultProvider());
    const data = explicitProvider ? dataOrOptions : providerOrData;
    const options = explicitProvider ? maybeOptions : dataOrOptions;
    const canonical = canonicalOperation(operation);

    const result = await this.executor.execute({
      operation: canonical,
      provider,
      data,
      context: options.context,
      tenantId: options.tenantId,
      actorId: options.actorId,
      metadata: options.metadata,
      operationId: options.operationId,
      idempotencyKey: options.idempotencyKey,
      idempotencyTtlMs: options.idempotencyTtlMs,
      idempotencyWaitTimeoutMs: options.idempotencyWaitTimeoutMs,
      requireIdempotency: options.requireIdempotency,
      retainIdempotencyFailures: options.retainIdempotencyFailures,
      idempotent: options.idempotent,
      signal: options.signal,
      timeoutMs: options.timeoutMs,
      queueTimeoutMs: options.queueTimeoutMs,
      maxAttempts: options.maxAttempts,
      allowAmbiguousRetry: options.allowAmbiguousRetry,
      allowHttpErrors: options.allowHttpErrors,
      headers: options.headers,
    });

    return shouldReturnRaw(options) ? result?.raw : result;
  }

  processPayment(providerName, data, options = {}) {
    return this.execute('payments.create', providerName, data, legacyOptions(options));
  }
  createInvoice(providerName, data, options = {}) {
    return this.execute('invoices.create', providerName, data, legacyOptions(options));
  }
  billCustomer(providerName, data, options = {}) {
    return this.execute('customers.create', providerName, data, legacyOptions(options));
  }
  createCustomer(providerName, data, options = {}) {
    return this.execute('customers.create', providerName, data, options);
  }
  authorizePayment(providerName, data, options = {}) {
    return this.execute('payments.authorize', providerName, data, options);
  }
  capturePayment(providerName, data, options = {}) {
    return this.execute('payments.capture', providerName, data, options);
  }
  cancelPayment(providerName, data, options = {}) {
    return this.execute('payments.cancel', providerName, data, options);
  }
  retrievePayment(providerName, id, options = {}) {
    return this.execute('payments.retrieve', providerName, { paymentId: id }, options);
  }
  refundPayment(providerName, data, options = {}) {
    return this.execute('refunds.create', providerName, data, options);
  }
  createSubscription(providerName, data, options = {}) {
    return this.execute('subscriptions.create', providerName, data, options);
  }
  cancelSubscription(providerName, id, options = {}) {
    return this.execute('subscriptions.cancel', providerName, { subscriptionId: id }, options);
  }
  handleDispute(providerName, data, options = {}) {
    return this.execute('disputes.update', providerName, data, options);
  }

  queueOperation(operation, providerName, data, options = {}) {
    this.#assertOpen();
    if (typeof this.queue.enqueueMessage === 'function') {
      return this.queue.enqueueMessage({
        kind: 'payment.operation',
        operation: canonicalOperation(operation),
        provider: providerName,
        data,
        options: durableExecutionOptions(options),
      }, {
        priority: options.priority,
        delayMs: options.delayMs,
        tenantId: options.tenantId || options.context?.tenantId,
        traceId: options.context?.traceId,
      });
    }
    return this.queue.enqueue(
      () => this.execute(operation, providerName, data, options),
      {
        id: options.jobId,
        priority: options.priority,
        delayMs: options.delayMs,
        timeoutMs: options.jobTimeoutMs || options.timeoutMs,
        signal: options.signal,
        payload: { operation, providerName, data },
      },
    );
  }

  asyncProcessPayment(providerName, data, options = {}) {
    return this.queueOperation('payments.create', providerName, data, legacyOptions(options));
  }
  asyncCreateInvoice(providerName, data, options = {}) {
    return this.queueOperation('invoices.create', providerName, data, legacyOptions(options));
  }
  asyncBillCustomer(providerName, data, options = {}) {
    return this.queueOperation('customers.create', providerName, data, legacyOptions(options));
  }

  async handleQueuedMessage(message) {
    if (message?.kind === 'payment.operation') {
      return this.execute(message.operation, message.provider, message.data, message.options || {});
    }
    if (message?.kind === 'payment.webhook') {
      return this.webhooks.process(message.provider, message.eventId, message.tenantId || null);
    }
    throw new PaymentConfigurationError(`Unsupported payment queue message [${message?.kind || 'unknown'}].`, {
      code: 'PAYMENT_QUEUE_MESSAGE_UNSUPPORTED',
    });
  }

  getCachedCustomer(id, fetcher, ttlMs = 60_000) {
    if (typeof fetcher !== 'function') return Promise.reject(new TypeError('Customer cache fetcher must be a function.'));
    const key = `customer:${id}`;
    const cached = this.cache.get(key);
    if (cached !== null) return Promise.resolve(cached);
    if (this.customerFetches.has(key)) return this.customerFetches.get(key);
    const pending = Promise.resolve().then(fetcher).then((value) => {
      this.cache.set(key, value, ttlMs);
      return value;
    }).finally(() => this.customerFetches.delete(key));
    this.customerFetches.set(key, pending);
    return pending;
  }

  on(name, listener, options) { return this.events.on(name, listener, options); }
  once(name, listener, options) { return this.events.once(name, listener, options); }
  off(name, listener) { return this.events.off(name, listener); }
  runWithContext(context, callback, ...args) { return this.context.run(context, callback, ...args); }
  currentContext() { return this.context.current(); }

  webhook(providerName, rawBody, headers = {}, options = {}) {
    return this.webhooks.ingest(providerName, rawBody, headers, options);
  }

  async flushOutbox(limit = 100) {
    return this.outboxDispatcher?.flush?.(limit) || [];
  }

  async doctor() {
    const configuration = this.configuration.diagnose();
    const providerHealth = await this.providers.health();
    const issues = [...configuration.issues];
    const warnings = [...configuration.warnings];
    const names = this.providers.names();
    if (!names.length) issues.push({ code: 'NO_PROVIDERS_REGISTERED', message: 'No payment provider is registered.' });
    if (names.length && !this.providers.has(this.defaultProvider())) {
      issues.push({ code: 'DEFAULT_PROVIDER_NOT_REGISTERED', message: `Default provider [${this.defaultProvider()}] is not registered.` });
    }
    const health = await this.healthService.snapshot();
    return {
      ok: issues.length === 0 && health.ok !== false,
      profile: this.profile.name,
      environment: this.configuration.get('environment'),
      defaultProvider: this.defaultProvider(),
      providers: providerHealth,
      stores: this.reports.snapshot(),
      queue: this.queue.snapshot?.() || null,
      outboxDispatcher: this.outboxDispatcher?.snapshot?.() || null,
      transport: this.transport.snapshot?.() || null,
      circuits: this.circuits.snapshot?.() || null,
      health,
      issues,
      warnings,
    };
  }

  async health() {
    const snapshot = await this.healthService.snapshot();
    return { ...snapshot, profile: this.profile.name };
  }

  snapshot() {
    return {
      profile: this.profile.name,
      providers: this.providers.list(),
      queue: this.queue.snapshot?.() || null,
      outboxDispatcher: this.outboxDispatcher?.snapshot?.() || null,
      cache: this.cache.snapshot?.() || null,
      transport: this.transport.snapshot?.() || null,
      circuits: this.circuits.snapshot?.() || null,
      metrics: this.metrics.snapshot?.() || null,
      stores: this.reports.snapshot(),
      webhooks: this.webhooks.snapshot?.() || null,
      audit: this.audit.snapshot?.() || null,
      closed: this.closed,
    };
  }

  prometheus() { return this.metrics.prometheus(); }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    const timeoutMs = options.timeoutMs || 30_000;
    await this.outboxDispatcher?.close?.({
      flush: options.flushOutbox !== false,
      limit: options.outboxLimit || 1_000,
    }).catch((error) => {
      if (options.force !== true) throw error;
    });
    await this.queue.close?.({
      timeoutMs,
      drain: options.abortPending !== true,
      abortPending: options.abortPending === true,
    }).catch((error) => {
      if (options.force !== true) throw error;
    });
    await Promise.allSettled([
      this.bulkhead.close?.({ rejectPending: options.abortPending === true, drain: options.abortPending !== true }),
      this.providers.close?.(),
      this.transport.close?.(),
    ]);
    this.context.disable?.();
  }

  static fake(options = {}) {
    const provider = options.provider || new FakePaymentProvider(options);
    const name = provider.name || 'fake';
    const supplied = options.config && typeof options.config === 'object' ? options.config : {};
    return new PaymentManager({
      ...supplied,
      profile: options.profile || supplied.profile || 'strict',
      default: supplied.default || name,
      providers: {
        ...(supplied.providers || {}),
        [name]: { ...(supplied.providers?.[name] || {}), enabled: true },
      },
    }, {
      ...options,
      providers: { ...(options.providers || {}), [name]: provider },
    });
  }

  #registerBuiltIns(options) {
    const stripeConfig = this.configuration.provider('stripe');
    if (stripeConfig && stripeConfig.enabled !== false) {
      this.providers.register('stripe', new StripeProvider(stripeConfig, {
        transport: options.stripeTransport || this.transport,
        redactor: this.redactor,
        metrics: this.metrics,
        clock: options.clock,
      }), {
        source: 'built-in',
        version: '2',
        capabilities: StripeProvider.capabilities,
        replace: this.providers.has('stripe'),
      });
    }

    const fakeConfig = this.configuration.provider('fake');
    if (fakeConfig?.enabled === true && !this.providers.has('fake')) {
      this.providers.register('fake', new FakePaymentProvider(fakeConfig), {
        source: 'built-in-testing',
        capabilities: FakePaymentProvider.capabilities,
      });
    }

    for (const [name, value] of Object.entries(options.providers || {})) {
      const provider = instantiateInjectedProvider(value, {
        manager: this,
        config: this.configuration.provider(name) || {},
        transport: this.transport,
        profile: this.profile,
      });
      this.providers.register(name, provider, { source: 'injected', replace: true });
    }
  }

  #assertOpen() {
    if (this.closed) throw new PaymentConfigurationError('PaymentManager is closed.', { code: 'PAYMENT_MANAGER_CLOSED' });
  }
}

function createStores(configuration, options) {
  const database = options.database || options.rawmongo || null;
  const redis = options.redis || null;
  const drivers = configuration.get('stores', {});
  const collections = options.rawmongoCollections || {};
  const memoryOptions = options.memoryStores || {};

  const needsDatabase = ['payment', 'ledger', 'webhooks', 'outbox']
    .some((name) => String(drivers[name] || 'memory') === 'rawmongo')
    || String(drivers.idempotency || 'memory') === 'rawmongo';
  if (needsDatabase && !database) {
    throw new PaymentConfigurationError('RawMongo is required by the configured payment stores.', {
      code: 'PAYMENT_RAWMONGO_REQUIRED',
      details: { stores: drivers },
    });
  }
  if (String(drivers.idempotency || 'memory') === 'redis' && !redis) {
    throw new PaymentConfigurationError('RawNode Redis is required by the configured payment idempotency store.', {
      code: 'PAYMENT_REDIS_REQUIRED',
      details: { store: 'idempotency' },
    });
  }

  const paymentStore = drivers.payment === 'rawmongo'
    ? new RawMongoPaymentStore(database, { collection: collections.payment || collections.transactions || 'payment_transactions' })
    : new MemoryPaymentStore(memoryOptions.payments || memoryOptions);
  const attemptStore = drivers.payment === 'rawmongo'
    ? new RawMongoPaymentAttemptStore(database, { collection: collections.attempts || 'payment_attempts' })
    : new MemoryPaymentAttemptStore(memoryOptions.attempts || memoryOptions);
  const ledgerStore = drivers.ledger === 'rawmongo'
    ? new RawMongoLedgerStore(database, { collection: collections.ledger || 'payment_ledger' })
    : new MemoryLedgerStore(memoryOptions.ledger || memoryOptions);
  const webhookInbox = drivers.webhooks === 'rawmongo'
    ? new RawMongoWebhookInboxStore(database, { collection: collections.webhooks || 'payment_webhook_inbox' })
    : new MemoryWebhookInboxStore(memoryOptions.webhooks || memoryOptions);
  const outbox = drivers.outbox === 'rawmongo'
    ? new RawMongoOutboxStore(database, { collection: collections.outbox || 'payment_outbox' })
    : new MemoryOutboxStore(memoryOptions.outbox || memoryOptions);

  let idempotencyStore;
  if (drivers.idempotency === 'redis') {
    idempotencyStore = new RedisIdempotencyStore(redis, options.redisIdempotency || {});
  } else if (drivers.idempotency === 'rawmongo') {
    idempotencyStore = new RawMongoIdempotencyStore(database, {
      collection: collections.idempotency || 'payment_idempotency',
      ...(options.rawmongoIdempotency || {}),
    });
  } else {
    idempotencyStore = new MemoryIdempotencyStore(configuration.get('idempotency'));
  }

  return { paymentStore, attemptStore, ledgerStore, webhookInbox, outbox, idempotencyStore };
}

function createPaymentQueue(configuration, options, metrics) {
  const config = configuration.get('queue', {});
  const driver = String(config.driver || 'memory').toLowerCase();
  if ((driver === 'redis' || driver === 'redis-stream') && options.redis) {
    return new RedisStreamPaymentQueue(options.redis, config);
  }
  if ((driver === 'redis' || driver === 'redis-stream') && configuration.profile.durableStoresRequired) {
    throw new PaymentConfigurationError('A Redis client is required for the configured durable payment queue.', {
      code: 'PAYMENT_QUEUE_REDIS_REQUIRED',
    });
  }
  return new MemoryPaymentQueue({ ...config, metrics });
}

function createKeyring(configuration) {
  const key = configuration.get('security.encryptionKey');
  if (!key) return null;
  return new EncryptionKeyring({
    key,
    keyId: configuration.get('security.encryptionKeyId'),
    strict: configuration.profile.strictSecrets,
  });
}

function instantiateInjectedProvider(value, context) {
  if (typeof value !== 'function') return value;
  try { return new value(context.config, context); }
  catch { return value(context); }
}

function shouldReturnRaw(options = {}) {
  if (options.normalized === true || options.raw === false || options.rawResult === false) return false;
  return options.raw === true || options.rawResult === true || options.normalized === false;
}

function legacyOptions(options = {}) {
  if (options.normalized === true || options.raw === false || options.rawResult === false) return options;
  return { ...options, rawResult: true };
}

function durableExecutionOptions(options = {}) {
  return {
    tenantId: options.tenantId,
    actorId: options.actorId,
    context: options.context,
    metadata: options.metadata,
    operationId: options.operationId,
    idempotencyKey: options.idempotencyKey,
    idempotencyTtlMs: options.idempotencyTtlMs,
    requireIdempotency: options.requireIdempotency,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    allowAmbiguousRetry: options.allowAmbiguousRetry,
    rawResult: options.rawResult,
    normalized: options.normalized,
  };
}

function nullLogger() {
  return { debug() {}, info() {}, warn() {}, error() {} };
}

export default PaymentManager;
