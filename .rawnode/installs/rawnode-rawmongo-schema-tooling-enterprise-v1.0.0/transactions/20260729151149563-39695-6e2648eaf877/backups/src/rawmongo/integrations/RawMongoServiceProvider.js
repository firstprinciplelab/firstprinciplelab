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

const {
  ObjectId, Decimal128, Long, Timestamp, Double, Int32, MinKey, MaxKey, UUID, Binary,
} = BSON;

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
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
  } catch {}
  return fallback;
}
function plain(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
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
  return compact({
    profile: settings.profile || legacy.profile || 'compat',
    authSource: connection.authSource || settings.authSource || legacy.authSource,
    replicaSet: connection.replicaSet || settings.replicaSet || legacy.replicaSet,
    directConnection: connection.directConnection ?? settings.directConnection ?? legacy.directConnection,
    loadBalanced: connection.loadBalanced ?? settings.loadBalanced ?? legacy.loadBalanced,
    ...settings.pool,
    ...settings.timeouts,
    ...settings.retry,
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
    observability: settings.observability,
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
    const legacy = configGet(config, 'database.connections.mongodb', {}) || {};
    this.settings = { ...raw, ...this.options.config };
    const uri = this.options.uri || buildUri(this.settings, legacy);
    const clientOptions = { ...buildOptions(this.settings, legacy), ...(this.options.clientOptions || {}) };
    const factory = this.options.clientFactory || ((value, options) => new MongoClient(value, options));
    this.client = this.options.client || factory(uri, clientOptions);
    this.ownsClient = !this.options.client;

    const database = this.settings.database || legacy.database || this.client?.s?.defaultDb || 'rawnode';
    const migrations = { ...(this.settings.migrations || {}), ...(this.options.migrations || {}) };

    this._bindSingleton('mongoClient', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.client', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('db', () => this.client.db(database), { replace: this.options.replace === true });
    this._bindSingleton('database', () => this.client.db(database), { replace: false });
    this._bindSingleton('mongo.admin', () => new Admin(this.client.db(database)));
    this._bindSingleton('mongo.gridfs', () => new GridFSBucket(this.client.db(database), this.settings.gridfs || {}));
    this._bindSingleton('mongo.migrator', () => new Migrator(this.client, { dbName: database, ...migrations }));
    this._bindSingleton('mongo.schema', () => new SchemaManager(this.client, { dbName: database }));
    this._bindSingleton('database.schema', () => safeResolve(this.app, 'mongo.schema'));
    this._bindSingleton('rawmongo.metrics', () => this.client.metricsCollector);
    this._bindSingleton('rawmongo.health', () => (options = {}) => this.client.health(options));

    for (const [key, value] of Object.entries({
      BSON, Model, Mongo, QueryBuilder, Collection, Validator, Schema, SchemaManager, Migrator,
      ObjectId, GridFSBucket, Timestamp, Decimal128, Long, Double, Int32, MinKey, MaxKey, UUID, Binary,
    })) this._bindSingleton(key, () => value);

    if (this.settings.commands !== false && this.options.commands !== false) {
      new RawMongoConsoleServiceProvider(this.app, {
        dbName: database,
        migrationsPath: migrations.path,
        migrator: migrations,
      }).register();
    }
  }

  async boot() {
    if (!this.client || this.settings?.enabled === false) return;
    const logger = safeResolve(this.app, 'logger', console);
    const database = this.settings.database || this.client?.s?.defaultDb || 'rawnode';
    Mongo.setApplication(this.app);
    Mongo.setClient(this.client, { dbName: database });
    Model.setClient(this.client);
    Model._dbName = database;

    const cacheBinding = this.settings.cache?.binding || 'cache';
    if (this.settings.cache?.enabled === true && safeHas(this.app, cacheBinding)) {
      const cache = safeResolve(this.app, cacheBinding);
      const coordinator = cache instanceof QueryCacheCoordinator
        ? cache
        : new QueryCacheCoordinator(cache, this.settings.cache || {});
      this.client.setQueryCache(coordinator);
      Model.setCache(coordinator);
    }

    if (this.settings.lazy === true) return;
    try {
      await this.client.connect();
      logger?.info?.('[RawMongo] Connected.', { database, profile: this.client.options?.profile });
    } catch (error) {
      logger?.error?.('[RawMongo] Connection failed.', { error: error?.message || String(error) });
      if (this.settings.failFast === true || this.options.failFast === true) throw error;
    }
  }

  async teardown() {
    if (this.ownsClient) await this.client?.close?.();
  }

  async close() { return this.teardown(); }
}

export default RawMongoServiceProvider;
