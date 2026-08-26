'use strict';

// src/foundation/providers/MongoServiceProvider.js
// RawNode enterprise RawMongo provider.
//
// Compatibility guarantees:
// - app.resolve('mongo') remains the manager/facade used by existing applications.
// - mongoClient, db, Mongo, Model, Schema, Migrator, BSON and all previous
//   RawMongo class/error bindings remain available.
// - app.mongo(), app.db(), app.collection() and app.mongoHealth() retain their
//   current behavior when the Application class has not already defined them.
// - one configured connection behaves exactly like the previous provider.
//
// Additive enterprise capabilities:
// - named connections with bounded concurrent boot/shutdown
// - explicit connection lifecycle and readiness/liveness health contracts
// - request-scoped connection/correlation/tenant context middleware
// - cache and RawNode Validator integration
// - complete command/doctor registration and console tags
// - credential/TLS rotation, reconnect/purge, diagnostics and Prometheus output
// - strict redaction and production configuration validation

import { EventEmitter } from 'node:events';
import { ServiceProvider } from './ServiceProvider.js';
import * as RawMongo from '#rawmongo';
import BSON from '#bson';
import { installDataStudio } from '#rawmongo/studio/index.js';

const {
  MongoClient,
  Db,
  Model,
  Mongo,
  QueryBuilder,
  Collection,
  Admin,
  Validator,
  Schema,
  SchemaManager,
  Blueprint,
  Migrator,
  MigrationLease,
  GridFSBucket,
  QueryCacheCoordinator,
  createRawNodeValidatorAdapter,
  MongoContext,
  runMongoContext,
  getMongoContext,
  setMongoContextValue,
  RawMongoDoctorCommand,
  RawMongoConsoleServiceProvider,
  RawMongoConfigurationError,
  RawMongoTimeoutError,
  RAWMONGO_PROFILES,
  normalizeRawMongoOptions,
  parseMongoUri,
  redactUri,
  redactObject,
} = RawMongo;

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const MONGO_DRIVERS = new Set(['mongo', 'mongodb', 'rawmongo']);
const CONNECTION_STATES = Object.freeze({
  IDLE: 'idle',
  CONNECTING: 'connecting',
  READY: 'ready',
  DEGRADED: 'degraded',
  FAILED: 'failed',
  CLOSING: 'closing',
  CLOSED: 'closed',
});

const REQUIRED_RAWMONGO_EXPORTS = Object.freeze([
  'MongoClient',
  'Model',
  'Mongo',
  'Schema',
  'Migrator',
  'GridFSBucket',
  'RawMongoDoctorCommand',
  'RawMongoConsoleServiceProvider',
  'normalizeRawMongoOptions',
  'parseMongoUri',
]);

const LEGACY_BINDINGS = Object.freeze([
  'MongoClient', 'Model', 'QueryBuilder', 'Collection', 'Admin', 'Validator',
  'Schema', 'Migrator', 'Mongo', 'MongoRepository', 'TenantMongoRepository',
  'ModelFactory', 'Factory', 'FactoryRegistry', 'MongoContext',
  'runMongoContext', 'getMongoContext', 'setMongoContextValue',
  'RawMongoMetrics', 'RawMongoDoctorCommand',
  'RawMongoError', 'RawMongoCommandError', 'RawMongoNetworkError',
  'RawMongoTimeoutError', 'RawMongoDuplicateKeyError', 'RawMongoValidationError',
  'RawMongoTransactionError', 'RawMongoMigrationError',
  'ObjectId', 'Decimal128', 'Long', 'Timestamp', 'Double', 'Int32',
  'MinKey', 'MaxKey', 'UUID', 'Binary', 'GridFSBucket',
]);

const ENTERPRISE_BINDINGS = Object.freeze([
  'Db', 'AbstractCursor', 'FindCursor', 'AggregationCursor', 'ChangeStream',
  'ClientSession', 'ServerSession', 'ServerSessionPool', 'TRANSACTION_STATES',
  'WireProtocol', 'Connection', 'ConnectionPool', 'Deadline', 'RetryBudget',
  'OperationContext', 'OperationExecutor', 'DeliveryState', 'Topology', 'Server',
  'TopologyDescription', 'ServerDescription', 'SingleTopologyAdapter',
  'MongoUri', 'MongoTlsPolicy', 'SchemaManager', 'Blueprint', 'MigrationLease',
  'QueryCacheCoordinator', 'RawNodeValidatorAdapter', 'Relation',
  'RelationDefinition', 'TenantManager', 'TenantContext', 'UnitOfWork',
  'DomainEvent', 'AuditTrail', 'OutboxDispatcher', 'ExtensionRegistry',
  'RawMongoExtensions', 'RawMongoConfigurationError', 'RawMongoProtocolError',
  'RawMongoConnectionError', 'RawMongoAuthenticationError', 'RawMongoAbortError',
  'RawMongoPoolTimeoutError', 'RawMongoPoolClosedError',
  'RawMongoBackpressureError', 'RawMongoWriteError',
  'RawMongoConcurrencyError', 'RawMongoServerSelectionError',
  'RawMongoQueryPlanError', 'RawMongoCursorError', 'RawMongoChangeStreamError',
]);

const CLIENT_EVENT_MAP = Object.freeze({
  connected: 'mongo:client:connected',
  closed: 'mongo:client:closed',
  error: 'mongo:client:error',
  topologyError: 'mongo:topology:error',
  serverError: 'mongo:server:error',
  extensionError: 'mongo:extension:error',

  topologyOpening: 'mongo:topology:opening',
  topologyReady: 'mongo:topology:ready',
  topologyClosed: 'mongo:topology:closed',
  topologyDescriptionChanged: 'mongo:topology:description-changed',
  topologyConfigurationChanged: 'mongo:topology:configuration-changed',
  serverOpening: 'mongo:server:opening',
  serverClosed: 'mongo:server:closed',
  serverDescriptionChanged: 'mongo:server:description-changed',
  serverHeartbeatSucceeded: 'mongo:server:heartbeat-succeeded',
  serverHeartbeatFailed: 'mongo:server:heartbeat-failed',
  serverSelectionStarted: 'mongo:server-selection:started',
  serverSelectionSucceeded: 'mongo:server-selection:succeeded',
  serverSelectionFailed: 'mongo:server-selection:failed',

  connectionPoolCreated: 'mongo:pool:created',
  connectionPoolReady: 'mongo:pool:ready',
  connectionPoolCleared: 'mongo:pool:cleared',
  connectionPoolClosed: 'mongo:pool:closed',
  connectionCreated: 'mongo:connection:created',
  connectionReady: 'mongo:connection:ready',
  connectionClosed: 'mongo:connection:closed',
  connectionCheckedOut: 'mongo:connection:checked-out',
  connectionCheckedIn: 'mongo:connection:checked-in',
  connectionCheckoutQueued: 'mongo:connection:checkout-queued',
  connectionBackpressure: 'mongo:connection:backpressure',
  connectionWriteQueued: 'mongo:connection:write-queued',

  commandStarted: 'mongo:command:started',
  commandSucceeded: 'mongo:command:succeeded',
  commandFailed: 'mongo:command:failed',
  commandSlow: 'mongo:command:slow',
  commandRetry: 'mongo:command:retry',

  cursorCreated: 'mongo:cursor:created',
  cursorInitialized: 'mongo:cursor:initialized',
  cursorGetMore: 'mongo:cursor:get-more',
  cursorClosed: 'mongo:cursor:closed',
  sessionStarted: 'mongo:session:started',
  sessionEnded: 'mongo:session:ended',
  transactionStarted: 'mongo:transaction:started',
  transactionCommitted: 'mongo:transaction:committed',
  transactionAborted: 'mongo:transaction:aborted',
  transactionCommitFailed: 'mongo:transaction:commit-failed',
  changeStreamResume: 'mongo:change-stream:resume',
  changeStreamResumeFailed: 'mongo:change-stream:resume-failed',
  gridfsUploadCompleted: 'mongo:gridfs:upload-completed',
  gridfsDownloadCompleted: 'mongo:gridfs:download-completed',
  migrationCompleted: 'mongo:migration:completed',
  migrationFailed: 'mongo:migration:failed',
  credentialsRotated: 'mongo:credentials:rotated',
  tlsContextRotated: 'mongo:tls:rotated',
});

const LEGACY_CLIENT_EVENT_MAP = Object.freeze({
  connected: 'mongo:connected',
  closed: 'mongo:closed',
  error: 'mongo:error',
});

const SENSITIVE_FIELDS = Object.freeze([
  'password', 'pass', 'pwd', 'secret', 'token', 'accessToken', 'refreshToken',
  'authorization', 'auth', 'username', 'apiKey', 'api_key', 'key', 'privateKey',
  'certificate', 'cert', 'ca', 'pfx', 'passphrase', 'crl', 'secureContext',
]);

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepGet(object, path, fallback = undefined) {
  if (!object || !path) return fallback;
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cursor = object;
  for (const part of parts) {
    if (cursor == null || typeof cursor !== 'object' || !(part in cursor)) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, key, fallback);
}

function deepMerge(base, ...overrides) {
  const output = isPlainObject(base) ? { ...base } : {};
  for (const override of overrides) {
    if (!isPlainObject(override)) continue;
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) continue;
      output[key] = isPlainObject(value) && isPlainObject(output[key])
        ? deepMerge(output[key], value)
        : value;
    }
  }
  return output;
}

function compactObject(value) {
  if (!isPlainObject(value)) return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    output[key] = isPlainObject(item) ? compactObject(item) : item;
  }
  return output;
}

function normalizeString(value, fallback = undefined) {
  if (value == null) return fallback;
  let result = String(value).trim();
  if (!result) return fallback;
  if (
    result.length >= 2
    && ((result.startsWith('"') && result.endsWith('"'))
      || (result.startsWith("'") && result.endsWith("'")))
  ) result = result.slice(1, -1).trim();
  return result || fallback;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  const normalized = normalizeString(value, undefined);
  if (normalized === undefined) return fallback;
  const lower = normalized.toLowerCase();
  if (TRUE.has(lower)) return true;
  if (FALSE.has(lower)) return false;
  return fallback;
}

function parseInteger(value, fallback, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  if (options.min !== undefined && integer < options.min) return fallback;
  if (options.max !== undefined && integer > options.max) return fallback;
  return integer;
}

function parseNumber(value, fallback, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  if (options.min !== undefined && number < options.min) return fallback;
  if (options.max !== undefined && number > options.max) return fallback;
  return number;
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((item) => normalizeString(item)).filter(Boolean);
  const normalized = normalizeString(value, undefined);
  if (normalized === undefined) return fallback;
  return normalized.split(',').map((item) => item.trim()).filter(Boolean);
}

function parseJson(value, fallback = undefined, label = 'JSON value') {
  if (isPlainObject(value) || Array.isArray(value)) return value;
  const normalized = normalizeString(value, undefined);
  if (normalized === undefined) return fallback;
  try {
    return JSON.parse(normalized);
  } catch (cause) {
    throw configurationError(`${label} is not valid JSON.`, { cause });
  }
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function env(name, fallback = undefined) {
  return normalizeString(process.env[name], fallback);
}

function envBool(name, fallback = undefined) {
  const value = env(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(name, fallback = undefined, options = {}) {
  const value = env(name, undefined);
  return value === undefined ? fallback : parseInteger(value, fallback, options);
}

function envJson(name, fallback = undefined) {
  const value = env(name, undefined);
  return value === undefined ? fallback : parseJson(value, fallback, name);
}

function envList(name, fallback = undefined) {
  const value = env(name, undefined);
  return value === undefined ? fallback : parseList(value, []);
}

function normalizeConnectionName(value, fallback = 'mongodb') {
  const name = normalizeString(value, fallback);
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
    throw configurationError(`Invalid MongoDB connection name '${name}'.`);
  }
  return name;
}

function envConnectionPrefix(connectionName) {
  return String(connectionName || 'mongodb')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

function connectionEnv(connectionName, defaultConnection, suffix, legacyDbName = null) {
  const names = [];
  const normalizedName = envConnectionPrefix(connectionName);
  const normalizedDefault = envConnectionPrefix(defaultConnection);
  if (normalizedName && normalizedName !== normalizedDefault) {
    names.push(`MONGO_${normalizedName}_${suffix}`, `MONGODB_${normalizedName}_${suffix}`);
  }
  if (normalizedName === normalizedDefault) {
    names.push(`MONGO_${suffix}`, `MONGODB_${suffix}`);
    if (legacyDbName) names.push(legacyDbName);
  }
  for (const name of names) {
    const value = env(name, undefined);
    if (value !== undefined) return value;
  }
  return undefined;
}

function connectionEnvBool(connectionName, defaultConnection, suffix, legacyDbName = null) {
  const value = connectionEnv(connectionName, defaultConnection, suffix, legacyDbName);
  return value === undefined ? undefined : parseBool(value, undefined);
}

function connectionEnvInt(connectionName, defaultConnection, suffix, legacyDbName = null) {
  const value = connectionEnv(connectionName, defaultConnection, suffix, legacyDbName);
  return value === undefined ? undefined : parseInteger(value, undefined);
}

function connectionEnvJson(connectionName, defaultConnection, suffix) {
  const value = connectionEnv(connectionName, defaultConnection, suffix);
  return value === undefined ? undefined : parseJson(value, undefined, `MONGO_${suffix}`);
}

function safeHas(app, key) {
  try {
    const container = app?.container || app;
    return !!(container?.has?.(key) || app?.has?.(key));
  } catch {
    return false;
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    // Optional integrations are allowed to be unavailable or deferred.
  }
  return fallback;
}

function bindSingleton(app, key, factory, options = {}) {
  if (!options.replace && safeHas(app, key)) return false;
  const container = app?.container || app;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof container?.singleton === 'function') container.singleton(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory);
  else if (typeof container?.bind === 'function') container.bind(key, factory);
  else throw new Error(`MongoServiceProvider cannot bind '${String(key)}': container has no bind/singleton method.`);

  const tags = Array.isArray(options.tags) ? options.tags : (options.tags ? [options.tags] : []);
  for (const tag of tags) {
    try { container?.tag?.(key, tag); } catch {}
  }
  return true;
}

function bindValue(app, key, value, options = {}) {
  if (!options.replace && safeHas(app, key)) return false;
  const container = app?.container || app;
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof container?.instance === 'function') container.instance(key, value);
  else return bindSingleton(app, key, () => value, { ...options, replace: true });

  const tags = Array.isArray(options.tags) ? options.tags : (options.tags ? [options.tags] : []);
  for (const tag of tags) {
    try { container?.tag?.(key, tag); } catch {}
  }
  return true;
}

function resolveLogger(app) {
  return safeResolve(app, 'logger', console) || console;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  if (!events) return null;
  return typeof events.dispatch === 'function' || typeof events.emit === 'function' ? events : null;
}

function dispatch(events, eventName, payload) {
  if (!events) return;
  try {
    if (typeof events.dispatch === 'function') events.dispatch(eventName, payload);
    else if (typeof events.emit === 'function') events.emit(eventName, payload);
  } catch {
    // Observability must never break the database lifecycle.
  }
}

function log(logger, level, message, context = undefined) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    if (context === undefined) fn.call(logger, message);
    else fn.call(logger, message, context);
  } catch {
    if (context === undefined) console.log(message);
    else console.log(message, context);
  }
}

function safeError(error, options = {}) {
  if (!error) return null;
  const payload = typeof error.toJSON === 'function'
    ? error.toJSON()
    : {
        name: error.name || 'Error',
        message: error.message || String(error),
        code: error.code || null,
        phase: error.phase || null,
        delivery: error.delivery || null,
        retryable: error.retryable === true,
      };
  if (options.includeStack === true && error.stack) payload.stack = error.stack;
  return redactObject(payload, { fields: SENSITIVE_FIELDS, maxDepth: 8 });
}

function safePayload(payload) {
  return redactObject(payload || {}, { fields: SENSITIVE_FIELDS, maxDepth: 10 });
}

function configurationError(message, options = {}) {
  if (typeof RawMongoConfigurationError === 'function') {
    return new RawMongoConfigurationError(message, { phase: 'configuration', ...options });
  }
  const error = new Error(message, options.cause ? { cause: options.cause } : undefined);
  error.name = 'RawMongoConfigurationError';
  error.code = 'RAWMONGO_CONFIGURATION_ERROR';
  error.phase = 'configuration';
  if (options.details) error.details = options.details;
  return error;
}

function timeoutError(message, options = {}) {
  if (typeof RawMongoTimeoutError === 'function') {
    return new RawMongoTimeoutError(message, { phase: options.phase || 'provider', ...options });
  }
  const error = new Error(message, options.cause ? { cause: options.cause } : undefined);
  error.name = 'RawMongoTimeoutError';
  error.code = 'RAWMONGO_TIMEOUT_ERROR';
  error.phase = options.phase || 'provider';
  return error;
}

function createAbortScope(timeoutMS, externalSignal, label) {
  const controller = new AbortController();
  let timeout = null;
  let timedOut = false;
  let externalAbort = null;

  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else {
      externalAbort = () => controller.abort(externalSignal.reason);
      externalSignal.addEventListener('abort', externalAbort, { once: true });
    }
  }

  if (Number(timeoutMS) > 0) {
    timeout = setTimeout(() => {
      timedOut = true;
      controller.abort(timeoutError(`${label} timed out after ${timeoutMS}ms.`, { phase: 'provider' }));
    }, Number(timeoutMS));
    timeout.unref?.();
  }

  return {
    signal: controller.signal,
    get timedOut() { return timedOut; },
    abort(reason) { controller.abort(reason); },
    cleanup() {
      if (timeout) clearTimeout(timeout);
      if (externalAbort) externalSignal?.removeEventListener?.('abort', externalAbort);
    },
  };
}

async function raceTimeout(promise, timeoutMS, label) {
  const ms = Number(timeoutMS || 0);
  if (!(ms > 0)) return promise;
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(timeoutError(`${label} timed out after ${ms}ms.`, { phase: 'shutdown' })), ms);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function mapConcurrent(values, concurrency, mapper) {
  const list = Array.from(values || []);
  if (!list.length) return [];
  const limit = Math.max(1, Math.min(list.length, Number(concurrency) || 1));
  const results = new Array(list.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (cursor < list.length) {
      const index = cursor++;
      results[index] = await mapper(list[index], index);
    }
  }));
  return results;
}

function redactSettings(value) {
  const redacted = redactObject(value, { fields: SENSITIVE_FIELDS, maxDepth: 12 });
  if (redacted?.uri) redacted.uri = redactUri(redacted.uri);
  if (redacted?.url) redacted.url = redactUri(redacted.url);
  return redacted;
}

function jsonOutput(io, value) {
  const text = JSON.stringify(value, null, 2);
  if (typeof io?.write === 'function') io.write(`${text}\n`);
  else if (typeof io?.log === 'function') io.log(text);
  return value;
}

function hasUriScheme(value) {
  return /^mongodb(?:\+srv)?:\/\//i.test(String(value || ''));
}

function ensureDatabaseInUri(uri, database) {
  const value = normalizeString(uri);
  if (!value || !database || !hasUriScheme(value)) return value;
  const match = /^(mongodb(?:\+srv)?:\/\/)([^/?#]*)(?:\/([^?#]*))?(\?[^#]*)?(#.*)?$/i.exec(value);
  if (!match) return value;
  const path = match[3];
  if (path && path.trim()) return value;
  return `${match[1]}${match[2]}/${encodeURIComponent(database)}${match[4] || ''}${match[5] || ''}`;
}

function formatHost(host, port) {
  const value = normalizeString(host, '127.0.0.1');
  if (value.startsWith('/')) return encodeURIComponent(value);
  if (value.startsWith('[')) return /\]:\d+$/.test(value) ? value : `${value}:${port}`;
  if (value.includes(':')) {
    if (/^[^:]+:\d+$/.test(value)) return value;
    return `[${value}]:${port}`;
  }
  return `${value}:${port}`;
}

function buildUri(input, database) {
  const direct = normalizeString(input.uri || input.url || input.connectionString || input.connection_string);
  if (direct) return ensureDatabaseInUri(direct, database);

  const scheme = parseBool(input.srv, false) ? 'mongodb+srv' : 'mongodb';
  const rawHosts = firstDefined(input.hosts, input.host, '127.0.0.1');
  const hosts = parseList(rawHosts, ['127.0.0.1']);
  const port = parseInteger(input.port, 27017, { min: 1, max: 65535 });
  if (scheme === 'mongodb+srv') {
    if (hosts.length !== 1) throw configurationError('mongodb+srv connections require exactly one hostname.');
    return `${scheme}://${hosts[0]}/${encodeURIComponent(database || 'rawnode')}`;
  }
  return `${scheme}://${hosts.map((host) => formatHost(host, port)).join(',')}/${encodeURIComponent(database || 'rawnode')}`;
}

function profileName(value, production) {
  const requested = normalizeString(value, production ? 'production' : 'compat').toLowerCase();
  if (!RAWMONGO_PROFILES || !(requested in RAWMONGO_PROFILES)) {
    throw configurationError(`Unknown RawMongo profile '${requested}'. Expected compat, production, or strict.`);
  }
  return requested;
}

function nestedValue(input, paths, fallback = undefined) {
  for (const path of paths) {
    const value = deepGet(input, path, undefined);
    if (value !== undefined) return value;
  }
  return fallback;
}

function connectionDriver(input, fallback = 'mongodb') {
  return normalizeString(input?.driver || input?.type, fallback).toLowerCase();
}

function normalizeTls(input, connectionName, defaultConnection, profile) {
  const source = isPlainObject(input.tls) ? input.tls : {};
  const enabled = firstDefined(
    connectionEnvBool(connectionName, defaultConnection, 'TLS'),
    typeof input.tls === 'boolean' ? input.tls : undefined,
    source.enabled,
    input.ssl,
    false,
  );
  const rejectUnauthorized = firstDefined(
    connectionEnvBool(connectionName, defaultConnection, 'TLS_REJECT_UNAUTHORIZED'),
    source.rejectUnauthorized,
    input.rejectUnauthorized,
    true,
  );
  const allowInsecureTls = firstDefined(
    connectionEnvBool(connectionName, defaultConnection, 'ALLOW_INSECURE_TLS'),
    source.allowInsecure,
    input.allowInsecureTls,
    false,
  );

  if ((profile === 'production' || profile === 'strict') && enabled && rejectUnauthorized === false && allowInsecureTls !== true) {
    throw configurationError(
      `MongoDB connection '${connectionName}' disables TLS certificate verification in ${profile} profile.`,
      { details: { connection: connectionName } },
    );
  }

  const tlsOptions = compactObject({
    ...source.options,
    rejectUnauthorized: enabled ? parseBool(rejectUnauthorized, true) : undefined,
    minVersion: source.minVersion || input.tlsMinVersion,
    maxVersion: source.maxVersion || input.tlsMaxVersion,
    servername: source.servername || input.servername,
    ca: source.ca,
    cert: source.cert,
    key: source.key,
    pfx: source.pfx,
    passphrase: source.passphrase,
    crl: source.crl,
    fingerprint256: source.fingerprint256 || source.pinSHA256,
  });

  return { enabled: parseBool(enabled, false), allowInsecureTls: parseBool(allowInsecureTls, false), tlsOptions };
}

function normalizeConcern(value, label) {
  if (value === undefined || value === null || value === '') return undefined;
  if (isPlainObject(value)) return value;
  return parseJson(value, undefined, label);
}

function normalizeConnectionSettings(name, rawInput, providerDefaults, context) {
  const raw = deepMerge(providerDefaults.connectionDefaults || {}, rawInput || {});
  const { defaultConnection, production } = context;
  const profile = profileName(firstDefined(
    connectionEnv(name, defaultConnection, 'PROFILE'),
    raw.profile,
    providerDefaults.profile,
  ), production);

  const enabled = parseBool(firstDefined(
    connectionEnvBool(name, defaultConnection, 'ENABLED'),
    raw.enabled,
    providerDefaults.enabled,
    true,
  ), true);

  const databaseInput = firstDefined(
    connectionEnv(name, defaultConnection, 'DATABASE', 'DB_NAME'),
    connectionEnv(name, defaultConnection, 'DB_NAME'),
    raw.database,
    raw.dbName,
    raw.db,
    providerDefaults.database,
    'rawnode',
  );
  if (String(databaseInput).includes('\0')) {
    throw configurationError(`MongoDB connection '${name}' has an invalid database name.`);
  }

  const uriInput = firstDefined(
    connectionEnv(name, defaultConnection, 'URI', 'DB_URI'),
    connectionEnv(name, defaultConnection, 'URL', 'DATABASE_URL'),
    raw.uri,
    raw.url,
    raw.connectionString,
    raw.connection_string,
  );

  const host = firstDefined(
    connectionEnv(name, defaultConnection, 'HOST', 'DB_HOST'),
    raw.host,
    providerDefaults.host,
    '127.0.0.1',
  );
  const hosts = firstDefined(
    connectionEnv(name, defaultConnection, 'HOSTS'),
    raw.hosts,
    host,
  );
  const port = parseInteger(firstDefined(
    connectionEnvInt(name, defaultConnection, 'PORT', 'DB_PORT'),
    raw.port,
    providerDefaults.port,
    27017,
  ), 27017, { min: 1, max: 65535 });

  const uri = buildUri({ ...raw, uri: uriInput, host, hosts, port }, databaseInput);
  let parsed;
  try {
    parsed = parseMongoUri(uri, { strict: profile === 'strict' });
  } catch (cause) {
    throw configurationError(`MongoDB connection '${name}' has an invalid URI: ${cause.message}`, {
      cause,
      details: { connection: name, uri: redactUri(uri) },
    });
  }
  const database = parsed.dbName || String(databaseInput || 'rawnode');

  const username = firstDefined(
    connectionEnv(name, defaultConnection, 'USERNAME', 'DB_USER'),
    connectionEnv(name, defaultConnection, 'USER'),
    raw.username,
    raw.user,
  );
  const password = firstDefined(
    connectionEnv(name, defaultConnection, 'PASSWORD', 'DB_PASSWORD'),
    raw.password,
  );
  const authMechanism = firstDefined(
    connectionEnv(name, defaultConnection, 'AUTH_MECHANISM'),
    raw.authMechanism,
    raw.auth?.mechanism,
  );
  const authSource = firstDefined(
    connectionEnv(name, defaultConnection, 'AUTH_SOURCE'),
    raw.authSource,
    raw.auth_source,
    raw.auth?.authSource,
    username ? 'admin' : undefined,
  );

  if (username && !password && String(authMechanism || '').toUpperCase() !== 'MONGODB-X509') {
    const allowEmpty = parseBool(raw.allowEmptyPassword, false);
    if (!allowEmpty) {
      throw configurationError(
        `MongoDB connection '${name}' has a username but no password. Set allowEmptyPassword only when the server is intentionally configured for it.`,
      );
    }
  }

  const pool = deepMerge(providerDefaults.pool || {}, raw.pool || {});
  const timeouts = deepMerge(providerDefaults.timeouts || {}, raw.timeouts || {});
  const retry = deepMerge(providerDefaults.retry || {}, raw.retry || {});
  const topology = deepMerge(providerDefaults.topology || {}, raw.topology || {});
  const limits = deepMerge(providerDefaults.limits || {}, raw.limits || {});
  const cursor = deepMerge(providerDefaults.cursor || {}, raw.cursor || {});
  const changeStream = deepMerge(providerDefaults.changeStream || {}, raw.changeStream || {});
  const gridfs = deepMerge(providerDefaults.gridfs || {}, raw.gridfs || {});
  const observability = deepMerge(providerDefaults.observability || {}, raw.observability || {});
  const tls = normalizeTls(raw, name, defaultConnection, profile);

  const envReadConcern = connectionEnvJson(name, defaultConnection, 'READ_CONCERN');
  const envWriteConcern = connectionEnvJson(name, defaultConnection, 'WRITE_CONCERN');
  const envReadPreference = connectionEnv(name, defaultConnection, 'READ_PREFERENCE');

  const clientOptionsInput = compactObject({
    profile,
    appName: firstDefined(connectionEnv(name, defaultConnection, 'APP_NAME'), raw.appName, providerDefaults.appName),

    minPoolSize: firstDefined(connectionEnvInt(name, defaultConnection, 'MIN_POOL_SIZE'), raw.minPoolSize, pool.minPoolSize),
    maxPoolSize: firstDefined(connectionEnvInt(name, defaultConnection, 'MAX_POOL_SIZE'), raw.maxPoolSize, pool.maxPoolSize),
    maxConnecting: firstDefined(connectionEnvInt(name, defaultConnection, 'MAX_CONNECTING'), raw.maxConnecting, pool.maxConnecting),
    waitQueueTimeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'WAIT_QUEUE_TIMEOUT_MS'), raw.waitQueueTimeoutMS, pool.waitQueueTimeoutMS),
    maxWaitQueueSize: firstDefined(connectionEnvInt(name, defaultConnection, 'MAX_WAIT_QUEUE_SIZE'), raw.maxWaitQueueSize, pool.maxWaitQueueSize),
    maxIdleTimeMS: firstDefined(connectionEnvInt(name, defaultConnection, 'MAX_IDLE_TIME_MS'), raw.maxIdleTimeMS, pool.maxIdleTimeMS),

    timeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'TIMEOUT_MS'), raw.timeoutMS, timeouts.timeoutMS),
    serverSelectionTimeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'SERVER_SELECTION_TIMEOUT_MS'), raw.serverSelectionTimeoutMS, timeouts.serverSelectionTimeoutMS),
    connectTimeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'CONNECT_TIMEOUT_MS'), raw.connectTimeoutMS, timeouts.connectTimeoutMS),
    handshakeTimeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'HANDSHAKE_TIMEOUT_MS'), raw.handshakeTimeoutMS, timeouts.handshakeTimeoutMS),
    authTimeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'AUTH_TIMEOUT_MS'), raw.authTimeoutMS, timeouts.authTimeoutMS),
    socketTimeoutMS: firstDefined(connectionEnvInt(name, defaultConnection, 'SOCKET_TIMEOUT_MS'), raw.socketTimeoutMS, timeouts.socketTimeoutMS),

    topologyEngine: firstDefined(raw.topologyEngine, topology.engine),
    replicaSet: firstDefined(connectionEnv(name, defaultConnection, 'REPLICA_SET'), raw.replicaSet, topology.replicaSet),
    directConnection: firstDefined(connectionEnvBool(name, defaultConnection, 'DIRECT_CONNECTION'), raw.directConnection, topology.directConnection),
    loadBalanced: firstDefined(connectionEnvBool(name, defaultConnection, 'LOAD_BALANCED'), raw.loadBalanced, topology.loadBalanced),
    heartbeatFrequencyMS: firstDefined(connectionEnvInt(name, defaultConnection, 'HEARTBEAT_FREQUENCY_MS'), raw.heartbeatFrequencyMS, topology.heartbeatFrequencyMS),
    minHeartbeatFrequencyMS: firstDefined(raw.minHeartbeatFrequencyMS, topology.minHeartbeatFrequencyMS),
    localThresholdMS: firstDefined(connectionEnvInt(name, defaultConnection, 'LOCAL_THRESHOLD_MS'), raw.localThresholdMS, topology.localThresholdMS),
    streamingMonitoring: firstDefined(raw.streamingMonitoring, topology.streamingMonitoring),

    retryReads: firstDefined(connectionEnvBool(name, defaultConnection, 'RETRY_READS'), raw.retryReads, retry.retryReads),
    retryWrites: firstDefined(connectionEnvBool(name, defaultConnection, 'RETRY_WRITES'), raw.retryWrites, retry.retryWrites),
    retries: firstDefined(connectionEnvInt(name, defaultConnection, 'RETRY_ATTEMPTS'), raw.retries, retry.retries),
    retry: compactObject({
      retries: firstDefined(connectionEnvInt(name, defaultConnection, 'RETRY_ATTEMPTS'), retry.retries, raw.retries),
      baseDelayMS: firstDefined(connectionEnvInt(name, defaultConnection, 'RETRY_BASE_DELAY_MS'), retry.baseDelayMS),
      maxDelayMS: firstDefined(connectionEnvInt(name, defaultConnection, 'RETRY_MAX_DELAY_MS'), retry.maxDelayMS),
      jitter: firstDefined(retry.jitter, raw.retryJitter),
    }),

    readPreference: firstDefined(envReadPreference, raw.readPreference, providerDefaults.readPreference),
    readConcern: normalizeConcern(firstDefined(envReadConcern, raw.readConcern, providerDefaults.readConcern), `${name}.readConcern`),
    writeConcern: normalizeConcern(firstDefined(envWriteConcern, raw.writeConcern, providerDefaults.writeConcern), `${name}.writeConcern`),

    authSource,
    authMechanism,
    auth: parsed.username || !username ? raw.auth : compactObject({
      username,
      password,
      mechanism: authMechanism,
      authSource,
    }),

    tls: tls.enabled,
    tlsOptions: tls.enabled ? tls.tlsOptions : undefined,
    rejectUnauthorized: tls.enabled ? tls.tlsOptions.rejectUnauthorized : undefined,
    allowInsecureTls: tls.allowInsecureTls,

    maxMessageSizeBytes: firstDefined(connectionEnvInt(name, defaultConnection, 'MAX_MESSAGE_BYTES'), raw.maxMessageSizeBytes, limits.maxMessageSizeBytes),
    maxBsonObjectSize: firstDefined(raw.maxBsonObjectSize, limits.maxBsonObjectSize),
    maxWriteBatchSize: firstDefined(raw.maxWriteBatchSize, limits.maxWriteBatchSize),
    outboundHighWaterMarkBytes: firstDefined(raw.outboundHighWaterMarkBytes, limits.outboundHighWaterMarkBytes),
    outboundMaxItems: firstDefined(raw.outboundMaxItems, limits.outboundMaxItems),
    inboundHighWaterMark: firstDefined(raw.inboundHighWaterMark, limits.inboundHighWaterMark),
    inboundLowWaterMark: firstDefined(raw.inboundLowWaterMark, limits.inboundLowWaterMark),
    maxMessagesPerTick: firstDefined(raw.maxMessagesPerTick, limits.maxMessagesPerTick),
    maxWritesPerTick: firstDefined(raw.maxWritesPerTick, limits.maxWritesPerTick),
    verifyChecksum: firstDefined(raw.verifyChecksum, limits.verifyChecksum),

    cursorMaxDocuments: firstDefined(raw.cursorMaxDocuments, cursor.maxDocuments),
    cursorMaxBatchBytes: firstDefined(raw.cursorMaxBatchBytes, cursor.maxBatchBytes),
    cursorMaxBytes: firstDefined(raw.cursorMaxBytes, cursor.maxBytes),
    cursorIdleTimeoutMS: firstDefined(raw.cursorIdleTimeoutMS, cursor.idleTimeoutMS),
    changeStreamMaxResumeAttempts: firstDefined(raw.changeStreamMaxResumeAttempts, changeStream.maxResumeAttempts),
    gridFSMaxBatchBytes: firstDefined(raw.gridFSMaxBatchBytes, gridfs.maxBatchBytes),
    gridFSMaxConcurrentChunks: firstDefined(raw.gridFSMaxConcurrentChunks, gridfs.maxConcurrentChunks),

    redactCommands: firstDefined(connectionEnvBool(name, defaultConnection, 'REDACT_COMMANDS'), raw.redactCommands, observability.redact, true),
    redactFields: firstDefined(
      connectionEnv(name, defaultConnection, 'REDACT_FIELDS')
        ? parseList(connectionEnv(name, defaultConnection, 'REDACT_FIELDS'))
        : undefined,
      raw.redactFields,
      observability.redactFields,
      SENSITIVE_FIELDS,
    ),
    slowCommandMS: firstDefined(
      connectionEnvInt(name, defaultConnection, 'SLOW_COMMAND_MS'),
      connectionEnvInt(name, defaultConnection, 'SLOW_MS'),
      raw.slowCommandMS,
      observability.slowMs,
    ),
    observability: compactObject({
      enabled: firstDefined(connectionEnvBool(name, defaultConnection, 'OBSERVABILITY'), observability.enabled, true),
      metrics: firstDefined(connectionEnvBool(name, defaultConnection, 'METRICS'), observability.metrics, true),
      emitEvents: firstDefined(connectionEnvBool(name, defaultConnection, 'EMIT_EVENTS'), observability.emitEvents, raw.emitEvents, true),
      prefix: firstDefined(connectionEnv(name, defaultConnection, 'METRICS_PREFIX'), observability.prefix, `rawnode_mongo_${envConnectionPrefix(name).toLowerCase()}`),
      redact: firstDefined(raw.redactCommands, observability.redact, true),
      redactFields: firstDefined(raw.redactFields, observability.redactFields, SENSITIVE_FIELDS),
      slowMs: firstDefined(raw.slowCommandMS, observability.slowMs, 50),
    }),

    extensions: raw.extensions,
    ...(isPlainObject(providerDefaults.options) ? providerDefaults.options : {}),
    ...(isPlainObject(raw.options) ? raw.options : {}),
  });

  const clientOptions = normalizeRawMongoOptions(clientOptionsInput);
  const lifecycle = deepMerge(providerDefaults.lifecycle || {}, raw.lifecycle || {});
  const health = deepMerge(providerDefaults.health || {}, raw.health || {});

  const settings = {
    name,
    driver: 'mongodb',
    enabled,
    required: parseBool(firstDefined(raw.required, name === defaultConnection), name === defaultConnection),
    uri,
    redactedUri: redactUri(uri),
    database,
    profile,
    eagerConnect: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'EAGER_CONNECT'),
      raw.eagerConnect,
      raw.lazy === true ? false : undefined,
      lifecycle.eagerConnect,
      providerDefaults.eagerConnect,
      name === defaultConnection,
    ), name === defaultConnection),
    failFast: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'FAIL_FAST'),
      raw.failFast,
      lifecycle.failFast,
      providerDefaults.failFast,
      production,
    ), production),
    readyTimeoutMS: parseInteger(firstDefined(
      connectionEnvInt(name, defaultConnection, 'READY_TIMEOUT_MS'),
      raw.readyTimeoutMS,
      raw.readyTimeoutMs,
      lifecycle.readyTimeoutMS,
      providerDefaults.readyTimeoutMS,
      15_000,
    ), 15_000, { min: 0 }),
    shutdownTimeoutMS: parseInteger(firstDefined(
      connectionEnvInt(name, defaultConnection, 'SHUTDOWN_TIMEOUT_MS'),
      raw.shutdownTimeoutMS,
      raw.shutdownTimeoutMs,
      lifecycle.shutdownTimeoutMS,
      providerDefaults.shutdownTimeoutMS,
      5_000,
    ), 5_000, { min: 0 }),
    healthCheckOnBoot: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'HEALTH_CHECK_ON_BOOT'),
      raw.healthCheckOnBoot,
      health.checkOnBoot,
      providerDefaults.health?.checkOnBoot,
      true,
    ), true),
    healthPing: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'HEALTH_PING'),
      raw.healthPing,
      health.ping,
      true,
    ), true),
    healthTimeoutMS: parseInteger(firstDefined(
      connectionEnvInt(name, defaultConnection, 'HEALTH_TIMEOUT_MS'),
      raw.healthTimeoutMS,
      raw.healthTimeoutMs,
      health.timeoutMS,
      health.timeoutMs,
      providerDefaults.health?.timeoutMS,
      2_000,
    ), 2_000, { min: 1 }),
    logCommands: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'LOG_COMMANDS'),
      raw.logCommands,
      observability.logCommands,
      false,
    ), false),
    logSlowCommands: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'LOG_SLOW_COMMANDS'),
      raw.logSlowCommands,
      observability.logSlowCommands,
      true,
    ), true),
    logCommandFailures: parseBool(firstDefined(
      connectionEnvBool(name, defaultConnection, 'LOG_COMMAND_FAILURES'),
      raw.logCommandFailures,
      observability.logCommandFailures,
      true,
    ), true),
    migrations: Object.freeze(deepMerge(providerDefaults.migrations || {}, raw.migrations || {})),
    gridfs: Object.freeze(gridfs),
    clientOptions,
  };

  return Object.freeze({
    ...settings,
    // V1 provider compatibility aliases. New code should prefer the canonical
    // *MS and redactedUri fields, but existing applications keep working.
    connectionName: name,
    url: uri,
    redactedUrl: settings.redactedUri,
    host: parsed.hosts.length === 1 ? parsed.hosts[0].host : parsed.hosts.map((entry) => entry.host),
    port: parsed.hosts.length === 1 ? parsed.hosts[0].port : null,
    username: username || parsed.username || null,
    authSource: authSource || null,
    tls: tls.enabled,
    minPoolSize: clientOptions.minPoolSize,
    maxPoolSize: clientOptions.maxPoolSize,
    maxConnecting: clientOptions.maxConnecting,
    waitQueueTimeoutMS: clientOptions.waitQueueTimeoutMS,
    maxIdleTimeMS: clientOptions.maxIdleTimeMS,
    readyTimeoutMs: settings.readyTimeoutMS,
    shutdownTimeoutMs: settings.shutdownTimeoutMS,
    healthTimeoutMs: settings.healthTimeoutMS,
    observabilityEnabled: clientOptions.observability?.enabled !== false,
    metricsEnabled: clientOptions.observability?.metrics !== false,
    emitEvents: clientOptions.observability?.emitEvents !== false,
    redactCommands: clientOptions.redactCommands !== false,
    redactFields: clientOptions.redactFields,
    slowCommandMS: clientOptions.slowCommandMS,
    retryReads: clientOptions.retryReads === true,
    retryWrites: clientOptions.retryWrites === true,
    retryAttempts: Number(clientOptions.retry?.retries ?? clientOptions.retries ?? 0),
    retryBaseDelayMS: Number(clientOptions.retry?.baseDelayMS ?? 25),
    retryMaxDelayMS: Number(clientOptions.retry?.maxDelayMS ?? 1_000),
    readPreference: clientOptions.readPreference,
    readConcern: clientOptions.readConcern,
    writeConcern: clientOptions.writeConcern,
  });
}

function normalizeProviderSettings(config, options = {}) {
  const environment = (env('APP_ENV') || env('NODE_ENV') || 'development').toLowerCase();
  const production = environment === 'production';
  const database = configGet(config, 'database', {}) || {};
  const rawmongo = deepMerge(
    configGet(config, 'mongo', {}) || {},
    configGet(config, 'rawmongo', {}) || {},
    options.config || {},
  );

  const defaultConnection = normalizeConnectionName(firstDefined(
    options.defaultConnection,
    env('MONGO_CONNECTION'),
    env('DB_CONNECTION'),
    rawmongo.default,
    rawmongo.connection,
    database.default,
    'mongodb',
  ));

  const providerDefaults = deepMerge(
    rawmongo.defaults || {},
    rawmongo.connectionDefaults || {},
    {
      enabled: firstDefined(envBool('MONGO_ENABLED'), rawmongo.enabled, true),
      profile: firstDefined(env('MONGO_PROFILE'), rawmongo.profile, production ? 'production' : 'compat'),
      eagerConnect: firstDefined(envBool('MONGO_EAGER_CONNECT'), rawmongo.eagerConnect, true),
      failFast: firstDefined(envBool('MONGO_FAIL_FAST'), rawmongo.failFast, production),
      readyTimeoutMS: firstDefined(envInt('MONGO_READY_TIMEOUT_MS'), rawmongo.readyTimeoutMS, rawmongo.readyTimeoutMs, 15_000),
      shutdownTimeoutMS: firstDefined(envInt('MONGO_SHUTDOWN_TIMEOUT_MS'), rawmongo.shutdownTimeoutMS, rawmongo.shutdownTimeoutMs, 5_000),
      appName: firstDefined(env('MONGO_APP_NAME'), rawmongo.appName, env('APP_NAME'), 'RawNode'),
      pool: rawmongo.pool,
      timeouts: rawmongo.timeouts,
      retry: rawmongo.retry,
      topology: rawmongo.topology,
      limits: rawmongo.limits,
      cursor: rawmongo.cursor,
      changeStream: rawmongo.changeStream,
      gridfs: rawmongo.gridfs,
      observability: rawmongo.observability,
      health: rawmongo.health,
      migrations: rawmongo.migrations,
      options: rawmongo.options,
      lifecycle: rawmongo.lifecycle,
      connectionDefaults: rawmongo.connectionDefaults,
    },
  );

  const databaseConnections = isPlainObject(database.connections) ? database.connections : {};
  const rawConnections = isPlainObject(rawmongo.connections) ? rawmongo.connections : {};
  const names = new Set([...Object.keys(databaseConnections), ...Object.keys(rawConnections), defaultConnection]);
  const connections = new Map();

  for (const rawName of names) {
    const name = normalizeConnectionName(rawName);
    const databaseConnection = databaseConnections[name] || {};
    const rawConnection = rawConnections[name] || {};
    const merged = deepMerge(databaseConnection, rawConnection);
    const driver = connectionDriver(merged, name === defaultConnection ? 'mongodb' : '');
    if (!MONGO_DRIVERS.has(driver)) continue;
    connections.set(name, normalizeConnectionSettings(name, merged, providerDefaults, { defaultConnection, production }));
  }

  if (!connections.has(defaultConnection)) {
    connections.set(defaultConnection, normalizeConnectionSettings(defaultConnection, {}, providerDefaults, { defaultConnection, production }));
  }

  const eagerList = firstDefined(
    envList('MONGO_EAGER_CONNECTIONS'),
    rawmongo.eagerConnections,
    rawmongo.lifecycle?.eagerConnections,
  );
  const eagerConnections = eagerList
    ? parseList(eagerList).filter((name) => connections.has(name))
    : Array.from(connections.values()).filter((entry) => entry.eagerConnect).map((entry) => entry.name);

  const defaultSettings = connections.get(defaultConnection);

  const settings = {
    enabled: parseBool(firstDefined(envBool('MONGO_ENABLED'), rawmongo.enabled, true), true),
    // Flatten the default connection exactly as the V1 manager exposed it.
    connectionName: defaultConnection,
    url: defaultSettings.url,
    redactedUrl: defaultSettings.redactedUrl,
    database: defaultSettings.database,
    host: defaultSettings.host,
    port: defaultSettings.port,
    username: defaultSettings.username,
    authSource: defaultSettings.authSource,
    profile: defaultSettings.profile,
    minPoolSize: defaultSettings.minPoolSize,
    maxPoolSize: defaultSettings.maxPoolSize,
    maxConnecting: defaultSettings.maxConnecting,
    waitQueueTimeoutMS: defaultSettings.waitQueueTimeoutMS,
    maxIdleTimeMS: defaultSettings.maxIdleTimeMS,
    tls: defaultSettings.tls,
    eagerConnect: defaultSettings.eagerConnect,
    readyTimeoutMS: defaultSettings.readyTimeoutMS,
    readyTimeoutMs: defaultSettings.readyTimeoutMs,
    shutdownTimeoutMS: defaultSettings.shutdownTimeoutMS,
    shutdownTimeoutMs: defaultSettings.shutdownTimeoutMs,
    healthCheckOnBoot: defaultSettings.healthCheckOnBoot,
    healthPing: defaultSettings.healthPing,
    healthTimeoutMS: defaultSettings.healthTimeoutMS,
    healthTimeoutMs: defaultSettings.healthTimeoutMs,
    observabilityEnabled: defaultSettings.observabilityEnabled,
    metricsEnabled: defaultSettings.metricsEnabled,
    emitEvents: defaultSettings.emitEvents,
    logCommands: defaultSettings.logCommands,
    logSlowCommands: defaultSettings.logSlowCommands,
    logCommandFailures: defaultSettings.logCommandFailures,
    redactCommands: defaultSettings.redactCommands,
    redactFields: defaultSettings.redactFields,
    slowCommandMS: defaultSettings.slowCommandMS,
    retryReads: defaultSettings.retryReads,
    retryWrites: defaultSettings.retryWrites,
    retryAttempts: defaultSettings.retryAttempts,
    retryBaseDelayMS: defaultSettings.retryBaseDelayMS,
    retryMaxDelayMS: defaultSettings.retryMaxDelayMS,
    readPreference: defaultSettings.readPreference,
    readConcern: defaultSettings.readConcern,
    writeConcern: defaultSettings.writeConcern,
    clientOptions: defaultSettings.clientOptions,
    environment,
    production,
    defaultConnection,
    connections,
    eagerConnections: Object.freeze(Array.from(new Set(eagerConnections))),
    bootConcurrency: parseInteger(firstDefined(envInt('MONGO_BOOT_CONCURRENCY'), rawmongo.bootConcurrency, 4), 4, { min: 1, max: 64 }),
    shutdownConcurrency: parseInteger(firstDefined(envInt('MONGO_SHUTDOWN_CONCURRENCY'), rawmongo.shutdownConcurrency, 4), 4, { min: 1, max: 64 }),
    bootSummary: parseBool(firstDefined(envBool('MONGO_BOOT_SUMMARY'), rawmongo.bootSummary, true), true),
    failFast: parseBool(firstDefined(envBool('MONGO_FAIL_FAST'), rawmongo.failFast, production), production),
    health: Object.freeze(deepMerge({
      checkOnBoot: true,
      ping: true,
      timeoutMS: 2_000,
      connectOnReadiness: true,
      includeOptional: false,
    }, rawmongo.health || {}, compactObject({
      checkOnBoot: envBool('MONGO_HEALTH_CHECK_ON_BOOT'),
      ping: envBool('MONGO_HEALTH_PING'),
      timeoutMS: envInt('MONGO_HEALTH_TIMEOUT_MS'),
      connectOnReadiness: envBool('MONGO_CONNECT_ON_READINESS'),
      includeOptional: envBool('MONGO_HEALTH_INCLUDE_OPTIONAL'),
    }))),
    observability: Object.freeze(deepMerge({
      emitEvents: true,
      includeStackInDevelopment: true,
    }, rawmongo.observability || {}, compactObject({
      emitEvents: envBool('MONGO_EMIT_EVENTS'),
    }))),
    commands: Object.freeze(deepMerge({
      enabled: true,
      doctor: true,
      lifecycle: true,
      migrations: true,
    }, rawmongo.commands || {}, compactObject({
      enabled: envBool('MONGO_COMMANDS_ENABLED'),
    }))),
    cache: Object.freeze(deepMerge({
      enabled: true,
      binding: 'cache',
      store: null,
      prefix: 'rawmongo:qcache',
      staleSeconds: 30,
      negativeTTLSeconds: 15,
    }, rawmongo.cache || {}, compactObject({
      enabled: envBool('MONGO_CACHE_ENABLED'),
      binding: env('MONGO_CACHE_BINDING'),
    }))),
    validation: Object.freeze(deepMerge({
      enabled: true,
      binding: 'validator.manager',
      extensionName: 'rawnode',
      default: true,
      options: {
        schemaDialect: 'rawmongo',
        preserveRawMongoSemantics: true,
      },
    }, rawmongo.validation || rawmongo.validator || {}, compactObject({
      enabled: firstDefined(envBool('MONGO_VALIDATOR_ENABLED'), envBool('VALIDATOR_DATABASE')),
      binding: env('MONGO_VALIDATOR_BINDING'),
      options: compactObject({
        schemaDialect: env('MONGO_VALIDATOR_SCHEMA_DIALECT'),
        preserveRawMongoSemantics: envBool('MONGO_VALIDATOR_PRESERVE_NATIVE'),
        externalOptions: envJson('MONGO_VALIDATOR_EXTERNAL_OPTIONS'),
      }),
    }))),
    context: Object.freeze(deepMerge({
      attachToRequest: true,
      trustConnectionHeader: false,
      trustTenantHeader: false,
      connectionHeader: 'x-mongo-connection',
      tenantHeader: 'x-tenant-id',
      requestIdHeaders: ['x-request-id'],
      correlationIdHeaders: ['x-correlation-id'],
      traceIdHeaders: ['traceparent', 'x-trace-id'],
    }, rawmongo.context || {})),
    bindings: Object.freeze(deepMerge({
      replaceCanonical: true,
      replaceLegacy: false,
      bindLegacyExports: true,
      bindEnterpriseExports: true,
      // Binding all 218 exports individually adds avoidable container churn.
      // The complete surface remains available through `RawMongo`/`rawmongo.api`.
      bindNamespacedExports: false,
    }, rawmongo.bindings || {})),
    extensions: Object.freeze(deepMerge({
      freezeOnBoot: production,
    }, rawmongo.extensions || {}, compactObject({
      freezeOnBoot: envBool('MONGO_FREEZE_EXTENSIONS'),
    }))),
    migrations: Object.freeze(deepMerge({
      path: rawmongo.migrationsPath || 'database/migrations',
    }, rawmongo.migrations || {}, compactObject({
      path: env('MONGO_MIGRATIONS_PATH'),
    }))),
  };

  return Object.freeze(settings);
}

function publicProviderSettings(settings) {
  return Object.freeze(redactSettings({
    enabled: settings.enabled,
    environment: settings.environment,
    production: settings.production,
    // V1-compatible default connection view.
    connectionName: settings.connectionName,
    url: settings.redactedUrl,
    redactedUrl: settings.redactedUrl,
    database: settings.database,
    host: settings.host,
    port: settings.port,
    username: settings.username,
    authSource: settings.authSource,
    profile: settings.profile,
    minPoolSize: settings.minPoolSize,
    maxPoolSize: settings.maxPoolSize,
    maxConnecting: settings.maxConnecting,
    waitQueueTimeoutMS: settings.waitQueueTimeoutMS,
    maxIdleTimeMS: settings.maxIdleTimeMS,
    tls: settings.tls,
    eagerConnect: settings.eagerConnect,
    readyTimeoutMS: settings.readyTimeoutMS,
    readyTimeoutMs: settings.readyTimeoutMs,
    shutdownTimeoutMS: settings.shutdownTimeoutMS,
    shutdownTimeoutMs: settings.shutdownTimeoutMs,
    failFast: settings.failFast,
    bootSummary: settings.bootSummary,
    healthCheckOnBoot: settings.healthCheckOnBoot,
    healthPing: settings.healthPing,
    healthTimeoutMS: settings.healthTimeoutMS,
    healthTimeoutMs: settings.healthTimeoutMs,
    observabilityEnabled: settings.observabilityEnabled,
    metricsEnabled: settings.metricsEnabled,
    emitEvents: settings.emitEvents,
    logCommands: settings.logCommands,
    logSlowCommands: settings.logSlowCommands,
    logCommandFailures: settings.logCommandFailures,
    redactCommands: settings.redactCommands,
    redactFields: settings.redactFields,
    slowCommandMS: settings.slowCommandMS,
    retryReads: settings.retryReads,
    retryWrites: settings.retryWrites,
    retryAttempts: settings.retryAttempts,
    retryBaseDelayMS: settings.retryBaseDelayMS,
    retryMaxDelayMS: settings.retryMaxDelayMS,
    readPreference: settings.readPreference,
    readConcern: settings.readConcern,
    writeConcern: settings.writeConcern,
    clientOptions: settings.clientOptions,
    defaultConnection: settings.defaultConnection,
    eagerConnections: settings.eagerConnections,
    bootConcurrency: settings.bootConcurrency,
    shutdownConcurrency: settings.shutdownConcurrency,
    bootSummary: settings.bootSummary,
    failFast: settings.failFast,
    health: redactSettings(settings.health),
    observability: redactSettings(settings.observability),
    commands: redactSettings(settings.commands),
    cache: redactSettings(settings.cache),
    validation: redactSettings(settings.validation),
    context: redactSettings(settings.context),
    bindings: redactSettings(settings.bindings),
    extensions: redactSettings(settings.extensions),
    migrations: redactSettings(settings.migrations),
    connections: Object.freeze(Object.fromEntries(
      Array.from(settings.connections, ([name, connection]) => [name, publicConnectionSettings(connection)]),
    )),
  }));
}

function publicConnectionSettings(settings) {
  return Object.freeze(redactSettings({
    ...settings,
    uri: settings.redactedUri,
    redactedUri: settings.redactedUri,
    clientOptions: settings.clientOptions,
  }));
}

function resolveHeader(req, names) {
  const headers = req?.headers || req?.raw?.headers || {};
  for (const name of Array.isArray(names) ? names : [names]) {
    if (!name) continue;
    const key = String(name).toLowerCase();
    const value = headers[key] ?? headers[name];
    if (Array.isArray(value)) {
      const first = value.find((entry) => normalizeString(entry));
      if (first !== undefined) return normalizeString(first);
    } else if (value !== undefined) return normalizeString(value);
  }
  return undefined;
}

function resolveCacheBackend(cache, options = {}) {
  if (!cache) return null;
  if (cache instanceof QueryCacheCoordinator) return cache;
  if (typeof cache.get === 'function' && (typeof cache.set === 'function' || typeof cache.put === 'function')) return cache;
  const store = options.store;
  if (store && typeof cache.store === 'function') {
    try {
      const value = cache.store(store);
      if (value) return value;
    } catch {}
  }
  if (typeof cache.repository === 'function') {
    try {
      const value = store ? cache.repository(store) : cache.repository();
      if (value) return value;
    } catch {}
  }
  return null;
}

function assertRawMongoContract() {
  const missing = REQUIRED_RAWMONGO_EXPORTS.filter((name) => RawMongo[name] == null);
  if (missing.length) {
    throw configurationError(
      `MongoServiceProvider requires the updated RawMongo module. Missing export(s): ${missing.join(', ')}.`,
      { details: { missing } },
    );
  }
  if (!BSON || typeof BSON.serialize !== 'function' || typeof BSON.deserialize !== 'function') {
    throw configurationError('MongoServiceProvider requires the RawNode binary BSON module at #bson.');
  }
}

/* -------------------------------------------------------------------------- */
/* One named connection                                                       */
/* -------------------------------------------------------------------------- */

export class RawMongoConnection extends EventEmitter {
  constructor(manager, settings, options = {}) {
    super();
    this.manager = manager;
    this.app = manager.app;
    this.logger = manager.logger;
    this.settings = settings;
    this.name = settings.name;
    this.state = CONNECTION_STATES.IDLE;
    this.lastError = null;
    this.connectedAt = null;
    this.closedAt = null;
    this._connectPromise = null;
    this._closePromise = null;
    this._connectAbortScope = null;
    this._ownedCacheCoordinator = null;
    this._resources = new Map();

    const factory = options.clientFactory || manager.options.clientFactory || ((uri, clientOptions) => new MongoClient(uri, clientOptions));
    this._client = options.client || factory(settings.uri, settings.clientOptions, settings);
    this.ownsClient = !options.client;
    this._doctor = new RawMongoDoctorCommand(() => this._client, {
      dbName: settings.database,
      migrationsPath: settings.migrations?.path || manager.settings.migrations.path,
    });

    this._bindClientEvents();
  }

  client() { return this._client; }
  profile() { return this._client?.options?.profile || this.settings.profile; }
  capabilities() { return this._client?.capabilities?.() || null; }
  isConnected() { return this._client?.connected === true || this._client?.s?.connected === true; }
  isReady() { return this.state === CONNECTION_STATES.READY && this.isConnected(); }

  db(database = undefined, options = {}) {
    const name = database || this.settings.database;
    const cacheable = database === undefined && (!options || Object.keys(options).length === 0);
    const key = cacheable ? `db:${name}` : null;
    if (key && this._resources.has(key)) return this._resources.get(key);
    const db = this._client.db(name, options);
    if (key) this._resources.set(key, db);
    return db;
  }

  collection(name, options = {}) {
    if (!name) throw new TypeError('mongo.collection(name): collection name is required.');
    const database = options.database || options.dbName || this.settings.database;
    const { database: _database, dbName: _dbName, connection: _connection, ...collectionOptions } = options;
    return this.db(database).collection(name, collectionOptions);
  }

  admin(database = undefined) {
    const key = `admin:${database || this.settings.database}`;
    if (!this._resources.has(key)) this._resources.set(key, new Admin(this.db(database)));
    return this._resources.get(key);
  }

  schema(options = {}) {
    const normalized = typeof options === 'string' ? { database: options } : options;
    const database = normalized.database || normalized.dbName || this.settings.database;
    const key = normalized.fresh ? null : `schema:${database}`;
    if (key && this._resources.has(key)) return this._resources.get(key);
    const schema = typeof SchemaManager === 'function'
      ? new SchemaManager(this._client, { dbName: database, database, ...normalized })
      : Schema;
    if (key) this._resources.set(key, schema);
    return schema;
  }

  migrator(options = {}) {
    const normalized = typeof options === 'string' ? { database: options } : options;
    const database = normalized.database || normalized.dbName || this.settings.database;
    const merged = {
      ...this.manager.settings.migrations,
      ...this.settings.migrations,
      ...normalized,
      dbName: database,
      database,
      logger: normalized.logger || this.logger,
    };
    const cacheable = normalized.fresh !== true && Object.keys(normalized).every((key) => ['database', 'dbName'].includes(key));
    const key = cacheable ? `migrator:${database}` : null;
    if (key && this._resources.has(key)) return this._resources.get(key);
    const migrator = new Migrator(this._client, merged);
    if (key) this._resources.set(key, migrator);
    return migrator;
  }

  gridfs(options = {}) {
    const explicitOptions = typeof options === 'string' ? { database: options } : options;
    const normalized = explicitOptions || {};
    const database = normalized.database || normalized.dbName || this.settings.database;
    const bucketOptions = { ...this.settings.gridfs, ...normalized };
    delete bucketOptions.database;
    delete bucketOptions.dbName;
    const cacheable = typeof options !== 'string' && Object.keys(normalized).length === 0;
    const key = cacheable ? `gridfs:${database}` : null;
    if (key && this._resources.has(key)) return this._resources.get(key);
    const bucket = new GridFSBucket(this.db(database), bucketOptions);
    if (key) this._resources.set(key, bucket);
    return bucket;
  }

  command(command, options = {}) {
    const database = options.database || options.dbName || this.settings.database;
    return this._client.executeCommand(database, command, options);
  }

  async ping(options = {}) {
    await this.ready({ signal: options.signal });
    return this.command({ ping: 1 }, {
      retryReads: false,
      timeoutMS: options.timeoutMS ?? this.settings.healthTimeoutMS,
      ...options,
    });
  }

  startSession(options = {}) {
    return this._client.startSession(options);
  }

  async withSession(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('mongo.withSession(callback) expects a function.');
    await this.ready({ signal: options.signal, timeoutMS: options.timeoutMS });
    return this._client.withSession(
      (session) => this.context({ session }, () => callback(session, this)),
      options,
    );
  }

  async transaction(callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('mongo.transaction(callback) expects a function.');
    await this.ready({ signal: options.signal, timeoutMS: options.timeoutMS });
    return this._client.withTransaction(
      (session) => this.context({ session }, () => callback(session, this)),
      options,
    );
  }

  watch(pipeline = [], options = {}) {
    return this._client.watch(pipeline, options);
  }

  context(context, callback) {
    return runMongoContext({ ...(getMongoContext?.() || {}), connectionName: this.name, mongoConnection: this.name, ...context }, callback);
  }

  useCommandMiddleware(fn) {
    this._client.useCommandMiddleware(fn);
    return this;
  }

  registerExtension(kind, name, value, options = {}) {
    this._client.registerExtension(kind, name, value, options);
    return this;
  }

  freezeExtensions(kind = null) {
    this._client.freezeExtensions?.(kind);
    return this;
  }

  async connect(options = {}) {
    if (!this.settings.enabled || !this.manager.settings.enabled) return this._client;
    if (this.isConnected()) {
      this._setState(CONNECTION_STATES.READY);
      return this._client;
    }
    if (this._connectPromise) return this._connectPromise;
    if (this._closePromise) await this._closePromise.catch(() => {});

    this.manager._closed = false;
    const timeoutMS = options.timeoutMS ?? this.settings.readyTimeoutMS;
    const scope = createAbortScope(timeoutMS, options.signal, `RawMongo connection '${this.name}'`);
    this._connectAbortScope = scope;
    this._setState(CONNECTION_STATES.CONNECTING);
    this.lastError = null;
    const startedAt = Date.now();

    this._dispatch('mongo:connection-manager:connecting', {
      timeoutMS,
      profile: this.settings.profile,
    });
    this._dispatch('mongo:connecting', { timeoutMS, profile: this.settings.profile });

    const operation = (async () => {
      try {
        await this._client.connect({ signal: scope.signal });
        this.connectedAt = new Date();
        this.closedAt = null;
        this.lastError = null;
        this._setState(CONNECTION_STATES.READY);
        this._wireDefaultFacade();
        this._dispatch('mongo:connection-manager:ready', {
          durationMS: Date.now() - startedAt,
          capabilities: this.capabilities(),
        });
        this._dispatch('mongo:ready', {
          durationMs: Date.now() - startedAt,
          capabilities: this.capabilities(),
        });
        return this._client;
      } catch (error) {
        const normalized = scope.timedOut
          ? timeoutError(`RawMongo connection '${this.name}' did not become ready within ${timeoutMS}ms.`, {
              cause: error,
              phase: 'providerConnect',
              details: { connection: this.name },
            })
          : error;
        this.lastError = normalized;
        this._setState(this.isConnected() ? CONNECTION_STATES.DEGRADED : CONNECTION_STATES.FAILED);
        this._dispatch('mongo:connection-manager:failed', { error: safeError(normalized) });
        this._dispatch('mongo:connect-failed', { error: safeError(normalized) });
        throw normalized;
      } finally {
        scope.cleanup();
        if (this._connectAbortScope === scope) this._connectAbortScope = null;
      }
    })();

    this._connectPromise = operation;
    try {
      return await operation;
    } finally {
      if (this._connectPromise === operation) this._connectPromise = null;
    }
  }

  ready(options = {}) { return this.connect(options); }

  async reconnect(options = {}) {
    await this.close({ ...options, force: options.force ?? true, reason: options.reason || 'reconnect' });
    return this.connect(options);
  }

  async close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.state === CONNECTION_STATES.CLOSED && !this.isConnected()) return;
    this._setState(CONNECTION_STATES.CLOSING);
    this._connectAbortScope?.abort(timeoutError(`RawMongo connection '${this.name}' is shutting down.`, { phase: 'shutdown' }));

    const operation = (async () => {
      if (this._connectPromise) await this._connectPromise.catch(() => {});
      const shouldCloseClient = this.ownsClient
        || options.force === true
        || this.manager.options.closeInjectedClients === true;
      try {
        if (shouldCloseClient) {
          await raceTimeout(
            Promise.resolve(this._client.close({ timeoutMS: options.timeoutMS ?? this.settings.shutdownTimeoutMS })),
            options.timeoutMS ?? this.settings.shutdownTimeoutMS,
            `RawMongo connection '${this.name}' shutdown`,
          );
        }
      } finally {
        this.closedAt = new Date();
        this._resources.clear();
        this._setState(shouldCloseClient || !this.isConnected()
          ? CONNECTION_STATES.CLOSED
          : CONNECTION_STATES.READY);
        this._dispatch(shouldCloseClient ? 'mongo:connection-manager:closed' : 'mongo:connection-manager:released', {
          reason: options.reason || 'shutdown',
          clientClosed: shouldCloseClient,
        });
      }
    })();

    this._closePromise = operation;
    try {
      return await operation;
    } finally {
      if (this._closePromise === operation) this._closePromise = null;
    }
  }

  async health(options = {}) {
    if (!this.settings.enabled || !this.manager.settings.enabled) {
      return {
        ok: true,
        enabled: false,
        connection: this.name,
        state: this.state,
        connected: false,
        required: this.settings.required,
      };
    }

    if (options.connect === true && !this.isConnected()) {
      try { await this.connect({ timeoutMS: options.timeoutMS, signal: options.signal }); }
      catch (error) {
        return {
          ok: false,
          enabled: true,
          connection: this.name,
          state: this.state,
          connected: false,
          required: this.settings.required,
          error: safeError(error),
        };
      }
    }

    if (!this.isConnected()) {
      return {
        ok: false,
        enabled: true,
        connection: this.name,
        state: this.state,
        connected: false,
        required: this.settings.required,
        error: this.lastError ? safeError(this.lastError) : { message: 'RawMongo client is not connected.' },
      };
    }

    const result = await this._client.health({
      ping: options.ping ?? this.settings.healthPing,
      timeoutMS: options.timeoutMS ?? this.settings.healthTimeoutMS,
      ...options,
    });
    return {
      ...result,
      enabled: true,
      connection: this.name,
      state: this.state,
      required: this.settings.required,
    };
  }

  liveness() {
    return {
      ok: this.state !== CONNECTION_STATES.CLOSING,
      connection: this.name,
      state: this.state,
      enabled: this.settings.enabled,
      connected: this.isConnected(),
    };
  }

  readiness(options = {}) {
    return this.health({
      connect: options.connect ?? this.manager.settings.health.connectOnReadiness,
      ping: options.ping ?? true,
      ...options,
    });
  }

  metrics() { return this._client.metrics?.() || null; }
  prometheus() { return this._client.exportPrometheus?.() || ''; }
  doctor() { return this._doctor; }

  diagnostics() {
    return {
      connection: this.name,
      state: this.state,
      connected: this.isConnected(),
      connectedAt: this.connectedAt?.toISOString?.() || null,
      closedAt: this.closedAt?.toISOString?.() || null,
      lastError: safeError(this.lastError),
      settings: publicConnectionSettings(this.settings),
      client: this._client.diagnostics?.() || null,
    };
  }

  async inspect(options = {}) {
    return {
      health: await this.health({ ping: options.ping !== false, connect: options.connect === true }),
      capabilities: this.capabilities(),
      metrics: this.metrics(),
      diagnostics: this.diagnostics(),
    };
  }

  async rotateCredentials(credentials, options = {}) {
    await this._client.rotateCredentials(credentials, options);
    this._dispatch('mongo:connection-manager:credentials-rotated', {
      authSource: credentials?.authSource || null,
      mechanism: credentials?.mechanism || null,
    });
    return this;
  }

  async rotateTlsContext(tlsOptions, options = {}) {
    await this._client.rotateTlsContext(tlsOptions, options);
    this._dispatch('mongo:connection-manager:tls-rotated', {
      servername: tlsOptions?.servername || null,
      rejectUnauthorized: tlsOptions?.rejectUnauthorized !== false,
    });
    return this;
  }

  setQueryCache(cache, options = {}) {
    this._client.setQueryCache(cache, options);
    if (this.name === this.manager.settings.defaultConnection) Model.setCache(this._client.queryCache || cache);
    return this._client.queryCache || cache;
  }

  setValidator(adapter, options = {}) {
    const name = options.name || this.manager.settings.validation.extensionName || 'rawnode';
    const registry = this._client.extensions?.validators;
    if (registry?.has?.(name)) registry.unregister(name);
    this._client.registerExtension('validators', name, adapter, { replace: true });
    if (this.name === this.manager.settings.defaultConnection && options.default !== false) {
      Model.useRegisteredValidator(name);
    }
    return adapter;
  }

  snapshot() {
    return Object.freeze({
      name: this.name,
      state: this.state,
      enabled: this.settings.enabled,
      required: this.settings.required,
      connected: this.isConnected(),
      database: this.settings.database,
      profile: this.profile(),
      uri: this.settings.redactedUri,
      connectedAt: this.connectedAt?.toISOString?.() || null,
      lastError: safeError(this.lastError),
    });
  }

  _setState(state) {
    if (this.state === state) return;
    const previous = this.state;
    this.state = state;
    this.emit('stateChanged', { connection: this.name, previous, state });
    this._dispatch('mongo:connection-manager:state-changed', { previous, state });
  }

  _wireDefaultFacade() {
    // MongoClient.connect() updates RawMongo's process-global compatibility
    // facades. Named connections may finish in any order, so always restore the
    // configured default client after every connection transition.
    const connection = this.manager.default();
    const client = connection.client();
    Mongo.setApplication(this.app);
    Mongo.setClient(client, { dbName: connection.settings.database });
    Mongo.setDbName(connection.settings.database);
    Model.setClient(client);
    Model._dbName = connection.settings.database;
    if (client.queryCache) Model.setCache(client.queryCache);
  }

  _dispatch(eventName, payload = {}) {
    const base = {
      connection: this.name,
      database: this.settings.database,
      uri: this.settings.redactedUri,
      state: this.state,
    };
    dispatch(this.manager.events, eventName, safePayload({ ...base, ...payload }));
  }

  _shouldBindClientEvent(clientEvent) {
    const emitEvents = this.settings.observability?.emitEvents !== false;

    // State and fault events are required for lifecycle correctness even when
    // the high-volume application event bridge is disabled.
    if (['connected', 'closed', 'error', 'topologyError', 'serverError', 'extensionError'].includes(clientEvent)) {
      return true;
    }

    if (clientEvent === 'commandStarted') return emitEvents || this.settings.logCommands;
    if (clientEvent === 'commandSlow') return emitEvents || this.settings.logSlowCommands;
    if (clientEvent === 'commandFailed') return emitEvents || this.settings.logCommandFailures;

    return emitEvents;
  }

  _bindClientEvents() {
    if (!this._client || typeof this._client.on !== 'function') return;
    for (const [clientEvent, publicEvent] of Object.entries(CLIENT_EVENT_MAP)) {
      if (!this._shouldBindClientEvent(clientEvent)) continue;
      this._client.on(clientEvent, (payload = {}) => {
        if (clientEvent === 'connected') this._setState(CONNECTION_STATES.READY);
        if (clientEvent === 'closed' && this.state !== CONNECTION_STATES.CLOSING) this._setState(CONNECTION_STATES.IDLE);
        const normalized = safePayload({
          ...(isPlainObject(payload) ? payload : { value: payload }),
          connection: this.name,
          database: this.settings.database,
          uri: this.settings.redactedUri,
        });
        dispatch(this.manager.events, publicEvent, normalized);
        const legacyEvent = LEGACY_CLIENT_EVENT_MAP[clientEvent];
        if (legacyEvent && legacyEvent !== publicEvent) dispatch(this.manager.events, legacyEvent, normalized);
        this.emit(clientEvent, normalized);

        if (clientEvent === 'commandStarted' && this.settings.logCommands) {
          log(this.logger, 'debug', `[RawMongo:${this.name}] command started`, normalized);
        } else if (clientEvent === 'commandSlow' && this.settings.logSlowCommands) {
          log(this.logger, 'warn', `[RawMongo:${this.name}] slow command`, normalized);
        } else if (clientEvent === 'commandFailed' && this.settings.logCommandFailures) {
          log(this.logger, 'warn', `[RawMongo:${this.name}] command failed`, normalized);
        } else if (['error', 'topologyError', 'serverError'].includes(clientEvent)) {
          log(this.logger, 'error', `[RawMongo:${this.name}] ${clientEvent}`, normalized);
        }
      });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Multi-connection manager                                                   */
/* -------------------------------------------------------------------------- */

export class RawMongoManager extends EventEmitter {
  constructor(app, settings, options = {}) {
    super();
    this.app = app;
    this.settings = settings;
    this.options = options;
    this.logger = options.logger || resolveLogger(app);
    this._events = options.events || null;
    this._connections = new Map();
    this._cacheCoordinators = new Map();
    this._closed = false;

    for (const [name, connectionSettings] of settings.connections) {
      const supplied = options.clients?.[name] || (name === settings.defaultConnection ? options.client : null);
      this._connections.set(name, new RawMongoConnection(this, connectionSettings, {
        client: supplied,
        clientFactory: options.clientFactory,
      }));
    }
  }

  get defaultConnectionName() { return this.settings.defaultConnection; }
  get size() { return this._connections.size; }
  get events() {
    if (this.settings.observability.emitEvents === false) return null;
    if (!this._events) this._events = resolveEvents(this.app);
    return this._events;
  }

  names() { return Object.freeze(Array.from(this._connections.keys())); }
  connections() { return Object.freeze(Object.fromEntries(this._connections)); }
  has(name) { return this._connections.has(String(name)); }

  currentConnectionName(explicit = undefined) {
    if (explicit) return String(explicit);
    const context = getMongoContext?.() || {};
    return String(context.mongoConnection || context.connectionName || context.connection || this.settings.defaultConnection);
  }

  connection(name = undefined) {
    const resolved = this.currentConnectionName(name);
    const connection = this._connections.get(resolved);
    if (!connection) {
      throw configurationError(`MongoDB connection '${resolved}' is not configured.`, {
        details: { available: this.names() },
      });
    }
    return connection;
  }

  default() { return this.connection(this.settings.defaultConnection); }
  client(name = undefined) { return this.connection(name).client(); }
  isConnected(name = undefined) { return this.connection(name).isConnected(); }
  validator() { return Validator; }

  db(database = undefined, options = {}) {
    if (isPlainObject(database)) {
      options = database;
      database = options.database || options.dbName;
    }
    return this.connection(options.connection).db(database, options);
  }

  collection(name, options = {}) {
    return this.connection(options.connection).collection(name, options);
  }

  admin(options = {}) {
    if (typeof options === 'string') return this.connection().admin(options);
    return this.connection(options.connection).admin(options.database || options.dbName);
  }

  schema(options = undefined) {
    // V1 returned the static Schema facade when called without arguments.
    if (options === undefined) return Schema;
    return this.schemaManager(options);
  }

  schemaManager(options = {}) {
    if (typeof options === 'string') return this.connection().schema(options);
    return this.connection(options.connection).schema(options);
  }

  migrator(options = {}) {
    if (typeof options === 'string') return this.connection().migrator(options);
    return this.connection(options.connection).migrator(options);
  }

  gridfs(options = {}) {
    if (typeof options === 'string') return this.connection().gridfs(options);
    return this.connection(options.connection).gridfs(options);
  }

  command(command, options = {}) {
    return this.connection(options.connection).command(command, options);
  }

  ping(options = {}) {
    return this.connection(options.connection).ping(options);
  }

  startSession(options = {}) {
    const { connection, ...sessionOptions } = options || {};
    return this.connection(connection).startSession(sessionOptions);
  }

  withSession(callback, options = {}) {
    const { connection, ...sessionOptions } = options || {};
    return this.connection(connection).withSession(callback, sessionOptions);
  }

  transaction(callback, options = {}) {
    const { connection, ...transactionOptions } = options || {};
    return this.connection(connection).transaction(callback, transactionOptions);
  }

  watch(pipeline = [], options = {}) {
    const { connection, ...watchOptions } = options || {};
    return this.connection(connection).watch(pipeline, watchOptions);
  }

  connect(nameOrOptions = undefined, maybeOptions = {}) {
    if (typeof nameOrOptions === 'string') return this.connection(nameOrOptions).connect(maybeOptions);
    const options = nameOrOptions || {};
    return this.connection(options.connection).connect(options);
  }

  ready(nameOrOptions = undefined, maybeOptions = {}) {
    return this.connect(nameOrOptions, maybeOptions);
  }

  async connectAll(options = {}) {
    const names = options.names || this.names();
    const selected = Array.from(names).map((name) => this.connection(name));
    const results = await mapConcurrent(selected, options.concurrency || this.settings.bootConcurrency, async (connection) => {
      if (!connection.settings.enabled) return { name: connection.name, status: 'disabled' };
      try {
        await connection.connect({ timeoutMS: options.timeoutMS, signal: options.signal });
        return { name: connection.name, status: 'ready' };
      } catch (error) {
        const result = { name: connection.name, status: 'failed', error: safeError(error) };
        if (options.failFast === true || connection.settings.failFast) throw Object.assign(error, { connectionResult: result });
        return result;
      }
    });
    return Object.freeze(results);
  }

  async close(nameOrOptions = undefined, maybeOptions = {}) {
    if (arguments.length === 0) return this.default().close();
    if (typeof nameOrOptions === 'string') return this.connection(nameOrOptions).close(maybeOptions);
    const options = nameOrOptions || {};
    if (options.all === true) return this.closeAll(options);
    return this.connection(options.connection).close(options);
  }

  async closeAll(options = {}) {
    const connections = Array.from(this._connections.values()).reverse();
    const results = await mapConcurrent(connections, options.concurrency || this.settings.shutdownConcurrency, async (connection) => {
      try {
        await connection.close({ timeoutMS: options.timeoutMS, reason: options.reason || 'shutdown' });
        return { name: connection.name, status: 'closed' };
      } catch (error) {
        log(this.logger, 'warn', `[RawMongo:${connection.name}] close failed`, safeError(error));
        return { name: connection.name, status: 'failed', error: safeError(error) };
      }
    });

    for (const coordinator of this._cacheCoordinators.values()) {
      try { await coordinator.close?.(); } catch {}
    }
    this._cacheCoordinators.clear();
    this._closed = true;
    return Object.freeze(results);
  }

  async reconnect(name = undefined, options = {}) {
    return this.connection(name).reconnect(options);
  }

  async purge(name = undefined, options = {}) {
    const resolved = this.currentConnectionName(name);
    if (resolved === this.settings.defaultConnection && options.allowDefault !== true) {
      throw configurationError('The default MongoDB connection cannot be purged without allowDefault: true.');
    }
    const connection = this.connection(resolved);
    await connection.close({ reason: 'purge', ...options });
    this._connections.delete(resolved);
    const coordinator = this._cacheCoordinators.get(resolved);
    if (coordinator) {
      try { await coordinator.close?.(); } catch {}
      this._cacheCoordinators.delete(resolved);
    }
    return true;
  }

  async using(name, callback, context = {}) {
    if (typeof callback !== 'function') throw new TypeError('mongo.using(name, callback) expects a function.');
    const connection = this.connection(name);
    const current = getMongoContext?.() || {};
    return runMongoContext(
      { ...current, ...context, connectionName: name, mongoConnection: name },
      () => callback(connection),
    );
  }

  context(context, callback) {
    return runMongoContext({ ...(getMongoContext?.() || {}), ...context }, callback);
  }

  getContext() { return getMongoContext(); }
  setContextValue(key, value) { return setMongoContextValue(key, value); }

  useCommandMiddleware(fn, options = {}) {
    if (options.connection) this.connection(options.connection).useCommandMiddleware(fn);
    else for (const connection of this._connections.values()) connection.useCommandMiddleware(fn);
    return this;
  }

  registerExtension(kind, name, value, options = {}) {
    if (options.connection) this.connection(options.connection).registerExtension(kind, name, value, options);
    else for (const connection of this._connections.values()) connection.registerExtension(kind, name, value, options);
    return this;
  }

  freezeExtensions(kind = null, options = {}) {
    if (options.connection) this.connection(options.connection).freezeExtensions(kind);
    else for (const connection of this._connections.values()) connection.freezeExtensions(kind);
    return this;
  }

  async rotateCredentials(credentials, options = {}) {
    return this.connection(options.connection).rotateCredentials(credentials, options);
  }

  async rotateTlsContext(tlsOptions, options = {}) {
    return this.connection(options.connection).rotateTlsContext(tlsOptions, options);
  }

  async health(options = {}) {
    return this.connection(options.connection).health(options);
  }

  async healthAll(options = {}) {
    const includeOptional = options.includeOptional ?? this.settings.health.includeOptional;
    const connections = Array.from(this._connections.values()).filter((connection) => includeOptional || connection.settings.required);
    const entries = await mapConcurrent(connections, options.concurrency || this.settings.bootConcurrency, async (connection) => [
      connection.name,
      await connection.health(options),
    ]);
    const results = Object.fromEntries(entries);
    const ok = entries.every(([, result]) => result.ok || result.required === false);
    return Object.freeze({ ok, connections: Object.freeze(results), checkedAt: new Date().toISOString() });
  }

  liveness(options = {}) {
    const entries = Array.from(this._connections.values(), (connection) => [connection.name, connection.liveness(options)]);
    return Object.freeze({
      ok: !this._closed && entries.every(([, result]) => result.ok),
      connections: Object.freeze(Object.fromEntries(entries)),
      checkedAt: new Date().toISOString(),
    });
  }

  readiness(options = {}) {
    return this.healthAll({ connect: options.connect ?? this.settings.health.connectOnReadiness, ping: true, ...options });
  }

  metrics(options = {}) {
    if (options.all === true) return this.metricsAll();
    return this.connection(options.connection).metrics();
  }

  metricsAll() {
    return Object.freeze(Object.fromEntries(
      Array.from(this._connections, ([name, connection]) => [name, connection.metrics()]),
    ));
  }

  prometheus(options = {}) {
    if (options.all === true) return this.prometheusAll();
    return this.connection(options.connection).prometheus();
  }

  prometheusAll() {
    return Array.from(this._connections.values(), (connection) => connection.prometheus()).filter(Boolean).join('\n');
  }

  diagnostics(options = {}) {
    if (options.all === true) return this.diagnosticsAll();
    const connection = this.connection(options.connection);
    const base = connection.diagnostics();
    return {
      ...(base.client || {}),
      manager: {
        connected: connection.isConnected(),
        connectionName: connection.name,
        database: connection.settings.database,
        eagerConnect: connection.settings.eagerConnect,
        failFast: connection.settings.failFast,
        healthCheckOnBoot: connection.settings.healthCheckOnBoot,
        state: connection.state,
        configuredConnections: this.names(),
      },
      connection: base,
      settings: publicConnectionSettings(connection.settings),
    };
  }

  diagnosticsAll() {
    return {
      settings: publicProviderSettings(this.settings),
      connections: Object.fromEntries(
        Array.from(this._connections, ([name, connection]) => [name, connection.diagnostics()]),
      ),
      context: safePayload(getMongoContext?.() || {}),
      cache: Object.fromEntries(
        Array.from(this._cacheCoordinators, ([name, coordinator]) => [name, coordinator.snapshot?.() || null]),
      ),
    };
  }

  doctor(options = {}) {
    return this.connection(options.connection).doctor();
  }

  async inspect(options = {}) {
    if (options.all === true) {
      return {
        health: await this.healthAll({ ping: options.ping !== false, connect: options.connect === true }),
        liveness: this.liveness(),
        readiness: await this.readiness({ connect: options.connect === true }),
        metrics: this.metricsAll(),
        diagnostics: this.diagnosticsAll(),
      };
    }
    const connection = this.connection(options.connection);
    return {
      health: await connection.health({ ping: options.ping !== false, connect: options.connect === true }),
      metrics: connection.metrics(),
      diagnostics: this.diagnostics({ connection: connection.name }),
    };
  }

  async wireCache(cache, options = {}) {
    if (!cache || options.enabled === false) return false;
    const backend = resolveCacheBackend(cache, options);
    if (!backend) {
      Model.setCache(cache);
      log(this.logger, 'warn', '[RawMongo] Cache binding does not expose get/set; legacy Model cache wiring was retained without query-cache coordination.');
      return false;
    }

    for (const connection of this._connections.values()) {
      let coordinator;
      if (backend instanceof QueryCacheCoordinator) coordinator = backend;
      else {
        coordinator = new QueryCacheCoordinator(backend, {
          ...options,
          prefix: `${options.prefix || 'rawmongo:qcache'}:${connection.name}`,
        });
        this._cacheCoordinators.set(connection.name, coordinator);
      }
      connection.setQueryCache(coordinator);
    }
    const defaultCache = this.default().client().queryCache;
    if (defaultCache) Model.setCache(defaultCache);
    return true;
  }

  wireValidator(validator, options = {}) {
    if (!validator || options.enabled === false || typeof createRawNodeValidatorAdapter !== 'function') return false;
    const adapter = createRawNodeValidatorAdapter(validator, options.options || {});
    for (const connection of this._connections.values()) {
      connection.setValidator(adapter, {
        name: options.extensionName || 'rawnode',
        default: options.default !== false,
      });
    }
    return true;
  }

  snapshot() {
    return Object.freeze({
      enabled: this.settings.enabled,
      closed: this._closed,
      defaultConnection: this.settings.defaultConnection,
      connections: Object.freeze(Object.fromEntries(
        Array.from(this._connections, ([name, connection]) => [name, connection.snapshot()]),
      )),
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Health/context integrations and commands                                   */
/* -------------------------------------------------------------------------- */

export class MongoHealthCheck {
  constructor(manager) {
    this.name = 'mongo';
    this.manager = manager;
  }
  check(options = {}) { return this.manager.healthAll(options); }
  liveness(options = {}) { return this.manager.liveness(options); }
  readiness(options = {}) { return this.manager.readiness(options); }
  snapshot() { return this.manager.snapshot(); }
}

export class MongoContextMiddleware {
  constructor(manager, options = {}) {
    this.manager = manager;
    this.options = options;
  }

  handle(req, _res, next) {
    const current = getMongoContext?.() || {};
    const requestId = firstDefined(
      req?.id,
      req?.requestId,
      resolveHeader(req, this.options.requestIdHeaders),
      current.requestId,
    );
    const correlationId = firstDefined(
      req?.correlationId,
      resolveHeader(req, this.options.correlationIdHeaders),
      current.correlationId,
      requestId,
    );
    const traceHeader = resolveHeader(req, this.options.traceIdHeaders);
    const traceId = firstDefined(req?.traceId, traceHeader?.split('-')?.[1], traceHeader, current.traceId);
    const tenantId = firstDefined(
      req?.tenant?.id,
      req?.tenantId,
      req?.user?.tenant_id,
      this.options.trustTenantHeader ? resolveHeader(req, this.options.tenantHeader) : undefined,
      current.tenantId,
    );
    const connectionName = firstDefined(
      req?.mongoConnection,
      this.options.trustConnectionHeader ? resolveHeader(req, this.options.connectionHeader) : undefined,
      current.mongoConnection,
      current.connectionName,
      this.manager.settings.defaultConnection,
    );

    this.manager.connection(connectionName);
    if (this.options.attachToRequest !== false && req) {
      req.mongo = this.manager;
      req.mongoConnection = connectionName;
      req.db = this.manager.connection(connectionName).db();
    }

    return this.manager.context({
      ...current,
      requestId,
      correlationId,
      traceId,
      tenantId,
      connectionName,
      mongoConnection: connectionName,
    }, () => next());
  }
}

class MongoPingCommand {
  constructor(manager) {
    this.signature = 'mongo:ping {--connection=} {--all}';
    this.description = 'Ping the default, named, or every configured RawMongo connection.';
    this.manager = manager;
  }
  async handle(args = {}, io = console) {
    if (args.all === true) {
      const output = {};
      for (const name of this.manager.names()) {
        try { output[name] = await this.manager.ping({ connection: name, timeoutMS: args.timeoutMS }); }
        catch (error) { output[name] = { ok: false, error: safeError(error) }; }
      }
      return jsonOutput(io, output);
    }
    const result = await this.manager.ping({ connection: args.connection, timeoutMS: args.timeoutMS });
    return jsonOutput(io, result);
  }
}

class MongoConnectionsCommand {
  constructor(manager) {
    this.signature = 'mongo:connections {--health} {--connect}';
    this.description = 'List configured RawMongo connections, states, profiles, health and topology summaries.';
    this.manager = manager;
  }
  async handle(args = {}, io = console) {
    const result = args.health === true
      ? await this.manager.healthAll({ connect: args.connect === true, ping: true })
      : this.manager.snapshot();
    return jsonOutput(io, result);
  }
}

class MongoReconnectCommand {
  constructor(manager) {
    this.signature = 'mongo:reconnect {connection?}';
    this.description = 'Gracefully reconnect a named RawMongo connection.';
    this.manager = manager;
  }
  async handle(args = {}, io = console) {
    const connection = args.connection || args.name || this.manager.defaultConnectionName;
    await this.manager.reconnect(connection, { reason: 'console', timeoutMS: args.timeoutMS });
    return jsonOutput(io, { ok: true, connection, state: this.manager.connection(connection).state });
  }
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class RawMongoServiceProvider extends ServiceProvider {
  static dependencies = ['app'];
  static priority = 1;

  constructor(app, options = {}) {
    super(app);
    this.options = options;
    this._settings = null;
    this._manager = null;
    this._bootPromise = null;
    this._teardownPromise = null;
    this._booted = false;
  }

  register() {
    assertRawMongoContract();
    const config = safeResolve(this.app, 'config');
    if (!config) throw configurationError('MongoServiceProvider requires the config service to be registered first.');

    const settings = normalizeProviderSettings(config, this.options);
    const manager = new RawMongoManager(this.app, settings, {
      ...this.options,
      logger: resolveLogger(this.app),
    });
    this._settings = settings;
    this._manager = manager;

    this._wireDefaultFacades(manager);
    this._bindManagerServices(manager, settings);
    this._bindRawMongoSurface(settings);
    this._bindCommands(manager, settings);
    this._bindApplicationHelpers(manager);
    installDataStudio(this.app, { provider: this, mongoManager: manager, settings });

    dispatch(manager.events, 'mongo:provider:registered', {
      defaultConnection: settings.defaultConnection,
      connections: manager.names(),
      eagerConnections: settings.eagerConnections,
      settings: publicProviderSettings(settings),
    });
  }

  async boot() {
    if (this._bootPromise) return this._bootPromise;
    const operation = this._boot();
    this._bootPromise = operation;
    try {
      return await operation;
    } finally {
      if (this._bootPromise === operation) this._bootPromise = null;
    }
  }

  async _boot() {
    const manager = this._manager || safeResolve(this.app, 'mongo');
    if (!manager) throw configurationError('MongoServiceProvider booted before its manager binding was registered.');
    const settings = manager.settings;
    const logger = manager.logger;

    dispatch(manager.events, 'mongo:provider:booting', {
      defaultConnection: settings.defaultConnection,
      eagerConnections: settings.eagerConnections,
    });

    if (!settings.enabled) {
      log(logger, 'info', '[RawMongo] Provider disabled by configuration.');
      dispatch(manager.events, 'mongo:provider:disabled', { defaultConnection: settings.defaultConnection });
      this._booted = true;
      return manager;
    }

    await this._wireOptionalIntegrations(manager, settings);

    const eager = settings.eagerConnections.filter((name) => manager.connection(name).settings.enabled);
    let results;
    try {
      results = await mapConcurrent(eager, settings.bootConcurrency, async (name) => {
        const connection = manager.connection(name);
        try {
          await connection.connect();
          let health = null;
          if (connection.settings.healthCheckOnBoot && settings.health.checkOnBoot !== false) {
            health = await connection.health({
              ping: connection.settings.healthPing,
              timeoutMS: connection.settings.healthTimeoutMS,
            });
            if (!health.ok) {
              const error = new Error(`RawMongo health check failed for connection '${name}'.`);
              error.health = health;
              throw error;
            }
          }
          return { name, ok: true, health };
        } catch (error) {
          const required = connection.settings.required;
          const failFast = settings.failFast || connection.settings.failFast;
          log(logger, 'error', `[RawMongo:${name}] boot connection failed`, safeError(error, {
            includeStack: !settings.production && settings.observability.includeStackInDevelopment,
          }));
          if (failFast && required) throw Object.assign(error, { rawMongoConnection: name });
          return { name, ok: false, required, error: safeError(error) };
        }
      });
    } catch (error) {
      this._booted = false;
      dispatch(manager.events, 'mongo:provider:failed', {
        defaultConnection: settings.defaultConnection,
        connection: error?.rawMongoConnection || null,
        error: safeError(error),
      });
      // A failed fail-fast boot must not leave a partially connected provider.
      await manager.closeAll({ reason: 'boot-failure' }).catch(() => {});
      throw error;
    }

    if (settings.extensions.freezeOnBoot === true) manager.freezeExtensions();

    const failedRequired = results.filter((result) => !result.ok && result.required !== false);
    this._booted = failedRequired.length === 0;

    if (settings.bootSummary) {
      const ready = results.filter((result) => result.ok).map((result) => result.name);
      const failed = results.filter((result) => !result.ok).map((result) => result.name);
      // log(logger, failed.length ? 'warn' : 'info', '[RawMongo] Provider boot completed.', {
      //   defaultConnection: settings.defaultConnection,
      //   ready,
      //   failed,
      //   lazy: manager.names().filter((name) => !eager.includes(name)),
      // });
    }

    dispatch(manager.events, failedRequired.length ? 'mongo:provider:degraded' : 'mongo:provider:ready', {
      defaultConnection: settings.defaultConnection,
      results,
      snapshot: manager.snapshot(),
    });

    if (failedRequired.length && settings.failFast) {
      throw configurationError('One or more required RawMongo connections failed during boot.', {
        details: { failed: failedRequired },
      });
    }
    return manager;
  }

  async teardown() {
    if (this._teardownPromise) return this._teardownPromise;
    const operation = this._teardown();
    this._teardownPromise = operation;
    try {
      return await operation;
    } finally {
      if (this._teardownPromise === operation) this._teardownPromise = null;
    }
  }

  async _teardown() {
    const manager = this._manager;
    if (!manager) return;
    dispatch(manager.events, 'mongo:provider:tearing-down', { snapshot: manager.snapshot() });
    const results = await manager.closeAll({ reason: 'provider-teardown' });

    try {
      const defaultClient = manager.client(manager.settings.defaultConnection);
      if (Mongo._client === defaultClient) Mongo.clearClient({ syncModel: Model._client === defaultClient });
    } catch {}

    this._booted = false;
    dispatch(manager.events, 'mongo:provider:stopped', { results });
    return results;
  }

  close() { return this.teardown(); }

  _wireDefaultFacades(manager) {
    const connection = manager.default();
    const client = connection.client();
    Mongo.setApplication(this.app);
    Mongo.setClient(client, { dbName: connection.settings.database });
    Mongo.setDbName(connection.settings.database);
    Model.setClient(client);
    Model._dbName = connection.settings.database;
  }

  _bindManagerServices(manager, settings) {
    const replaceCanonical = settings.bindings.replaceCanonical === true;
    const replaceLegacy = settings.bindings.replaceLegacy === true;
    const publicSettings = publicProviderSettings(settings);
    const healthCheck = new MongoHealthCheck(manager);
    const contextMiddleware = new MongoContextMiddleware(manager, settings.context);

    bindValue(this.app, 'mongo', manager, { replace: replaceCanonical });
    bindValue(this.app, 'rawmongo', manager, { replace: replaceCanonical });
    bindValue(this.app, 'mongo.manager', manager, { replace: replaceCanonical });
    bindValue(this.app, 'rawmongo.manager', manager, { replace: replaceCanonical });
    bindValue(this.app, 'mongo.settings', publicSettings, { replace: replaceCanonical });
    bindValue(this.app, 'mongo.config', publicSettings, { replace: replaceCanonical });

    bindSingleton(this.app, 'mongo.connection', () => (name) => manager.connection(name), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.connections', () => () => manager.connections(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongoClient', () => manager.client(), { replace: replaceLegacy });
    bindSingleton(this.app, 'mongo.client', () => manager.client(), { replace: replaceCanonical });
    bindSingleton(this.app, 'rawmongo.client', () => manager.client(), { replace: replaceCanonical });
    bindSingleton(this.app, 'database.client', () => manager.client(), { replace: false });

    bindSingleton(this.app, 'db', () => manager.db(), { replace: replaceLegacy });
    bindSingleton(this.app, 'database', () => manager.db(), { replace: false });
    bindSingleton(this.app, 'mongo.db', () => manager.db(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.collection', () => (name, options = {}) => manager.collection(name, options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.admin', () => manager.admin(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.validator', () => manager.validator(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.schema', () => manager.schema(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.schema.manager', () => manager.schemaManager(), { replace: replaceCanonical });
    bindSingleton(this.app, 'database.schema', () => manager.schemaManager(), { replace: false });
    bindSingleton(this.app, 'mongo.migrator', () => manager.migrator(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.gridfs', () => manager.gridfs(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.startSession', () => (options = {}) => manager.startSession(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.withSession', () => (callback, options = {}) => manager.withSession(callback, options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.transaction', () => (callback, options = {}) => manager.transaction(callback, options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.watch', () => (pipeline = [], options = {}) => manager.watch(pipeline, options), { replace: replaceCanonical });

    bindValue(this.app, 'mongo.health.check', healthCheck, {
      replace: replaceCanonical,
      tags: ['health.check', 'readiness.check', 'liveness.check'],
    });
    bindValue(this.app, 'health.mongo', healthCheck, { replace: false });
    bindSingleton(this.app, 'mongo.health', () => (options = {}) => manager.health(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.health.all', () => (options = {}) => manager.healthAll(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.readiness', () => (options = {}) => manager.readiness(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.liveness', () => (options = {}) => manager.liveness(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.inspect', () => (options = {}) => manager.inspect(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.metrics', () => (options = {}) => manager.metrics(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.metrics.all', () => () => manager.metricsAll(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.diagnostics', () => (options = {}) => manager.diagnostics(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.diagnostics.all', () => () => manager.diagnosticsAll(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.prometheus', () => (options = {}) => manager.prometheus(options), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.prometheus.all', () => () => manager.prometheusAll(), { replace: replaceCanonical });
    bindSingleton(this.app, 'mongo.doctor', () => manager.doctor(), { replace: replaceCanonical });

    bindValue(this.app, 'mongo.middleware.context', contextMiddleware, { replace: replaceCanonical, tags: ['mongo.middleware'] });
    bindValue(this.app, 'middleware.mongo.context', contextMiddleware, { replace: false });
    bindValue(this.app, 'middleware.mongo', contextMiddleware, { replace: false });
    bindValue(this.app, 'mongo.context', MongoContext, { replace: replaceCanonical });
    bindValue(this.app, 'MongoContext', MongoContext, { replace: replaceLegacy });
    bindValue(this.app, 'runMongoContext', runMongoContext, { replace: replaceLegacy });
    bindValue(this.app, 'getMongoContext', getMongoContext, { replace: replaceLegacy });
    bindValue(this.app, 'setMongoContextValue', setMongoContextValue, { replace: replaceLegacy });
  }

  _bindRawMongoSurface(settings) {
    bindValue(this.app, 'RawMongo', RawMongo, { replace: false });
    bindValue(this.app, 'rawmongo.api', RawMongo, { replace: false });
    bindValue(this.app, 'BSON', BSON, { replace: settings.bindings.replaceLegacy === true });

    if (settings.bindings.bindLegacyExports !== false) {
      for (const name of LEGACY_BINDINGS) {
        if (RawMongo[name] !== undefined) bindValue(this.app, name, RawMongo[name], { replace: settings.bindings.replaceLegacy === true });
      }
    }

    if (settings.bindings.bindEnterpriseExports !== false) {
      for (const name of ENTERPRISE_BINDINGS) {
        if (RawMongo[name] !== undefined) bindValue(this.app, name, RawMongo[name], { replace: false });
      }
    }

    if (settings.bindings.bindNamespacedExports !== false) {
      for (const [name, value] of Object.entries(RawMongo)) {
        if (name === 'default') continue;
        bindValue(this.app, `rawmongo.exports.${name}`, value, { replace: false });
      }
    }
  }

  _bindCommands(manager, settings) {
    if (settings.commands.enabled === false) return;

    if (settings.commands.migrations !== false) {
      const consoleProvider = new RawMongoConsoleServiceProvider(this.app, {
        dbName: manager.default().settings.database,
        migrationsPath: settings.migrations.path,
        migrator: settings.migrations,
      });
      consoleProvider.register();
    }

    const commandBindings = [];
    if (settings.commands.doctor !== false) {
      commandBindings.push(['command.mongo.doctor', () => new RawMongoDoctorCommand(() => manager.client(), {
        dbName: manager.default().settings.database,
        migrationsPath: settings.migrations.path,
      })]);
    }
    if (settings.commands.lifecycle !== false) {
      commandBindings.push(
        ['command.mongo.ping', () => new MongoPingCommand(manager)],
        ['command.mongo.connections', () => new MongoConnectionsCommand(manager)],
        ['command.mongo.reconnect', () => new MongoReconnectCommand(manager)],
      );
    }

    for (const [key, factory] of commandBindings) {
      bindSingleton(this.app, key, factory, { replace: true, tags: ['console.command'] });
    }
  }

  _bindApplicationHelpers(manager) {
    const app = this.app;
    if (typeof app.mongo !== 'function') app.mongo = (name = undefined) => name ? manager.connection(name) : manager;
    if (typeof app.rawmongo !== 'function') app.rawmongo = (name = undefined) => name ? manager.connection(name) : manager;
    if (typeof app.mongoConnection !== 'function') app.mongoConnection = (name) => manager.connection(name);
    if (typeof app.db !== 'function') app.db = (database = undefined, options = {}) => manager.db(database, options);
    if (typeof app.collection !== 'function') app.collection = (name, options = {}) => manager.collection(name, options);
    if (typeof app.mongoHealth !== 'function') app.mongoHealth = (options = {}) => manager.health(options);
    if (typeof app.mongoReadiness !== 'function') app.mongoReadiness = (options = {}) => manager.readiness(options);
    if (typeof app.mongoContext !== 'function') app.mongoContext = (context, callback) => manager.context(context, callback);
    if (typeof app.mongoUsing !== 'function') app.mongoUsing = (name, callback, context = {}) => manager.using(name, callback, context);
    if (typeof app.mongoTransaction !== 'function') app.mongoTransaction = (callback, options = {}) => manager.transaction(callback, options);
    if (typeof app.mongoInspect !== 'function') app.mongoInspect = (options = {}) => manager.inspect(options);
  }

  async _wireOptionalIntegrations(manager, settings) {
    if (settings.cache.enabled !== false) {
      const cache = safeResolve(this.app, settings.cache.binding, null);
      if (cache) {
        try {
          await manager.wireCache(cache, settings.cache);
          dispatch(manager.events, 'mongo:provider:cache-wired', { binding: settings.cache.binding });
        } catch (error) {
          log(manager.logger, 'warn', '[RawMongo] Query cache integration failed; database boot will continue.', safeError(error));
          dispatch(manager.events, 'mongo:provider:cache-failed', { error: safeError(error) });
          if (settings.production && settings.cache.required === true) throw error;
        }
      }
    }

    if (settings.validation.enabled !== false) {
      const validator = safeResolve(this.app, settings.validation.binding, null)
        || safeResolve(this.app, 'validator.manager', null)
        || safeResolve(this.app, 'validator', null);
      if (validator) {
        try {
          manager.wireValidator(validator, settings.validation);
          dispatch(manager.events, 'mongo:provider:validator-wired', {
            binding: settings.validation.binding,
            extensionName: settings.validation.extensionName,
            default: settings.validation.default === true,
            schemaDialect: settings.validation.options?.schemaDialect || null,
            preserveRawMongoSemantics: settings.validation.options?.preserveRawMongoSemantics !== false,
          });
        } catch (error) {
          log(manager.logger, 'warn', '[RawMongo] Validator integration failed; built-in RawMongo validation remains active.', safeError(error));
          dispatch(manager.events, 'mongo:provider:validator-failed', { error: safeError(error) });
          if (settings.production && settings.validation.required === true) throw error;
        }
      }
    }
  }
}

/** Existing applications import this name. */
export class MongoServiceProvider extends RawMongoServiceProvider {}

export { CONNECTION_STATES as RAWMONGO_CONNECTION_STATES };
export default MongoServiceProvider;
