'use strict';

import { EventEmitter } from 'node:events';
import { MicroserviceConfiguration } from '../configuration/MicroserviceConfiguration.js';
import { ContractRegistry } from '../contracts/ContractRegistry.js';
import { ServiceDefinition } from '../contracts/ServiceDefinition.js';
import { ContractCompatibilityAnalyzer } from '../contracts/ContractCompatibilityAnalyzer.js';
import { SemanticProfileEnforcer } from '../compatibility/SemanticProfileEnforcer.js';
import { MemoryServiceRegistry } from '../registry/MemoryServiceRegistry.js';
import { StaticServiceRegistry } from '../registry/StaticServiceRegistry.js';
import { RedisLeaseRegistry } from '../registry/RedisLeaseRegistry.js';
import { CompositeServiceRegistry } from '../registry/CompositeServiceRegistry.js';
import { ServiceDiscovery } from '../discovery/ServiceDiscovery.js';
import { ServiceDefinitionLoader } from '../discovery/ServiceDefinitionLoader.js';
import { EndpointSelector } from '../balancing/EndpointSelector.js';
import { ResilienceManager } from '../resilience/ResilienceManager.js';
import { TransportRegistry } from '../transport/TransportRegistry.js';
import { LocalTransportAdapter } from '../transport/LocalTransportAdapter.js';
import { HttpTransportAdapter } from '../transport/HttpTransportAdapter.js';
import { RawNodeProtocolTransportAdapter } from '../transport/RawNodeProtocolTransportAdapter.js';
import { EventTransportAdapter } from '../transport/EventTransportAdapter.js';
import { ServiceDispatcher } from '../server/ServiceDispatcher.js';
import { HttpServiceBridge } from '../server/HttpServiceBridge.js';
import { ProtocolServiceBridge } from '../server/ProtocolServiceBridge.js';
import { ServiceClientFactory } from '../client/ServiceClientFactory.js';
import { ServiceHost } from '../host/ServiceHost.js';
import { MemoryIdempotencyStore } from '../idempotency/MemoryIdempotencyStore.js';
import { RedisIdempotencyStore } from '../idempotency/RedisIdempotencyStore.js';
import { RawMongoIdempotencyStore } from '../idempotency/RawMongoIdempotencyStore.js';
import { MemoryInbox } from '../durable/Inbox.js';
import { RedisInbox } from '../durable/RedisInbox.js';
import { RawMongoInbox } from '../durable/RawMongoInbox.js';
import { MemoryDeadLetterStore } from '../durable/DeadLetterStore.js';
import { RawMongoDeadLetterStore } from '../durable/RawMongoDeadLetterStore.js';
import { RedisDeadLetterStore } from '../durable/RedisDeadLetterStore.js';
import { ServiceTrustStore } from '../security/ServiceTrustStore.js';
import { EnvelopeSigner } from '../security/EnvelopeSigner.js';
import { MicroserviceMetrics } from '../observability/MicroserviceMetrics.js';
import { FlightRecorder } from '../observability/FlightRecorder.js';
import { MemoryWorkflowStore } from '../workflow/MemoryWorkflowStore.js';
import { RawMongoWorkflowStore } from '../workflow/RawMongoWorkflowStore.js';
import { RedisWorkflowStore } from '../workflow/RedisWorkflowStore.js';
import { WorkflowEngine } from '../workflow/WorkflowEngine.js';
import { MicroserviceManifestCompiler } from '../manifest/MicroserviceManifestCompiler.js';
import { MicroserviceManifestManager } from '../manifest/MicroserviceManifestManager.js';
import { TopologyAnalyzer } from '../operations/TopologyAnalyzer.js';
import { MicroserviceDoctor } from '../operations/MicroserviceDoctor.js';
import { MicroserviceStudioManager } from '../studio/MicroserviceStudioManager.js';
import { MicroserviceConfigurationError } from '../errors/MicroserviceError.js';
import { deepMerge, safeResolve, withTimeout, errorRecord } from '../support/safe.js';

const STATES = Object.freeze({
  CREATED: 'created', PREPARING: 'preparing', PREPARED: 'prepared', STARTING: 'starting',
  READY: 'ready', DRAINING: 'draining', CLOSING: 'closing', CLOSED: 'closed', FAILED: 'failed',
});

/**
 * RawNode Microservice Fabric composition root.
 *
 * Construction and prepare() are side-effect free with respect to listeners,
 * leases, polling loops, durable consumers, and timers. start() is the explicit
 * boundary that activates registration leases and background work.
 */
export class MicroserviceManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.app = options.app || null;
    this.root = options.root || this.app?.rootPath || this.app?.basePath || process.cwd();
    this.logger = options.logger || safeResolve(this.app, 'logger') || console;
    this.events = options.events || safeResolve(this.app, 'events');
    this.redis = options.redis || resolveFirst(this.app, ['redis.microservice', 'redis', 'redis.client']);
    this.database = options.database || resolveFirst(this.app, ['database', 'rawmongo', 'mongo', 'db']);
    this.validator = options.validator || resolveFirst(this.app, ['validator.manager', 'validator']);
    this.security = options.security || resolveFirst(this.app, ['security', 'security.manager']);
    this.gate = options.gate || resolveFirst(this.app, ['gate', 'access']) || safeResolve(this.app, 'auth')?.gate?.();
    this.configuration = options.configuration instanceof MicroserviceConfiguration
      ? options.configuration
      : new MicroserviceConfiguration(options.configuration || options.config || {});

    this.state = STATES.CREATED;
    this.prepared = false;
    this.started = false;
    this.closed = false;
    this.lastError = null;
    this._preparePromise = null;
    this._startPromise = null;
    this._closePromise = null;
    this._eventConsumers = [];

    const config = this.configuration;
    this.contracts = options.contracts || new ContractRegistry(config.get('contracts'));
    this.compatibility = options.compatibility || new ContractCompatibilityAnalyzer();
    this.enforcer = options.enforcer || new SemanticProfileEnforcer(config.profile, {
      versionPolicy: config.get('contracts.compatibility', 'major'),
    });
    this.metrics = options.metrics || new MicroserviceMetrics(config.get('observability'));
    this.recorder = options.recorder || new FlightRecorder(config.get('observability'));
    this.registry = options.registry || this.createRegistry();
    this.discovery = options.discovery || new ServiceDiscovery(this.registry, {
      ...config.get('discovery'),
      failClosed: config.profile.failClosedDiscovery,
      includeDegraded: config.profile.advertiseDegradedInstances,
      requireServiceVersion: config.profile.requireServiceVersion,
      requireContractHash: config.profile.requireContractHash,
      versionPolicy: config.get('contracts.compatibility', 'major'),
    });
    this.selector = options.selector || new EndpointSelector({
      strategy: config.get('clients.balancer'),
      localFirst: config.get('clients.localFirst'),
      healthEjectionMs: config.get('clients.healthEjectionMs'),
      maxEndpoints: config.get('clients.maxEndpoints'),
      allowEjectedFallback: !config.profile.failClosedDiscovery,
    });
    this.resilience = options.resilience || new ResilienceManager({
      retry: config.get('retry'), circuit: config.get('circuit'), bulkhead: config.get('bulkhead'),
    });
    this.trust = options.trust || new ServiceTrustStore(buildTrust(config.get('security')), { minimumBytes: config.get('security.minimumKeyBytes') });
    this.signer = options.signer || createSigner(config, this.trust);
    this.idempotency = options.idempotency ?? this.createIdempotencyStore();
    this.inbox = options.inbox ?? this.createInbox();
    this.deadLetters = options.deadLetters ?? this.createDeadLetterStore();
    this.dispatcher = options.dispatcher || new ServiceDispatcher({
      contracts: this.contracts,
      validator: this.validator,
      security: this.security,
      gate: this.gate,
      signer: this.signer,
      enforcer: this.enforcer,
      profile: config.profile,
      idempotency: this.idempotency,
      inbox: this.inbox,
      metrics: this.metrics,
      recorder: this.recorder,
      events: this.events,
      container: this.app?.container || this.app,
      maxMiddlewareDepth: config.get('operations.maxMiddlewareDepth'),
      maxResponseBytes: config.get('operations.maxResponseBytes'),
      maxPayloadBytes: config.get('operations.maxPayloadBytes'),
      maxMetadataBytes: config.get('operations.maxMetadataBytes'),
      requireSignatures: config.get('security.requireSignatures'),
      failClosedSecurity: config.profile.failClosedSecurity,
      failClosedAuthorization: config.get('security.failClosedAuthorization'),
      requireIdempotencyForCommands: config.get('idempotency.requiredForCommands'),
      strictContracts: config.profile.strictContracts,
      requireServiceVersion: config.profile.requireServiceVersion,
      requireContractHash: config.profile.requireContractHash,
      requireDeadlines: config.profile.requireDeadlines,
      versionPolicy: config.get('contracts.compatibility', 'major'),
    });
    this.transports = options.transports || new TransportRegistry();
    this.registerBuiltInTransports(options);
    this.clientFactory = options.clientFactory || new ServiceClientFactory({
      contracts: this.contracts,
      discovery: this.discovery,
      transports: this.transports,
      selector: this.selector,
      resilience: this.resilience,
      signer: this.signer,
      metrics: this.metrics,
      recorder: this.recorder,
      profile: config.profile,
      enforcer: this.enforcer,
      defaults: {
        timeoutMs: config.get('operations.timeoutMs'),
        preferLocal: config.get('preferLocal'),
        allowEjectedFallback: !config.profile.failClosedDiscovery,
      },
      sourceService: config.get('application'),
    });
    this.workflowStore = options.workflowStore || this.createWorkflowStore();
    this.workflows = options.workflows || new WorkflowEngine({
      store: this.workflowStore,
      clientFactory: this.clientFactory,
      events: this.events,
      metrics: this.metrics,
      maxConcurrent: config.get('workflows.maxConcurrent'),
      retentionMs: config.get('workflows.retentionMs'),
      leaseTtlMs: config.get('workflows.leaseTtlMs'),
      renewEveryMs: config.get('workflows.renewEveryMs'),
      closeTimeoutMs: config.get('workflows.closeTimeoutMs'),
      recovery: config.get('workflows.recovery'),
      owner: config.get('instanceId') ? `${config.get('instanceId')}:workflow` : undefined,
    });
    this.httpBridge = options.httpBridge || new HttpServiceBridge({
      dispatcher: this.dispatcher,
      contracts: this.contracts,
      manager: this,
      path: config.get('http.path'),
      healthPath: config.get('http.healthPath'),
      manifestPath: config.get('http.manifestPath'),
      maxPayloadBytes: config.get('operations.maxPayloadBytes'),
      exposeInternalRoutes: config.get('http.exposeInternalRoutes'),
    });
    this.protocolBridge = options.protocolBridge || new ProtocolServiceBridge({
      dispatcher: this.dispatcher,
      contracts: this.contracts,
    });
    this.host = options.host || new ServiceHost({
      contracts: this.contracts,
      dispatcher: this.dispatcher,
      registry: this.registry,
      configuration: this.configuration,
      httpBridge: this.httpBridge,
      protocolBridge: this.protocolBridge,
      events: this.events,
      instanceId: config.get('instanceId'),
    });
    this.loader = options.loader || new ServiceDefinitionLoader({
      root: this.root,
      enforceRoot: this.configuration.profile.enforceRoot !== false,
      maxFiles: this.configuration.get('contracts.maxServices'),
    });
    this.manifestCompiler = options.manifestCompiler || new MicroserviceManifestCompiler({ manager: this });
    this.manifests = options.manifests || new MicroserviceManifestManager({
      root: this.root,
      compiler: this.manifestCompiler,
      maxBytes: config.get('contracts.maxManifestBytes'),
    });
    this.topologyAnalyzer = options.topologyAnalyzer || new TopologyAnalyzer({ manager: this });
    this.doctorRuntime = options.doctor || new MicroserviceDoctor({ manager: this });
    this.studio = options.studio || new MicroserviceStudioManager({ manager: this });
  }

  createRegistry() {
    const config = this.configuration;
    const driver = config.get('discovery.driver');
    const memory = () => new MemoryServiceRegistry({
      leaseTtlMs: config.get('discovery.leaseTtlMs'),
      maxServices: config.get('contracts.maxServices'),
      maxInstances: config.get('clients.maxEndpoints'),
    });
    const staticRegistry = () => new StaticServiceRegistry(config.get('discovery.static', {}));
    const redisRegistry = () => {
      if (!this.redis) {
        if (config.get('discovery.required')) throw new MicroserviceConfigurationError('Redis discovery is required but no RawNode Redis client is available.', { code: 'MICROSERVICE_REDIS_REQUIRED' });
        return memory();
      }
      return new RedisLeaseRegistry(this.redis, {
        prefix: config.get('discovery.prefix'),
        namespace: config.get('namespace'),
        leaseTtlMs: config.get('discovery.leaseTtlMs'),
      });
    };
    if (this.configuration.profile.requireDistributedRegistry && driver !== 'redis' && !(driver === 'composite' && this.redis)) {
      throw new MicroserviceConfigurationError(
        'The active profile requires distributed service discovery.',
        { code: 'MICROSERVICE_DISTRIBUTED_REGISTRY_REQUIRED', details: { driver } },
      );
    }
    if (driver === 'static') return staticRegistry();
    if (driver === 'redis') return redisRegistry();
    if (driver === 'composite') return new CompositeServiceRegistry([
      memory(), staticRegistry(), ...(this.redis ? [redisRegistry()] : []),
    ]);
    return memory();
  }

  createIdempotencyStore() {
    const config = this.configuration.get('idempotency');
    if (config.enabled === false) {
      if (this.configuration.profile.requireDurableIdempotency) throw new MicroserviceConfigurationError('The active profile requires distributed idempotency storage.', { code: 'MICROSERVICE_DURABLE_IDEMPOTENCY_REQUIRED' });
      return null;
    }
    if (config.driver === 'redis') {
      if (!this.redis) throw new MicroserviceConfigurationError('Redis idempotency is configured but Redis is unavailable.', { code: 'MICROSERVICE_IDEMPOTENCY_REDIS_REQUIRED' });
      return new RedisIdempotencyStore(this.redis, config);
    }
    if (config.driver === 'rawmongo') {
      if (!this.database) throw new MicroserviceConfigurationError('RawMongo idempotency is configured but the database is unavailable.', { code: 'MICROSERVICE_IDEMPOTENCY_DATABASE_REQUIRED' });
      return new RawMongoIdempotencyStore(this.database, config);
    }
    if (this.configuration.profile.requireDurableIdempotency) throw new MicroserviceConfigurationError('The active profile rejects process-local idempotency storage.', { code: 'MICROSERVICE_DURABLE_IDEMPOTENCY_REQUIRED' });
    return new MemoryIdempotencyStore(config);
  }

  createInbox() {
    const config = this.configuration.get('inbox');
    if (config.enabled === false) {
      if (this.configuration.profile.requireDurableInbox) throw new MicroserviceConfigurationError('The active profile requires a durable inbox.', { code: 'MICROSERVICE_DURABLE_INBOX_REQUIRED' });
      return null;
    }
    if (config.driver === 'redis') {
      if (!this.redis) throw new MicroserviceConfigurationError('Redis inbox is configured but Redis is unavailable.', { code: 'MICROSERVICE_INBOX_REDIS_REQUIRED' });
      return new RedisInbox(this.redis, config);
    }
    if (config.driver === 'rawmongo') {
      if (!this.database) throw new MicroserviceConfigurationError('RawMongo inbox is configured but the database is unavailable.', { code: 'MICROSERVICE_INBOX_DATABASE_REQUIRED' });
      return new RawMongoInbox(this.database, config);
    }
    if (this.configuration.profile.requireDurableInbox) throw new MicroserviceConfigurationError('The active profile rejects a process-local message inbox.', { code: 'MICROSERVICE_DURABLE_INBOX_REQUIRED' });
    return new MemoryInbox(config);
  }

  createDeadLetterStore() {
    const config = this.configuration.get('deadLetters');
    if (config.enabled === false) {
      if (this.configuration.profile.requireDurableDeadLetters) throw new MicroserviceConfigurationError('The active profile requires durable dead-letter storage.', { code: 'MICROSERVICE_DURABLE_DEAD_LETTERS_REQUIRED' });
      return new MemoryDeadLetterStore({ maxEntries: 1 });
    }
    if (config.driver === 'rawmongo') {
      if (!this.database) throw new MicroserviceConfigurationError('RawMongo dead-letter storage is configured but the database is unavailable.', { code: 'MICROSERVICE_DEAD_LETTER_DATABASE_REQUIRED' });
      return new RawMongoDeadLetterStore(this.database, config);
    }
    if (config.driver === 'redis') {
      if (!this.redis) throw new MicroserviceConfigurationError('Redis dead-letter storage is configured but Redis is unavailable.', { code: 'MICROSERVICE_DEAD_LETTER_REDIS_REQUIRED' });
      return new RedisDeadLetterStore(this.redis, config);
    }
    if (this.configuration.profile.requireDurableDeadLetters) throw new MicroserviceConfigurationError('The active profile rejects process-local dead-letter storage.', { code: 'MICROSERVICE_DURABLE_DEAD_LETTERS_REQUIRED' });
    return new MemoryDeadLetterStore(config);
  }

  createWorkflowStore() {
    const config = this.configuration.get('workflows');
    if (config.driver === 'rawmongo') {
      if (!this.database) throw new MicroserviceConfigurationError('RawMongo workflow storage is configured but the database is unavailable.', { code: 'MICROSERVICE_WORKFLOW_DATABASE_REQUIRED' });
      return new RawMongoWorkflowStore(this.database, config);
    }
    if (config.driver === 'redis') {
      if (!this.redis) throw new MicroserviceConfigurationError('Redis workflow storage is configured but Redis is unavailable.', { code: 'MICROSERVICE_WORKFLOW_REDIS_REQUIRED' });
      return new RedisWorkflowStore(this.redis, config);
    }
    if (config.enabled !== false && this.configuration.profile.requireDurableWorkflowStore) throw new MicroserviceConfigurationError('The active profile rejects process-local workflow storage.', { code: 'MICROSERVICE_DURABLE_WORKFLOW_STORE_REQUIRED' });
    return new MemoryWorkflowStore({
      retentionMs: config.retentionMs,
      maxEntries: config.maxEntries || 100_000,
    });
  }

  registerBuiltInTransports(options = {}) {
    const config = this.configuration;
    this.transports.register(new LocalTransportAdapter(this.dispatcher));
    if (config.get('http.enabled')) this.transports.register(new HttpTransportAdapter({
      path: config.get('http.path'),
      maxResponseBytes: config.get('operations.maxResponseBytes'),
      maxSockets: config.get('http.maxSockets'),
      keepAlive: config.get('http.keepAlive'),
    }));
    for (const name of ['tcp', 'ws', 'udp', 'unified']) this.transports.register(new RawNodeProtocolTransportAdapter(name, {
      app: this.app,
      clientFactory: options[`${name}ClientFactory`],
    }));
    if (config.get('events.enabled') && this.events) {
      const outbox = options.eventOutbox || resolveEventOutbox(
        this.app,
        this.events,
        this.database,
        config.get('events.outboxBinding'),
      );
      this.transports.register(new EventTransportAdapter(this.events, {
        prefix: config.get('events.prefix'),
        durable: config.get('events.durable'),
        outbox,
      }));
    }
  }

  registerService(definition, handlers = {}, options = {}) {
    if (this.contracts.frozen) throw new MicroserviceConfigurationError('Service contracts are frozen.', { code: 'MICROSERVICE_CONTRACTS_FROZEN' });
    const service = definition instanceof ServiceDefinition
      ? definition
      : new ServiceDefinition(definition.name || options.name, definition);
    return this.host.register(service, handlers, options);
  }

  service(name, definition = null, handlers = null, options = {}) {
    if (definition) return this.registerService({ ...definition, name }, handlers || definition.handlers || {}, options);
    return this.clientFactory.client(name, options);
  }

  client(name, options = {}) { return this.clientFactory.client(name, options); }
  call(service, operation, payload = null, options = {}) { return this.client(service, options).call(operation, payload, options); }
  query(service, operation, payload = null, options = {}) { return this.call(service, operation, payload, options); }
  command(service, operation, payload = null, options = {}) { return this.call(service, operation, payload, options); }
  emitEvent(service, operation, payload = null, options = {}) { return this.client(service, options).emit(operation, payload, options); }
  registerSaga(definition, options = {}) { return this.workflows.register(definition, options); }
  workflow(name, input = {}, options = {}) { return this.workflows.start(name, input, options); }
  middleware(...entries) { this.dispatcher.use(...entries); return this; }
  middlewareFor(service, ...entries) { this.dispatcher.useService(service, ...entries); return this; }
  middlewareForOperation(service, operation, ...entries) { this.dispatcher.useOperation(service, operation, ...entries); return this; }
  transport(adapter, options = {}) { return this.transports.register(adapter, options); }

  async prepare(options = {}) {
    if (this.prepared && options.refresh !== true) return this;
    if (this._preparePromise) return await this._preparePromise;
    this.state = STATES.PREPARING;
    this._preparePromise = (async () => {
      try {
        if (this.configuration.get('enabled') === false) { this.state = STATES.PREPARED; this.prepared = true; return this; }
        const loaded = await this.loader.load(this.configuration.get('definitionFiles'), {
          required: false,
          reload: options.refresh === true,
        });
        for (const entry of loaded.loaded || []) await this.consumeDefinitionModule(entry.module, entry.file, options);
        await this.attachRoutes(options);
        await this.attachEventConsumers(options);
        await this.transports.prepare({ manager: this, refresh: options.refresh === true });
        if (this.configuration.get('contracts.freeze')) this.contracts.freeze();
        if (this.configuration.profile.freezeContracts) this.transports.freeze();
        this.prepared = true;
        this.state = STATES.PREPARED;
        this.emitSafe('prepared', this.snapshot());
        return this;
      } catch (error) {
        this.lastError = error;
        this.state = STATES.FAILED;
        throw error;
      } finally { this._preparePromise = null; }
    })();
    return await this._preparePromise;
  }

  async consumeDefinitionModule(module, source, options = {}) {
    const values = new Set([module?.default, module?.services, module?.service, module?.workflows, module?.sagas, ...Object.values(module || {})]);
    for (const value of values) {
      if (!value) continue;
      if (typeof value === 'function') {
        if (isDefinitionClass(value)) continue;
        const result = await value(this, { app: this.app, source, options });
        if (result !== undefined && result !== value) await this.consumeDefinitionValue(result, source, options);
      } else await this.consumeDefinitionValue(value, source, options);
    }
  }

  async consumeDefinitionValue(value, source, options = {}) {
    if (!value) return;
    if (Array.isArray(value)) { for (const entry of value) await this.consumeDefinitionValue(entry, source, options); return; }
    if (value instanceof ServiceDefinition || value?.operations) {
      const definition = value.definition || value;
      const handlers = value.handlers || value.controller || definition.handlers || {};
      this.registerService(definition, await resolveHandlers(handlers, this.app), { replace: options.refresh === true, source });
      return;
    }
    if (value?.steps && value?.name) { this.registerSaga(value, { replace: options.refresh === true }); return; }
    if (value?.services || value?.workflows || value?.sagas) {
      await this.consumeDefinitionValue(value.services, source, options);
      await this.consumeDefinitionValue(value.workflows || value.sagas, source, options);
      return;
    }
    if (typeof value === 'object') {
      for (const [name, entry] of Object.entries(value)) {
        if (!entry || name === 'default') continue;
        if (entry.operations) await this.consumeDefinitionValue({ ...entry, name: entry.name || name }, source, options);
      }
    }
  }

  async attachRoutes(options = {}) {
    const httpRouter = options.httpRouter || resolveFirst(this.app, ['routes.http', 'http.router', 'router']);
    const tcpRouter = options.tcpRouter || resolveFirst(this.app, ['routes.tcp', 'tcp.router']);
    const wsRouter = options.wsRouter || resolveFirst(this.app, ['routes.ws', 'ws.router', 'websocket.router']);
    const udpRouter = options.udpRouter || resolveFirst(this.app, ['routes.udp', 'udp.router']);
    this.host.attach({ httpRouter, tcpRouter, wsRouter, udpRouter });
    return { http: !!httpRouter, tcp: !!tcpRouter, ws: !!wsRouter, udp: !!udpRouter };
  }

  async attachEventConsumers() {
    if (!this.events || this.configuration.get('events.enabled') === false || this._eventConsumers.length) return;
    const prefix = this.configuration.get('events.prefix', 'microservice');
    for (const service of this.contracts.list()) for (const operation of service.operations.values()) {
      if (!operation.transports.includes('events')) continue;
      const event = `${prefix}:${service.name}:${operation.name}`;
      const handler = async (payload, metadata = {}) => {
        const envelope = payload?.schema ? payload : {
          ...payload,
          service: service.name,
          serviceVersion: service.version,
          operation: operation.name,
          operationVersion: operation.version,
          kind: operation.kind,
          contractHash: service.contractHash,
          payload: payload?.payload ?? payload,
        };
        try { return await this.dispatcher.dispatch(envelope, { transport: 'events', metadata }); }
        catch (error) { await this.deadLetters?.add({ service: service.name, operation: operation.name, envelope, error }); throw error; }
      };
      const cleanup = subscribeEvent(this.events, event, handler);
      if (cleanup) this._eventConsumers.push(cleanup);
    }
  }

  async start(options = {}) {
    if (this.started && this.state === STATES.READY) return this;
    if (this._startPromise) return await this._startPromise;
    this._startPromise = (async () => {
      await this.prepare(options);
      if (this.configuration.get('enabled') === false) return this;
      this.state = STATES.STARTING;
      try {
        await this.host.start(options);
        this.workflows.activate?.();
        this.started = true;
        this.state = STATES.READY;
        this.metrics.gauge('runtime_ready', {}, 1);
        this.emitSafe('ready', this.health());
        return this;
      } catch (error) {
        this.lastError = error; this.state = STATES.FAILED; this.metrics.gauge('runtime_ready', {}, 0); throw error;
      } finally { this._startPromise = null; }
    })();
    return await this._startPromise;
  }

  async drain(options = {}) {
    if (this.state === STATES.DRAINING || this.closed) return this.health();
    this.state = STATES.DRAINING;
    const drain = await this.host.beginDrain(options);
    if (!drain?.ok) {
      this.lastError = Object.assign(new Error('Microservice drain timed out before active work completed.'), {
        code: 'MICROSERVICE_DRAIN_TIMEOUT',
        details: drain,
      });
    }
    this.metrics.gauge('runtime_ready', {}, 0);
    return { ...this.health(), drain };
  }

  async doctor(options = {}) { return await this.doctorRuntime.inspect(options); }
  async topology(options = {}) { return await this.topologyAnalyzer.analyze(options); }
  async manifest(options = {}) { return await this.manifests.build(options); }
  async verifyManifest(options = {}) { return await this.manifests.verify(options); }
  async replayDeadLetter(id, options = {}) {
    return await this.deadLetters.replay(id, async (record) => {
      const envelope = record.envelope;
      return { ok: true, value: await this.dispatcher.dispatch(envelope, { transport: 'replay', allowDuringDrain: options.allowDuringDrain === true }) };
    });
  }

  health() {
    const registry = this.registry.health?.() || null;
    const transports = this.transports.health();
    const host = this.host.health();
    const ok = !this.closed
      && this.state !== STATES.FAILED
      && registry?.ok !== false
      && transports.ok !== false
      && host.ok !== false;
    return {
      ok, live: !this.closed, ready: this.state === STATES.READY && host.ready && transports.ready !== false,
      state: this.state, profile: this.configuration.get('profile'), application: this.configuration.get('application'),
      namespace: this.configuration.get('namespace'), started: this.started, prepared: this.prepared,
      contracts: this.contracts.snapshot(), registry, discovery: this.discovery.health(), transports,
      host, workflows: this.workflows.snapshot(), idempotency: this.idempotency?.snapshot?.() || null,
      inbox: this.inbox?.snapshot?.() || null, deadLetters: this.deadLetters.snapshot(),
      metrics: this.metrics.snapshot(), error: errorRecord(this.lastError),
    };
  }
  readiness() { return this.health(); }
  liveness() { const health = this.health(); return { ...health, ready: undefined, ok: health.live }; }
  snapshot() {
    return {
      ...this.health(), configuration: this.configuration.snapshot(),
      selector: this.selector.snapshot(), resilience: this.resilience.snapshot(),
      recorder: this.recorder.snapshot(), loader: this.loader.snapshot(), signer: this.signer?.snapshot?.() || null,
      semanticPolicy: this.enforcer.snapshot(),
      clients: this.clientFactory.snapshot(), studio: this.studio.snapshot(),
    };
  }
  prometheus() { return this.metrics.prometheus(); }

  async close(options = {}) {
    if (this.closed) return this.health();
    if (this._closePromise) return await this._closePromise;
    this._closePromise = (async () => {
      this.state = STATES.CLOSING;
      const timeoutMs = Number(options.timeoutMs ?? this.configuration.get('shutdown.closeTimeoutMs', 10_000));
      const work = async () => {
        await this.drain(options).catch(() => {});
        for (const cleanup of this._eventConsumers.splice(0)) try { await cleanup?.(); } catch {}
        await this.host.close(options);
        await this.workflows.close({
          timeoutMs: this.configuration.get('workflows.closeTimeoutMs'),
        });
        await this.discovery.close();
        await this.transports.close();
        this.resilience.close();
        await this.idempotency?.close?.();
        await this.inbox?.close?.();
        await this.deadLetters?.close?.();
        await this.registry.close?.();
        this.metrics.close?.();
        this.closed = true; this.started = false; this.state = STATES.CLOSED;
        this.removeAllListeners();
        return this.health();
      };
      try { return await withTimeout(work, timeoutMs, { label: 'Microservice shutdown', code: 'MICROSERVICE_SHUTDOWN_TIMEOUT' }); }
      finally { this._closePromise = null; }
    })();
    return await this._closePromise;
  }

  emitSafe(name, payload) {
    try { this.emit(name, payload); } catch {}
    try { if (typeof this.events?.dispatch === 'function') this.events.dispatch(`microservice:${name}`, payload); else this.events?.emit?.(`microservice:${name}`, payload); } catch {}
  }
  async [Symbol.asyncDispose]() { await this.close(); }
}

function resolveFirst(app, keys) { for (const key of keys) { const value = safeResolve(app, key); if (value) return value; } return null; }
function resolveEventOutbox(app, events, database, binding = null) {
  const candidates = [
    binding ? safeResolve(app, binding) : null,
    resolveFirst(app, [
      'events.outbox',
      'event.outbox',
      'microservice.outbox',
      'rawmongo.outbox',
      'database.outbox',
      'outbox',
    ]),
    callMaybe(events, 'outbox'),
    events?.outbox,
    callMaybe(events?.manager, 'outbox'),
    callMaybe(events?.fabric?.(), 'outbox'),
    callMaybe(database, 'outbox'),
    database?.outbox,
  ];
  return candidates.find((value) => value && (
    typeof value.publish === 'function'
    || typeof value.add === 'function'
    || typeof value.enqueue === 'function'
    || typeof value.dispatchDurable === 'function'
  )) || null;
}
function callMaybe(target, method) {
  try { return typeof target?.[method] === 'function' ? target[method]() : null; }
  catch { return null; }
}
function buildTrust(security = {}) { const trust = deepMerge({}, security.trust || {}); if (security.key) trust[security.keyId || 'microservice-v1'] ||= { secret: security.key }; return trust; }
function createSigner(config, trust) {
  const security = config.get('security');
  const configured = Boolean(security.key || Object.keys(security.trust || {}).length);
  if (!configured) return null;
  return new EnvelopeSigner({ ...security, minimumKeyBytes: security.minimumKeyBytes, trust });
}
function isDefinitionClass(value) { return /^class\s/u.test(Function.prototype.toString.call(value)); }
async function resolveHandlers(value, app) { if (typeof value === 'string') return safeResolve(app, value) || value; if (typeof value === 'function' && isDefinitionClass(value)) { try { return app?.make?.(value) || app?.resolve?.(value) || new value(app); } catch { return new value(app); } } return value; }
function subscribeEvent(events, name, handler) {
  if (typeof events?.on === 'function') { const result = events.on(name, handler); return typeof result === 'function' ? result : () => events.off?.(name, handler); }
  if (typeof events?.listen === 'function') { const result = events.listen(name, handler); return typeof result === 'function' ? result : () => events.forget?.(name, handler); }
  return null;
}

export { STATES as MICROSERVICE_STATES };
export default MicroserviceManager;
