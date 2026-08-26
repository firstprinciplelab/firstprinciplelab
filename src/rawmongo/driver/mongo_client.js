'use strict';

import { EventEmitter } from 'node:events';
import { Db } from './db.js';
import { ClientSession } from './session.js';
import { ChangeStream } from './change_stream.js';
import { Model } from '../orm/model.js';
import { Mongo } from '../orm/mongo.js';
import { RawMongoMetrics } from '../observability/metrics.js';
import { rawMongoHealth } from '../observability/health.js';
import { getMongoContext, runMongoContext } from '../context.js';
import { normalizeMongoError, RawMongoConnectionError } from '../errors.js';
import { redactUri } from '../utils/redact.js';
import { normalizeRawMongoOptions } from '../config/profiles.js';
import { resolveMongoUri } from '../core/uri.js';
import { Topology } from '../topology/topology.js';
import { OperationExecutor } from '../operations/executor.js';
import { ServerSessionPool } from '../core/session-pool.js';
import { QueryCacheCoordinator } from '../orm/cache.js';
import { RawMongoExtensions } from '../extensions/registry.js';
import { MongoTlsPolicy, createMongoTlsPolicy } from '../core/tls-policy.js';
import { assertBinaryBsonCodec } from '../runtime/bson-runtime.js';
import { RawMongoResourceBudgets } from '../core/resource-budget.js';
import { CommandDescriptorRegistry } from '../core/command-descriptor.js';
import { RawMongoTracer } from '../observability/tracing.js';
import { RawMongoFlightRecorder } from '../observability/flight-recorder.js';
import { PostAcknowledgementCoordinator } from '../operations/post-ack.js';
import { RawMongoManager } from '../orm/connection-manager.js';

function safeEmit(emitter, event, payload) {
  try {
    if (event === 'error' && emitter.listenerCount('error') === 0) return emitter.emit('topologyError', payload);
    return emitter.emit(event, payload);
  } catch (error) {
    try {
      if (event !== 'observerError' && emitter.listenerCount('observerError') > 0) {
        emitter.emit('observerError', { event, error });
      }
    } catch {}
    return false;
  }
}

/** RawMongo client facade backed by the enterprise operation/topology kernel. */
export class MongoClient extends EventEmitter {
  constructor(url, options = {}) {
    super();
    this.url = url;
    this.rawOptions = options || {};
    this.options = normalizeRawMongoOptions(this.rawOptions);
    this.state = 'idle';
    this.s = {
      parsedUrl: null,
      parsedUri: null,
      hosts: [],
      pool: null,
      topology: null,
      connected: false,
      connectPromise: null,
      defaultDb: 'test',
    };

    const observability = this.options.observability && typeof this.options.observability === 'object'
      ? this.options.observability
      : {};
    this.metricsCollector = this.options.metricsCollector || new RawMongoMetrics({
      enabled: observability.metrics !== false,
      prefix: observability.prefix || 'rawmongo',
      maxInstruments: this.options.metricsMaxInstruments,
      maxSeries: this.options.metricsMaxSeries,
      maxSeriesPerInstrument: this.options.metricsMaxSeriesPerInstrument,
      maxLabels: this.options.metricsMaxLabels,
      maxLabelValueBytes: this.options.metricsMaxLabelValueBytes,
      cardinalityPolicy: this.options.metricsCardinalityPolicy,
    });
    this.commandDescriptors = this.rawOptions.commandDescriptorRegistry instanceof CommandDescriptorRegistry
      ? this.rawOptions.commandDescriptorRegistry
      : this.rawOptions.commandDescriptors instanceof CommandDescriptorRegistry
        ? this.rawOptions.commandDescriptors
        : new CommandDescriptorRegistry({
            profile: this.options.profile,
            unknownPolicy: this.rawOptions.unknownCommandPolicy,
            descriptors: this.rawOptions.commandDescriptors,
          });
    this.resourceBudgets = this.rawOptions.resourceBudgets instanceof RawMongoResourceBudgets
      ? this.rawOptions.resourceBudgets
      : new RawMongoResourceBudgets({
          name: this.rawOptions.resourceBudgetName || 'rawmongo-client',
          clientMemoryLimitBytes: this.options.clientMemoryLimitBytes,
          defaultChildLimitBytes: this.options.poolMemoryLimitBytes,
        });
    this.tracer = this.rawOptions.tracer instanceof RawMongoTracer
      ? this.rawOptions.tracer
      : new RawMongoTracer({
          enabled: this.options.tracingEnabled,
          maxFinished: this.options.tracingMaxFinished,
          exporters: this.rawOptions.traceExporters,
          sampler: this.rawOptions.traceSampler,
        });
    this.flightRecorder = this.rawOptions.flightRecorder instanceof RawMongoFlightRecorder
      ? this.rawOptions.flightRecorder
      : new RawMongoFlightRecorder({
          enabled: this.options.flightRecorderEnabled,
          maxItems: this.options.flightRecorderMaxItems,
          maxBytes: this.options.flightRecorderMaxBytes,
          redaction: this.rawOptions.flightRecorderRedaction,
        });
    this.postAcknowledgement = this.rawOptions.postAcknowledgement instanceof PostAcknowledgementCoordinator
      ? this.rawOptions.postAcknowledgement
      : new PostAcknowledgementCoordinator({
          policy: this.options.postCommitPolicy,
          events: this,
          metrics: this.metricsCollector,
          recorder: this.flightRecorder,
        });
    this._attachRuntimeOptions();

    this._redactCommands = observability.redact !== false && this.options.redactCommands !== false;
    this._redactFields = observability.redactFields || this.options.redactFields || undefined;
    this._slowCommandMS = Number(observability.slowMs ?? this.options.slowCommandMS ?? 50) || 50;
    this._commandMiddleware = [];
    this.extensions = this.options.extensions instanceof RawMongoExtensions
      ? this.options.extensions
      : new RawMongoExtensions(this.options.extensions || {});
    this._sessionPool = new ServerSessionPool(this);
    this.tlsPolicy = this.options.tlsPolicy instanceof MongoTlsPolicy ? this.options.tlsPolicy : null;
    this._activeSessions = new Set();
    this._openCursors = new Set();
    this._executor = null;
    this.queryCache = this.options.queryCache instanceof QueryCacheCoordinator
      ? this.options.queryCache
      : (this.options.queryCache || this.options.cache
        ? new QueryCacheCoordinator(this.options.queryCache || this.options.cache, this.options.cacheOptions || {})
        : null);
    this._ownsQueryCache = !!this.queryCache && !(this.rawOptions.queryCache instanceof QueryCacheCoordinator);
    this._globalModelBinding = this.rawOptions.globalModelBinding ?? this.options.profile === 'compat';
    this._closing = false;
    this._closePromise = null;
    this._closedAt = null;
    this._startupReport = null;
    this._installMetricsHooks();
  }

  _attachRuntimeOptions() {
    this.options.metricsCollector = this.metricsCollector;
    this.options.metrics = this.metricsCollector;
    this.options.commandDescriptorRegistry = this.commandDescriptors;
    this.options.commandDescriptors = this.commandDescriptors;
    this.options.resourceBudgets = this.resourceBudgets;
    this.options.tracer = this.tracer;
    this.options.flightRecorder = this.flightRecorder;
    this.options.postAcknowledgement = this.postAcknowledgement;
    return this.options;
  }


  _installMetricsHooks() {
    const events = [
      'cursorCreated','cursorInitialized','cursorGetMore','cursorClosed',
      'sessionStarted','sessionEnded','transactionStarted','transactionCommitted',
      'transactionAborted','transactionCommitFailed','commandRetry',
      'changeStreamResume','changeStreamResumeFailed','gridfsUploadCompleted',
      'gridfsDownloadCompleted','migrationCompleted','migrationFailed',
    ];
    for (const event of events) {
      this.on(event, (payload = {}) => this.metricsCollector?.recordEvent?.(event, payload));
    }
  }

  async connect() {
    const connectOptions = arguments[0] || {};
    if (this.s.connected && this.s.topology) return this;
    if (this.s.connectPromise) return this.s.connectPromise;
    if (this._closePromise && this.state !== 'closed') await this._closePromise;
    if (this.state === 'closed') {
      throw new RawMongoConnectionError('RawMongo client is terminally closed. Create a new client to reconnect.', {
        phase: 'connect',
        delivery: 'notAdmitted',
        code: 'RAWMONGO_CLIENT_CLOSED',
      });
    }

    this.state = 'connecting';
    this.s.connectPromise = (async () => {
      const startedAt = Date.now();
      try {
        assertBinaryBsonCodec();
        const parsedUri = await resolveMongoUri(this.url, { strict: this.options.strict });
        this.options = normalizeRawMongoOptions({ ...parsedUri.options, ...this.rawOptions });
        this._attachRuntimeOptions();
        this.s.parsedUri = parsedUri;
        const firstHost = parsedUri.hosts[0];
        try {
          const authority = firstHost?.socketPath
            ? encodeURIComponent(firstHost.socketPath)
            : firstHost?.address || '127.0.0.1:27017';
          this.s.parsedUrl = new URL(`mongodb://${authority}/${encodeURIComponent(parsedUri.dbName || 'test')}`);
        } catch { this.s.parsedUrl = null; }
        this.s.hosts = parsedUri.hosts.map(({ host, port, address }) => ({ host, port, address }));
        this.s.defaultDb = parsedUri.dbName || 'test';

        const auth = parsedUri.username
          ? {
              username: parsedUri.username,
              password: parsedUri.password,
              mechanism: parsedUri.options.authMechanism || this.options.authMechanism,
              authSource: parsedUri.options.authSource || this.options.authSource,
            }
          : this.options.auth || null;
        const tlsEnabled = this.options.tls ?? parsedUri.options.tls ?? parsedUri.isSrv;
        this.tlsPolicy = tlsEnabled
          ? createMongoTlsPolicy(
              this.options.tlsPolicy || this.options.tlsOptions || {
                rejectUnauthorized: this.options.rejectUnauthorized,
                servername: this.options.servername,
              },
              { profile: this.options.profile, allowInsecureTls: this.options.allowInsecureTls },
            )
          : null;
        const topologyOptions = {
          ...this.options,
          auth,
          authSource: parsedUri.options.authSource || this.options.authSource || this.s.defaultDb || 'admin',
          tls: tlsEnabled,
          tlsPolicy: this.tlsPolicy,
          metrics: this.metricsCollector,
          resourceBudgets: this.resourceBudgets,
          commandDescriptorRegistry: this.commandDescriptors,
        };
        this.s.topology = new Topology(parsedUri, topologyOptions);
        this._forwardTopologyEvents(this.s.topology);
        await this.s.topology.connect(connectOptions);
        this.s.pool = this.s.topology.servers.values().next().value?.pool || null;
        this.s.connected = true;
        this.state = 'ready';
        this._executor = new OperationExecutor(this, this.s.topology, {
          ...this.options,
          postAcknowledgement: this.postAcknowledgement,
        });

        if (this._globalModelBinding) {
          Model.setClient(this);
          Mongo.setClient(this, { dbName: this.s.defaultDb });
          Model._dbName = this.s.defaultDb;
          if (this.queryCache) Model.setCache(this.queryCache);
          Mongo.setDbName(this.s.defaultDb);
        }
        if (this.options.profile !== 'compat') {
          this.commandDescriptors.freeze();
          this.extensions.freeze();
          this.freezeCommandMiddleware();
        }
        this._startupReport = Object.freeze({
          ok: true,
          state: this.state,
          connectedAt: new Date().toISOString(),
          durationMS: Date.now() - startedAt,
          dbName: this.s.defaultDb,
          topologyType: this.s.topology.description?.type || 'Unknown',
          compatible: this.s.topology.description?.compatible !== false,
        });
        this.flightRecorder.record('clientConnected', this._startupReport);
        safeEmit(this, 'connected', {
          dbName: this.s.defaultDb,
          uri: redactUri(this.url),
          topology: this.s.topology.snapshot(),
          pool: this.s.pool?.snapshot?.() || null,
        });
        return this;
      } catch (error) {
        this.s.connected = false;
        this.state = 'failed';
        if (this.s.topology) await this.s.topology.close({ force: true }).catch(() => {});
        this.s.topology = null;
        this.s.pool = null;
        this._executor = null;
        const normalized = normalizeMongoError(error, { phase: error?.phase || 'connect', retryable: true });
        this._startupReport = Object.freeze({
          ok: false,
          state: this.state,
          failedAt: new Date().toISOString(),
          durationMS: Date.now() - startedAt,
          error: { name: normalized.name, code: normalized.code || null, message: normalized.message },
        });
        this.flightRecorder.record('clientConnectFailed', this._startupReport);
        throw normalized;
      }
    })();
    this.s.connectPromise.catch(() => {});
    try { return await this.s.connectPromise; }
    finally { this.s.connectPromise = null; }
  }


  _forwardTopologyEvents(topology) {
    for (const event of [
      'error','serverError','topologyOpening','topologyReady','topologyClosed','topologyDescriptionChanged',
      'topologyConfigurationChanged',
      'serverOpening','serverClosed','serverDescriptionChanged','serverHeartbeatSucceeded','serverHeartbeatFailed',
      'serverSelectionStarted','serverSelectionSucceeded','serverSelectionFailed',
      'connectionPoolCreated','connectionPoolReady','connectionPoolCleared','connectionPoolClosed',
      'connectionCreated','connectionReady','connectionClosed','connectionCheckedOut','connectionCheckedIn',
      'connectionCheckoutQueued','connectionBackpressure','connectionWriteQueued',
    ]) topology.on(event, (payload) => {
      this.metricsCollector?.recordEvent?.(event, payload || {});
      if (/Error|Failed|Cleared|Backpressure|Closed|DescriptionChanged|Selection/.test(event)) {
        this.flightRecorder?.record?.(`topology:${event}`, payload || {});
      }
      this._notifyTopologyObservers(event, payload);
      safeEmit(this, event, payload);
    });
  }

  _notifyTopologyObservers(event, payload) {
    for (const observer of this.extensions?.topologyObservers?.values?.() || []) {
      try {
        if (typeof observer === 'function') observer(event, payload, this);
        else if (typeof observer?.handle === 'function') observer.handle(event, payload, this);
        else if (typeof observer?.[event] === 'function') observer[event](payload, this);
      } catch (error) {
        safeEmit(this, 'extensionError', { registry: 'topologyObservers', event, error });
      }
    }
  }

  db(dbName, options = {}) {
    const name = dbName || this.s.defaultDb || 'test';
    return new Db(this, name, {
      ...(this.options.readPreference !== undefined ? { readPreference: this.options.readPreference } : {}),
      ...(this.options.readConcern !== undefined ? { readConcern: this.options.readConcern } : {}),
      ...(this.options.writeConcern !== undefined ? { writeConcern: this.options.writeConcern } : {}),
      ...options,
    });
  }

  startSession(options = {}) { return new ClientSession(this, { ...options, serverSession: this._sessionPool.acquire() }); }

  async withSession(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('withSession(callback, options) expects a function.');
    const session = this.startSession(options);
    try { return await runMongoContext({ ...(getMongoContext() || {}), session }, () => callback(session)); }
    finally { await session.endSession(); }
  }

  async withTransaction(callback, options = {}) { return this.withSession((session) => session.withTransaction(callback, options), options); }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.state === 'closed') return Promise.resolve(this.diagnostics());
    this._closing = true;
    this.state = 'draining';
    this._closePromise = (async () => {
      if (this.s.connectPromise) { try { await this.s.connectPromise; } catch {} }

      const cursors = Array.from(this._openCursors || []);
      await Promise.allSettled(cursors.map((cursor) => cursor.close?.({ reason: 'clientClose' })));

      const sessions = Array.from(this._activeSessions || []);
      await Promise.allSettled(sessions.map((session) => session.endSession({ command: false })));
      const sessionIds = this._sessionPool.close();
      if (sessionIds.length && this.s.connected && this._executor) {
        await this.executeCommand('admin', { endSessions: sessionIds }, {
          session: null,
          retry: false,
          timeoutMS: options.timeoutMS ?? 5_000,
        }).catch(() => {});
      }

      if (this.s.topology) {
        await this.s.topology.close({
          ...options,
          timeoutMS: options.timeoutMS ?? options.drainTimeoutMS ?? this.options.gracefulCloseTimeoutMS,
        });
      }
      this.s.topology = null;
      this.s.pool = null;
      this.s.connected = false;
      this.s.connectPromise = null;
      this._executor = null;
      if (this._ownsQueryCache) await this.queryCache?.close?.();
      const resources = this.resourceBudgets.close({ assertDrained: false });
      this._closedAt = new Date().toISOString();
      this.state = 'closed';
      const report = Object.freeze({
        state: this.state,
        closedAt: this._closedAt,
        cursors: cursors.length,
        sessions: sessions.length,
        resources,
      });
      this.flightRecorder.record('clientClosed', report);
      safeEmit(this, 'closed', report);
      return report;
    })().finally(() => {
      this._closing = false;
    });
    return this._closePromise;
  }


  setQueryCache(cache, options = {}) {
    this.queryCache = cache instanceof QueryCacheCoordinator ? cache : new QueryCacheCoordinator(cache, options);
    this._ownsQueryCache = !(cache instanceof QueryCacheCoordinator);
    Model.setCache(this.queryCache);
    return this;
  }

  useCacheStrategy(name, options = {}) {
    const strategy = this.extensions.cacheStrategies.require(name);
    const cache = typeof strategy === 'function'
      ? strategy({ client: this, options })
      : (typeof strategy?.create === 'function' ? strategy.create({ client: this, options }) : strategy);
    return this.setQueryCache(cache, options);
  }

  useCommandMiddleware(fn) {
    if (typeof fn !== 'function') throw new TypeError('useCommandMiddleware(fn) expects a function.');
    this._commandMiddleware.push(fn); return this;
  }
  removeCommandMiddleware(fn) { const index = this._commandMiddleware.indexOf(fn); if (index >= 0) this._commandMiddleware.splice(index, 1); return this; }
  freezeCommandMiddleware() { Object.freeze(this._commandMiddleware); return this; }

  registerExtension(kind, name, value, options = {}) {
    this.extensions.register(kind, name, value, options);
    return this;
  }

  freezeExtensions(kind = null) {
    this.extensions.freeze(kind);
    return this;
  }

  async executeCommand(dbName, command, options = {}) {
    if ((!this.s.connected || !this.s.topology) && this.s.connectPromise) await this.s.connectPromise;
    if (!this.s.connected || !this.s.topology || !this._executor) throw new RawMongoConnectionError('Client must be connected before running operations', { phase: 'operation', delivery: 'notAdmitted' });
    const ambient = getMongoContext() || {};
    const executionOptions = { ...(options || {}) };
    if (executionOptions.session === undefined && ambient.session) executionOptions.session = ambient.session;
    if (executionOptions.tenantId === undefined && ambient.tenantId !== undefined) executionOptions.tenantId = ambient.tenantId;
    if (executionOptions.requestId === undefined && ambient.requestId !== undefined) executionOptions.requestId = ambient.requestId;
    if (executionOptions.correlationId === undefined && ambient.correlationId !== undefined) executionOptions.correlationId = ambient.correlationId;
    if (executionOptions.traceId === undefined && ambient.traceId !== undefined) executionOptions.traceId = ambient.traceId;
    const context = { dbName, command, options: executionOptions, client: this };
    return this._runCommandMiddleware(context, () => this._executor.execute(dbName, command, executionOptions));
  }

  async _runCommandMiddleware(ctx, terminal) {
    const extensionMiddleware = this.extensions?.commandMiddleware?.values?.() || [];
    if (!this._commandMiddleware.length && !extensionMiddleware.length) return terminal();
    const stack = this._commandMiddleware.length
      ? [...this._commandMiddleware, ...extensionMiddleware]
      : extensionMiddleware;
    let index = -1;
    const dispatch = async (position) => {
      if (position <= index) throw new Error('Command middleware called next() multiple times.');
      index = position; const middleware = stack[position];
      return middleware ? middleware(ctx, () => dispatch(position + 1)) : terminal();
    };
    return dispatch(0);
  }

  async applyResultCodecs(result, context) {
    let output = result;
    for (const codec of this.extensions?.resultCodecs?.values?.() || []) {
      if (codec?.matches && !codec.matches(context, output)) continue;
      if (typeof codec === 'function') output = await codec(output, context);
      else if (typeof codec?.decode === 'function') output = await codec.decode(output, context);
      if (output === undefined) output = result;
    }
    return output;
  }

  /**
   * Rotate credentials in-place. Existing sockets are generation-staled and
   * future sockets authenticate with the new credentials; secrets are never
   * included in emitted payloads or diagnostics.
   */
  async rotateCredentials(credentials = {}, options = {}) {
    if (!credentials || typeof credentials !== 'object') {
      throw new TypeError('rotateCredentials(credentials) expects an object.');
    }
    const auth = {
      ...(this.options.auth || {}),
      ...credentials,
    };
    if (!auth.username && !['MONGODB-X509'].includes(String(auth.mechanism || '').toUpperCase())) {
      throw new TypeError('Rotated MongoDB credentials require a username.');
    }
    this.rawOptions = { ...this.rawOptions, auth };
    this.options = {
      ...this.options,
      auth,
      authSource: auth.authSource || auth.db || this.options.authSource,
      authMechanism: auth.mechanism || this.options.authMechanism,
    };
    this.s.topology?.updateConnectionOptions?.({
      auth,
      authSource: this.options.authSource,
      authMechanism: this.options.authMechanism,
    }, {
      clear: options.clear !== false,
      reason: 'credentialsRotated',
    });
    this.emit('credentialsRotated', {
      username: auth.username || null,
      authSource: this.options.authSource || null,
      mechanism: auth.mechanism || this.options.authMechanism || 'SCRAM-SHA-256',
      poolsCleared: options.clear !== false,
    });
    return this;
  }

  /** Rotate CA/certificate/key/SNI policy without replacing the client facade. */
  async rotateTlsContext(tlsOptions = {}, options = {}) {
    if (!tlsOptions || typeof tlsOptions !== 'object' || Array.isArray(tlsOptions)) {
      throw new TypeError('rotateTlsContext(tlsOptions) expects an object.');
    }
    const mergedTls = { ...(this.options.tlsOptions || {}), ...tlsOptions };
    this.tlsPolicy = createMongoTlsPolicy(mergedTls, {
      profile: this.options.profile,
      allowInsecureTls: options.allowInsecureTls ?? this.options.allowInsecureTls,
    });
    this.rawOptions = { ...this.rawOptions, tls: true, tlsOptions: mergedTls, tlsPolicy: this.tlsPolicy };
    this.options = { ...this.options, tls: true, tlsOptions: mergedTls, tlsPolicy: this.tlsPolicy };
    this.s.topology?.updateConnectionOptions?.({ tls: true, tlsOptions: mergedTls, tlsPolicy: this.tlsPolicy }, {
      clear: options.clear !== false,
      reason: 'tlsContextRotated',
    });
    this.emit('tlsContextRotated', {
      servername: mergedTls.servername || this.options.servername || null,
      rejectUnauthorized: mergedTls.rejectUnauthorized ?? this.options.rejectUnauthorized ?? true,
      poolsCleared: options.clear !== false,
    });
    return this;
  }

  async _executeCommandOnce(dbName, command, options = {}) {
    if (!this._executor) throw new RawMongoConnectionError('Client must be connected before running operations');
    return this._executor.execute(dbName, command, { ...options, retry: false, retries: 0 });
  }

  model(ModelClass, options = {}) {
    if (typeof ModelClass !== 'function') throw new TypeError('MongoClient.model(ModelClass) requires a model class.');
    const Scoped = options.connection && typeof ModelClass.onConnection === 'function'
      ? ModelClass.onConnection(options.connection, { manager: options.manager })
      : class extends ModelClass {};
    Scoped.setClient(this);
    if (options.database || ModelClass.database) Scoped.setDatabase(options.database || ModelClass.database);
    if (this.queryCache) Scoped.setCache(this.queryCache);
    return Scoped;
  }

  createManager(name = 'default', options = {}) {
    const manager = new RawMongoManager({
      defaultConnection: name,
      maxConnections: options.maxConnections,
    });
    manager.add(name, this, {
      owned: options.owned === true,
      database: options.database || this.s.defaultDb,
    });
    return manager;
  }

  registerCommandDescriptor(name, descriptor, options = {}) {
    this.commandDescriptors.register(name, descriptor, options);
    return this;
  }

  startup() { return this._startupReport; }
  flight(options = {}) { return this.flightRecorder.snapshot(options); }
  traces() { return this.tracer.snapshot(); }

  watch(pipeline = [], options = {}) { return new ChangeStream(this, pipeline, options); }
  metrics() {
    for (const server of this.s.topology?.servers?.values?.() || []) {
      this.metricsCollector?.recordPoolSnapshot?.(server.address, server.pool?.snapshot?.() || {});
    }
    this.metricsCollector?.gauge?.('open_cursors', this._openCursors.size);
    this.metricsCollector?.gauge?.('active_sessions', this._activeSessions.size);
    return this.metricsCollector.snapshot();
  }
  exportPrometheus() { return this.metricsCollector.prometheus(); }
  async health(options = {}) { return rawMongoHealth(this, options); }
  capabilities() { return this.s.topology?.capabilities?.() || Object.freeze({ topologyType: 'Unknown', sessions: false, transactions: false, retryableWrites: false, logicalSessionTimeoutMinutes: null }); }
  get topology() { return this.s.topology; }
  get connected() { return this.s.connected; }
  profile() { return this.options.profile; }
  runWithContext(context, callback) { return runMongoContext(context, callback); }

  diagnostics() {
    return {
      uri: redactUri(this.url),
      state: this.state,
      connected: this.s.connected,
      closedAt: this._closedAt,
      startup: this._startupReport,
      defaultDb: this.s.defaultDb,
      hosts: this.s.hosts,
      profile: this.options.profile,
      topology: this.s.topology?.snapshot?.() || null,
      pool: this.s.pool?.snapshot?.() || null,
      sessions: this._sessionPool.snapshot(),
      capabilities: this.capabilities(),
      metrics: this.metrics(),
      queryCache: this.queryCache?.snapshot?.() || null,
      resources: this.resourceBudgets?.snapshot?.() || null,
      commandDescriptors: this.commandDescriptors?.snapshot?.() || null,
      tracing: this.tracer?.snapshot?.() || null,
      flightRecorder: this.flightRecorder?.snapshot?.() || null,
      extensions: this.extensions?.snapshot?.() || null,
      tls: this.tlsPolicy?.snapshot?.() || { enabled: false },
      options: {
        retryReads: this.options.retryReads === true,
        retryWrites: this.options.retryWrites === true,
        redaction: this._redactCommands,
        slowCommandMS: this._slowCommandMS,
        timeoutMS: this.options.timeoutMS,
        serverSelectionTimeoutMS: this.options.serverSelectionTimeoutMS,
      },
    };
  }

  redactUri(uri = this.url) { return redactUri(uri); }
  static async connect(url, options = {}) { const client = new this(url, options); await client.connect(); return client; }
  async [Symbol.asyncDispose]() { await this.close(); }
}
