'use strict';

import BSON from '#bson';
import { MongoClient } from '../driver/mongo_client.js';
import { Admin } from '../driver/admin.js';
import { Collection } from '../driver/collection.js';
import { GridFSBucket } from '../gridfs/bucket.js';
import { Model } from '../orm/model.js';
import { Mongo } from '../orm/mongo.js';
import { QueryBuilder } from '../orm/builder.js';
import { Validator } from '../orm/validator.js';
import { Schema, SchemaManager } from '../migration/schema.js';
import { Migrator } from '../migration/migrator.js';
import { RawMongoConsoleServiceProvider } from '../cli/commands.js';
import { QueryCacheCoordinator } from '../orm/cache.js';
import { RawMongoManager } from '../orm/connection-manager.js';
import { FieldProtector } from '../orm/field-protection.js';
import { RawMongoTypeGenerator } from '../orm/type-generator.js';
import { RawMongoAuditChain, RawMongoAuditLedger } from '../orm/audit-chain.js';
import { AuditTrail, OutboxDispatcher, UnitOfWork } from '../orm/unit-of-work.js';
import { RawMongoConfigurationError } from '../errors.js';

const {
  ObjectId, Decimal128, Long, Timestamp, Double, Int32, MinKey, MaxKey, UUID, Binary,
} = BSON;

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
function safeHas(app, key) {
  try {
    const container = app?.container || app;
    return !!(container?.has?.(key) || app?.has?.(key));
  } catch { return false; }
}
function configGet(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
    let value = config;
    for (const segment of String(key).split('.')) value = value?.[segment];
    return value === undefined ? fallback : value;
  } catch {}
  return fallback;
}
function plain(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function merge(base, overlay) {
  const output = plain(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(plain(overlay) ? overlay : {})) {
    output[key] = plain(value) && plain(output[key]) ? merge(output[key], value) : value;
  }
  return output;
}
async function runLimited(items, concurrency, callback) {
  const values = [...items];
  const workers = Math.max(1, Math.min(values.length || 1, Number(concurrency) || 1));
  const results = new Array(values.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (cursor < values.length) {
      const index = cursor++;
      try { results[index] = { status: 'fulfilled', value: await callback(values[index], index) }; }
      catch (reason) { results[index] = { status: 'rejected', reason }; }
    }
  }));
  return results;
}
function compact(value) {
  if (!plain(value)) return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    output[key] = plain(item) ? compact(item) : item;
  }
  return output;
}
function encode(value) { return encodeURIComponent(String(value)); }
function buildUri(settings, legacy) {
  const uri = settings.uri || settings.url || settings.connectionString || legacy.uri || legacy.url || legacy.connectionString;
  if (uri) return String(uri);
  const database = settings.database || legacy.database || 'rawnode';
  const connection = { ...(legacy || {}), ...(settings.connection || {}) };
  const host = connection.host || '127.0.0.1';
  const port = Number(connection.port || 27017);
  const credentials = connection.username || connection.user
    ? `${encode(connection.username || connection.user)}${connection.password != null ? `:${encode(connection.password)}` : ''}@`
    : '';
  return `mongodb://${credentials}${host}:${port}/${encode(database)}`;
}
function buildOptions(settings, legacy) {
  const connection = { ...(legacy || {}), ...(settings.connection || {}) };
  const tls = settings.tls || {};
  const limits = settings.limits || {};
  const transport = settings.transport || {};
  const memory = settings.memory || {};
  const execution = settings.execution || {};
  const cursor = settings.cursor || {};
  const changeStream = settings.changeStream || {};
  const gridfs = settings.gridfs || {};
  const observability = settings.observability || {};
  const topology = settings.topology || {};
  return compact({
    profile: settings.profile || legacy.profile || 'compat',
    appName: settings.appName,
    topologyEngine: topology.engine,
    authSource: connection.authSource || settings.authSource || legacy.authSource,
    replicaSet: connection.replicaSet || topology.replicaSet || settings.replicaSet || legacy.replicaSet,
    directConnection: connection.directConnection ?? topology.directConnection ?? settings.directConnection ?? legacy.directConnection,
    loadBalanced: connection.loadBalanced ?? topology.loadBalanced ?? settings.loadBalanced ?? legacy.loadBalanced,
    heartbeatFrequencyMS: topology.heartbeatFrequencyMS,
    minHeartbeatFrequencyMS: topology.minHeartbeatFrequencyMS,
    localThresholdMS: topology.localThresholdMS,
    streamingMonitoring: topology.streamingMonitoring,
    readPreference: settings.readPreference,
    readConcern: settings.readConcern,
    writeConcern: settings.writeConcern,
    ...settings.pool,
    ...settings.timeouts,
    retryReads: settings.retry?.retryReads,
    retryWrites: settings.retry?.retryWrites,
    retries: settings.retry?.retries,
    retryBaseDelayMS: settings.retry?.baseDelayMS,
    retryMaxDelayMS: settings.retry?.maxDelayMS,
    retryJitter: settings.retry?.jitter,
    minPoolSize: settings.minPoolSize ?? settings.pool?.minPoolSize ?? legacy.minPoolSize,
    maxPoolSize: settings.maxPoolSize ?? settings.pool?.maxPoolSize ?? legacy.maxPoolSize,
    tls: settings.tls === true || tls.enabled === true || legacy.tls === true,
    rejectUnauthorized: tls.rejectUnauthorized,
    tlsOptions: compact({
      servername: tls.servername,
      ca: tls.ca,
      cert: tls.cert,
      key: tls.key,
    }),
    maxMessageSizeBytes: limits.maxMessageSizeBytes,
    maxBsonObjectSize: limits.maxBsonObjectSize,
    maxWriteBatchSize: limits.maxWriteBatchSize,
    outboundHighWaterMarkBytes: limits.outboundHighWaterMarkBytes,
    outboundMaxItems: limits.outboundMaxItems,
    inboundHighWaterMark: limits.inboundHighWaterMark,
    inboundLowWaterMark: limits.inboundLowWaterMark,
    maxMessagesPerTick: limits.maxMessagesPerTick,
    maxWritesPerTick: limits.maxWritesPerTick,
    maxInFlightPerConnection: limits.maxInFlightPerConnection,
    maxSections: limits.maxSections,
    maxSequenceDocuments: limits.maxSequenceDocuments,
    maxIdentifierDepth: limits.maxIdentifierDepth,
    verifyChecksum: limits.verifyChecksum,
    requireChecksum: limits.requireChecksum,
    strictFlags: limits.strictFlags,
    segmentedWire: transport.segmentedWire,
    segmentedThresholdBytes: transport.segmentedThresholdBytes,
    clientMemoryLimitBytes: memory.clientMemoryLimitBytes,
    poolMemoryLimitBytes: memory.poolMemoryLimitBytes,
    postCommitPolicy: execution.postCommitPolicy,
    transactionPostCommitPolicy: execution.transactionPostCommitPolicy,
    postRollbackPolicy: execution.postRollbackPolicy,
    cacheFailurePolicy: execution.cacheFailurePolicy,
    codecFailurePolicy: execution.codecFailurePolicy,
    observerFailurePolicy: execution.observerFailurePolicy,
    destructiveIntentPolicy: execution.destructiveIntentPolicy,
    globalModelBinding: execution.globalModelBinding,
    cursorMaxDocuments: cursor.maxDocuments,
    cursorMaxBatchBytes: cursor.maxBatchBytes,
    cursorMaxBytes: cursor.maxBytes,
    cursorMaxQueuedOperations: cursor.maxQueuedOperations,
    cursorIdleTimeoutMS: cursor.idleTimeoutMS,
    cursorPrefetchBatches: cursor.prefetchBatches,
    changeStreamMaxResumeAttempts: changeStream.maxResumeAttempts,
    gridFSBucketName: gridfs.bucketName,
    gridFSChunkSizeBytes: gridfs.chunkSizeBytes,
    gridFSMaxBatchBytes: gridfs.maxBatchBytes,
    gridFSMaxConcurrentChunks: gridfs.maxConcurrentChunks,
    metricsEnabled: observability.metrics,
    metricsPrefix: observability.prefix,
    emitEvents: observability.emitEvents,
    slowCommandMS: observability.slowMs,
    redactCommands: observability.redact,
    redactFields: observability.redactFields,
    tracingEnabled: observability.tracingEnabled,
    tracingMaxFinished: observability.tracingMaxFinished,
    flightRecorderEnabled: observability.flightRecorderEnabled,
    flightRecorderMaxItems: observability.flightRecorderMaxItems,
    flightRecorderMaxBytes: observability.flightRecorderMaxBytes,
    metricsMaxInstruments: observability.metricsMaxInstruments,
    metricsMaxSeries: observability.metricsMaxSeries,
    metricsMaxSeriesPerInstrument: observability.metricsMaxSeriesPerInstrument,
    metricsMaxLabels: observability.metricsMaxLabels,
    metricsMaxLabelValueBytes: observability.metricsMaxLabelValueBytes,
    metricsCardinalityPolicy: observability.metricsCardinalityPolicy,
    observability,
    ...(settings.options || {}),
  });
}

/**
 * Drop-in replacement for the original RawNode MongoServiceProvider.
 * Existing bindings remain available while richer, namespaced bindings are added.
 */
export class RawMongoServiceProvider {
  static dependencies = ['app'];
  static priority = 1;

  constructor(app, options = {}) {
    this.app = app;
    this.options = options;
    this.client = null;
    this.manager = null;
    this.fieldProtector = null;
    this.queryCache = null;
    this.auditChain = null;
    this.auditLedger = null;
    this.auditTrail = null;
    this.ownsClient = false;
    this.settings = null;
  }

  _bindSingleton(key, factory, { replace = false } = {}) {
    if (!replace && safeHas(this.app, key)) return false;
    const container = this.app?.container || this.app;
    if (typeof this.app?.singleton === 'function') this.app.singleton(key, factory);
    else if (typeof container?.singleton === 'function') container.singleton(key, factory);
    else if (typeof this.app?.bind === 'function') this.app.bind(key, factory);
    else if (typeof container?.bind === 'function') container.bind(key, factory);
    else throw new Error('RawMongoServiceProvider requires bind() or singleton().');
    return true;
  }

  register() {
    const config = safeResolve(this.app, 'config');
    const raw = configGet(config, 'rawmongo', {}) || {};
    const legacyConnections = configGet(config, 'database.connections', {}) || {};
    this.settings = merge(raw, this.options.config || {});
    const connectionName = this.settings.manager?.defaultConnection || this.settings.default || 'mongodb';
    const legacy = legacyConnections[connectionName] || legacyConnections.mongodb || {};
    const uri = this.options.uri || buildUri(this.settings, legacy);
    const clientOptions = { ...buildOptions(this.settings, legacy), ...(this.options.clientOptions || {}) };
    const factory = this.options.clientFactory || ((value, options) => new MongoClient(value, options));
    this.client = this.options.client || factory(uri, clientOptions);
    this.ownsClient = !this.options.client;

    const database = this.settings.database || legacy.database || this.client?.s?.defaultDb || 'rawnode';
    const migrations = merge(this.settings.migrations || {}, this.options.migrations || {});
    this.manager = this.options.manager || new RawMongoManager({
      defaultConnection: connectionName,
      maxConnections: this.settings.manager?.maxConnections,
    });
    if (!this.manager.has(connectionName)) this.manager.add(connectionName, this.client, { owned: false, database });


    for (const [name, definition] of Object.entries(this.settings.connections || {})) {
      if (name === connectionName || definition?.enabled === false) continue;
      const namedLegacy = legacyConnections[name] || {};
      const namedSettings = merge(this.settings, definition || {});
      delete namedSettings.connections;
      const namedUri = buildUri(namedSettings, namedLegacy);
      const namedOptions = buildOptions(namedSettings, namedLegacy);
      const namedDatabase = namedSettings.database || namedLegacy.database || 'rawnode';
      if (!this.manager.has(name)) {
        this.manager.factory(name, async () => factory(namedUri, namedOptions), {
          owned: true,
          database: namedDatabase,
        });
      }
    }

    const protection = this.settings.orm?.fieldProtection || {};
    if (protection.enabled === true && (protection.secret || Array.isArray(protection.keys))) {
      this.fieldProtector = this.options.fieldProtector || new FieldProtector({
        secret: protection.secret,
        keys: protection.keys,
        primaryKeyId: protection.primaryKeyId,
        purpose: protection.purpose,
        minimumKeyBytes: protection.minimumKeyBytes,
      });
    } else this.fieldProtector = this.options.fieldProtector || null;

    const audit = this.settings.orm?.audit || {};
    if (audit.enabled === true) {
      const secret = audit.secret || audit.key;
      if (!secret && audit.required === true) {
        throw new RawMongoConfigurationError('RawMongo tamper-evident audit is required but no purpose-specific key is configured.', {
          code: 'RAWMONGO_AUDIT_KEY_REQUIRED',
        });
      }
      if (secret) {
        this.auditChain = this.options.auditChain || new RawMongoAuditChain({
          secret,
          keyId: audit.keyId,
          stream: audit.stream,
          minimumKeyBytes: audit.minimumKeyBytes,
        });
        this.auditLedger = this.options.auditLedger || new RawMongoAuditLedger(this.client, {
          chain: this.auditChain,
          dbName: audit.database || database,
          collection: audit.collection,
          stateCollection: audit.stateCollection,
          stream: audit.stream,
          requireTransaction: audit.requireTransaction !== false,
        });
        this.auditTrail = this.options.auditTrail || new AuditTrail(this.client, {
          dbName: audit.database || database,
          collection: audit.collection,
          includeValues: audit.includeValues === true,
          redactFields: audit.redactFields,
          chain: this.auditChain,
          ledger: this.auditLedger,
        });
      }
    }

    this._bindSingleton('mongoClient', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.client', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.manager', () => this.manager, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.connection', () => (name = null) => this.manager.client(name));
    this._bindSingleton('rawmongo.db', () => (name = null, dbName = null, options = {}) => this.manager.db(name, dbName, options));
    this._bindSingleton('rawmongo.model', () => (ModelClass, options = {}) => this.manager.model(ModelClass, options));
    this._bindSingleton('rawmongo.diagnostics', () => () => ({ manager: this.manager.snapshot(), client: this.client.diagnostics?.() || null }));
    this._bindSingleton('database.manager', () => this.manager, { replace: false });
    this._bindSingleton('rawmongo.resources', () => this.client.resourceBudgets);
    this._bindSingleton('rawmongo.descriptors', () => this.client.commandDescriptors);
    this._bindSingleton('rawmongo.tracer', () => this.client.tracer);
    this._bindSingleton('rawmongo.flight', () => this.client.flightRecorder);
    this._bindSingleton('rawmongo.fieldProtector', () => this.fieldProtector);
    this._bindSingleton('rawmongo.audit.chain', () => this.auditChain);
    this._bindSingleton('rawmongo.audit.ledger', () => this.auditLedger);
    this._bindSingleton('rawmongo.audit', () => this.auditTrail);
    this._bindSingleton('rawmongo.unitOfWork', () => (options = {}) => new UnitOfWork(this.client, {
      ...(this.settings.orm?.unitOfWork || {}),
      audit: this.auditTrail || false,
      outbox: this.settings.orm?.outbox?.enabled !== false,
      outboxCollection: this.settings.orm?.outbox?.collection,
      ...options,
    }));
    this._bindSingleton('rawmongo.outbox.dispatcher', () => (handler, options = {}) => {
      const outbox = { ...(this.settings.orm?.outbox || {}), ...options };
      const collection = options.collectionHandle || this.client.db(outbox.database || database).collection(outbox.collection || 'rawmongo_outbox');
      return new OutboxDispatcher(collection, handler, outbox);
    });
    this._bindSingleton('db', () => this.client.db(database), { replace: this.options.replace === true });
    this._bindSingleton('database', () => this.client.db(database), { replace: false });
    this._bindSingleton('mongo.admin', () => new Admin(this.client.db(database)));
    this._bindSingleton('mongo.gridfs', () => new GridFSBucket(this.client.db(database), this.settings.gridfs || {}));
    this._bindSingleton('mongo.migrator', () => new Migrator(this.client, { dbName: database, ...migrations }));
    this._bindSingleton('mongo.schema', () => new SchemaManager(this.client, { dbName: database }));
    this._bindSingleton('database.schema', () => safeResolve(this.app, 'mongo.schema'));
    this._bindSingleton('rawmongo.metrics', () => this.client.metricsCollector);
    this._bindSingleton('rawmongo.health', () => (options = {}) => this.client.health(options));
    this._bindSingleton('rawmongo.types.generator', () => new RawMongoTypeGenerator({ ...(this.settings.types || {}), root: this.app?.rootPath || this.app?.basePath || process.cwd() }));

    for (const [key, value] of Object.entries({
      BSON, Model, Mongo, QueryBuilder, Collection, Validator, Schema, SchemaManager, Migrator,
      RawMongoManager, FieldProtector, RawMongoTypeGenerator, RawMongoAuditChain, RawMongoAuditLedger, AuditTrail, UnitOfWork, OutboxDispatcher,
      ObjectId, GridFSBucket, Timestamp, Decimal128, Long, Double, Int32, MinKey, MaxKey, UUID, Binary,
    })) this._bindSingleton(key, () => value);

    if (this.settings.commands !== false && this.settings.commands?.enabled !== false && this.options.commands !== false) {
      new RawMongoConsoleServiceProvider(this.app, {
        dbName: database,
        migrationsPath: migrations.path,
        schemasPath: this.settings.schemas?.path,
        migrator: migrations,
        schemaDefinitions: this.settings.schemas,
        generation: this.settings.generation,
        types: this.settings.types,
      }).register();
    }
  }

  async boot() {
    if (!this.client || this.settings?.enabled === false) return;
    const logger = safeResolve(this.app, 'logger', console);
    const database = this.settings.database || this.client?.s?.defaultDb || 'rawnode';
    Mongo.setApplication(this.app);
    Model.setManager(this.manager);
    if (this.fieldProtector) Model.setFieldProtector(this.fieldProtector);
    if (this.client._globalModelBinding !== false) {
      Mongo.setClient(this.client, { dbName: database });
      Model.setClient(this.client);
      Model._dbName = database;
    } else {
      Mongo.setClient(this.client, { dbName: database, syncModel: false });
    }

    const cacheBinding = this.settings.cache?.binding || 'cache';
    if (this.settings.cache?.enabled === true && safeHas(this.app, cacheBinding)) {
      const cache = safeResolve(this.app, cacheBinding);
      const coordinator = cache instanceof QueryCacheCoordinator
        ? cache
        : new QueryCacheCoordinator(cache, this.settings.cache || {});
      this.queryCache = coordinator;
      this.client.setQueryCache(coordinator);
      Model.setCache(coordinator);
    }

    const requested = new Set((this.settings.eagerConnections || []).map(String));
    if (this.settings.lazy !== true && this.settings.eagerConnect !== false) requested.add(this.manager.defaultConnection);
    if (!requested.size) return;

    const results = await runLimited(requested, this.settings.bootConcurrency || 4, async (name) => {
      const connected = await this.manager.connect(name);
      logger?.info?.('[RawMongo] Connected.', {
        connection: name,
        database: name === this.manager.defaultConnection ? database : this.manager.connections.get(name)?.database || null,
        profile: connected.options?.profile,
      });
      return connected;
    });
    const failures = results.filter((entry) => entry?.status === 'rejected');
    for (const failure of failures) logger?.error?.('[RawMongo] Connection failed.', { error: failure.reason?.message || String(failure.reason) });
    if (failures.length && (this.settings.failFast === true || this.options.failFast === true)) throw failures[0].reason;
  }

  async teardown() {
    await this.manager?.close?.({ closeExternal: false });
    if (this.ownsClient) await this.client?.close?.();
    if (this.queryCache?.close) await this.queryCache.close().catch(() => {});
    this.queryCache = null;
    this.auditChain?.close?.();
    this.auditChain = null;
    this.auditLedger = null;
    this.auditTrail = null;
  }

  async close() { return this.teardown(); }
}

export default RawMongoServiceProvider;
