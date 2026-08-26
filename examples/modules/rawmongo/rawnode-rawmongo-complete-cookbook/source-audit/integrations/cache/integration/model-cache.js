'use strict';

// src/cache/integration/model-cache.js
// RawMongo-aware cache adapter with canonical query identities, transaction-safe
// invalidation hooks, record/query tags and negative-cache support.

import { hashKey, stableStringify } from '../support/key.js';

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function modelName(Model, options) { return String(options.name || Model.collection || Model.collectionName || Model.name || 'model'); }
function modelId(value, idField) {
  if (value == null) return null;
  if (typeof value !== 'object') return value;
  return value[idField] ?? value.id ?? value._id ?? null;
}
function canonicalQuery(operation, query, options = {}) {
  return {
    operation,
    query: query || {},
    projection: options.projection ?? options.select ?? null,
    sort: options.sort ?? null,
    skip: options.skip ?? null,
    limit: options.limit ?? null,
    page: options.page ?? null,
    perPage: options.perPage ?? options.per_page ?? null,
    populate: options.populate ?? options.with ?? null,
    connection: options.connection ?? null,
    database: options.database ?? null,
    locale: options.locale ?? null,
    tenant: options.tenant ?? null,
    schemaVersion: options.schemaVersion ?? 1,
  };
}
async function materialize(value) {
  if (value && typeof value.then === 'function') return await value;
  for (const method of ['get', 'exec', 'execute', 'toArray', 'all']) {
    if (typeof value?.[method] === 'function') return await value[method]();
  }
  return value;
}
function applyBuilderOptions(builder, options = {}) {
  let value = builder;
  const calls = [
    ['projection', options.projection ?? options.select],
    ['select', options.select ?? options.projection],
    ['sort', options.sort],
    ['skip', options.skip],
    ['limit', options.limit],
    ['with', options.with ?? options.populate],
    ['populate', options.populate ?? options.with],
  ];
  const applied = new Set();
  for (const [method, argument] of calls) {
    if (argument == null || applied.has(method)) continue;
    if (typeof value?.[method] === 'function') {
      const next = value[method](argument);
      if (next !== undefined) value = next;
      applied.add(method);
    }
  }
  return value;
}
function afterCommit(transaction, callback) {
  if (!transaction) return callback();
  for (const method of ['afterCommit', 'onCommit', 'deferUntilCommit']) {
    if (typeof transaction?.[method] === 'function') return transaction[method](callback);
  }
  return callback();
}

class ModelCacheAdapter {
  constructor(Model, repository, options = {}) {
    if (!Model) throw new TypeError('createModelCache() requires a model class.');
    if (!repository || typeof repository.remember !== 'function') throw new TypeError('createModelCache() requires a CacheRepository.');
    this.Model = Model;
    this.options = Object.freeze({
      name: modelName(Model, options),
      idField: options.idField || Model.primaryKey || '_id',
      ttl: options.ttl || '5m',
      queryTtl: options.queryTtl || '1m',
      negativeTtl: options.negativeTtl || '30s',
      cacheMissing: options.cacheMissing !== false,
      invalidateQueries: options.invalidateQueries || 'model', // model | record | none
      schemaVersion: options.schemaVersion || 1,
      connection: options.connection || Model.connectionName || null,
      database: options.database || Model.databaseName || null,
      ...options,
    });
    this.repository = repository
      .namespace(`model:${this.options.name}`)
      .tags([this.modelTag()]);
    Object.freeze(this);
  }

  modelTag() { return `model:${this.options.name}`; }
  recordTag(id) { return `model:${this.options.name}:record:${String(id)}`; }
  queryTag(identity) { return `model:${this.options.name}:query:${hashKey(stableStringify(identity), 24)}`; }

  clone(repository = this.repository, patch = {}) {
    return new ModelCacheAdapter(this.Model, repository, { ...this.options, ...patch });
  }
  ttl(value) { return this.clone(this.repository.ttl(value), { ttl: value }); }
  queryTtl(value) { return this.clone(this.repository, { queryTtl: value }); }
  tags(tags) { return this.clone(this.repository.tags(tags)); }
  tenant(id) { return this.clone(this.repository.tenant(id), { tenant: id }); }
  forTenant(id) { return this.tenant(id); }
  connection(name) { return this.clone(this.repository, { connection: name }); }
  database(name) { return this.clone(this.repository, { database: name }); }
  failClosed() { return this.clone(this.repository.failClosed()); }
  failOpen() { return this.clone(this.repository.failOpen()); }

  identity(operation, query, options = {}) {
    return canonicalQuery(operation, query, {
      schemaVersion: this.options.schemaVersion,
      connection: options.connection ?? this.options.connection,
      database: options.database ?? this.options.database,
      tenant: options.tenant ?? this.options.tenant,
      ...options,
    });
  }

  async _rememberMaybeMissing(repository, identity, ttl, producer, options = {}) {
    if (options.cacheMissing === false || this.options.cacheMissing === false) {
      return repository.remember(identity, ttl, producer, options);
    }

    const current = await repository.getWithMeta(identity, { quiet: true });
    if (current.hit) return current.value;
    const negativeTtl = options.negativeTtl || this.options.negativeTtl;
    const lockOptions = options.lock === false ? null : (isPlainObject(options.lock) ? options.lock : {});

    const execute = async () => {
      const again = await repository.getWithMeta(identity, { quiet: true });
      if (again.hit) return again.value;
      const value = await producer();
      if (value == null) {
        await repository.put(identity, undefined, negativeTtl, { ...options, cacheUndefined: true, negative: true });
        return undefined;
      }
      await repository.put(identity, value, ttl, options);
      return value;
    };

    if (!lockOptions) return execute();
    const lock = repository.lock(`model-fill:${hashKey(stableStringify(identity), 32)}`, lockOptions.ttl || '10s', lockOptions);
    try { return await lock.block(lockOptions.wait || '500ms', execute); }
    catch (error) {
      if (options.failOpen !== false) return execute();
      throw error;
    }
  }

  async find(id, ttl = this.options.ttl, options = {}) {
    const identity = this.identity('find', { [this.options.idField]: id }, options);
    const repository = this.repository.tags([this.recordTag(id), this.queryTag(identity)]);
    return this._rememberMaybeMissing(repository, identity, ttl, () => this.Model.find(id, options.modelOptions), options);
  }

  async findOne(query, ttl = this.options.ttl, options = {}) {
    const identity = this.identity('findOne', query, options);
    const id = query?.[this.options.idField] ?? query?._id ?? query?.id;
    let repository = this.repository.tags([this.queryTag(identity)]);
    if (id != null) repository = repository.tags([this.recordTag(id)]);
    return this._rememberMaybeMissing(repository, identity, ttl, () => this.Model.findOne(query, options.modelOptions), options);
  }

  async where(query, ttl = this.options.queryTtl, options = {}) {
    const identity = this.identity('where', query, options);
    const repository = this.repository.tags([this.queryTag(identity)]);
    return repository.remember(identity, ttl, async () => {
      if (typeof this.Model.where === 'function') return materialize(applyBuilderOptions(this.Model.where(query), options));
      if (typeof this.Model.find === 'function') return materialize(this.Model.find(query, options));
      throw new TypeError(`${this.options.name} does not expose where() or find().`);
    }, options);
  }

  async query(query, ttl = this.options.queryTtl, options = {}) { return this.where(query, ttl, options); }
  async findMany(query, ttl = this.options.queryTtl, options = {}) { return this.where(query, ttl, options); }

  async count(query = {}, ttl = this.options.queryTtl, options = {}) {
    const identity = this.identity('count', query, options);
    return this.repository.tags([this.queryTag(identity)]).remember(identity, ttl, async () => {
      if (typeof this.Model.count === 'function') return this.Model.count(query, options.modelOptions);
      if (typeof this.Model.countDocuments === 'function') return this.Model.countDocuments(query, options.modelOptions);
      const values = await this.where(query, ttl, options);
      return Array.isArray(values) ? values.length : 0;
    }, options);
  }

  async remember(key, ttl, producer, options = {}) { return this.repository.remember(key, ttl, producer, options); }

  async invalidate(modelOrId, options = {}) {
    const id = modelId(modelOrId, this.options.idField);
    const result = { record: null, model: null };
    if (id != null) result.record = await this.repository.flushTags([this.recordTag(id)]);
    const strategy = options.invalidateQueries || this.options.invalidateQueries;
    if (strategy === 'model' || id == null) result.model = await this.repository.flushTags([this.modelTag()]);
    return result;
  }

  async invalidateQuery(query, options = {}) {
    const identity = this.identity(options.operation || 'where', query, options);
    return this.repository.flushTags([this.queryTag(identity)]);
  }

  invalidateAfterCommit(modelOrId, transaction = null, options = {}) {
    return afterCommit(transaction || options.transaction, () => this.invalidate(modelOrId, options));
  }

  /**
   * Install lifecycle invalidation when the model exposes an event API. The
   * adapter supports common RawNode-style on()/observe() contracts without
   * requiring any particular ORM event implementation.
   */
  installLifecycle(options = {}) {
    const events = options.events || ['created', 'updated', 'deleted', 'restored', 'saved'];
    const disposers = [];
    const handler = async (model, context = {}) => {
      try { await this.invalidateAfterCommit(model, context.transaction || context.session, options); }
      catch (error) { options.onError?.(error, model, context); }
    };

    if (typeof this.Model.on === 'function') {
      for (const event of events) {
        const result = this.Model.on(event, handler);
        if (typeof result === 'function') disposers.push(result);
        else if (typeof this.Model.off === 'function') disposers.push(() => this.Model.off(event, handler));
      }
    } else if (typeof this.Model.observe === 'function') {
      const observer = Object.fromEntries(events.map((event) => [event, handler]));
      const result = this.Model.observe(observer);
      if (typeof result === 'function') disposers.push(result);
    }

    return () => { for (const dispose of disposers.splice(0)) { try { dispose(); } catch {} } };
  }

  explain() {
    return {
      model: this.options.name,
      idField: this.options.idField,
      ttl: this.options.ttl,
      queryTtl: this.options.queryTtl,
      negativeTtl: this.options.negativeTtl,
      invalidateQueries: this.options.invalidateQueries,
      repository: this.repository.explain(),
    };
  }
}

export function createModelCache(Model, repository, options = {}) {
  return new ModelCacheAdapter(Model, repository, options);
}

export { ModelCacheAdapter };
export default createModelCache;
