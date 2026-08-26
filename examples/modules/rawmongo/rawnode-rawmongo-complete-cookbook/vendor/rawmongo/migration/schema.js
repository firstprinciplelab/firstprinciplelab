'use strict';

// src/rawmongo/migration/schema.js

import { Mongo } from '../orm/mongo.js';
import { canonicalize } from '../utils/canonical.js';
import { RawMongoMigrationError } from '../errors.js';
import { assertDestructiveIntent } from '../operations/destructive-intent.js';

const INTERNAL_OPTION_KEYS = new Set([
  'client', 'connection', 'connectionName', 'connection-name', 'db', 'dbName', 'db-name',
  'database', 'manager', 'schemaManager', 'schema', 'schemaLoader', 'path', 'directory',
  'schemasPath', 'schemas-path', 'migrationsPath', 'migrations-path', 'logger', 'profile',
  'dryRun', 'dry-run', 'pretend', 'apply', 'destructive', 'force', 'dropUnknown',
  'drop-unknown', 'dropChanged', 'drop-changed', 'rebuildChanged', 'rebuild-changed',
  'failFast', 'log', 'explicit', 'collectionOptions', 'lock', 'noLock', 'no-lock',
  'lockCollection', 'lockName', 'lockTtlMS', 'lockTtlMs', 'lockHeartbeatMS',
  'lockHeartbeatMs', 'lockWaitMS', 'lockWaitMs', 'lockRetryMS', 'lockRetryMs',
  'strict', 'format', 'json', 'jsonl', 'quiet', 'verbose', 'collection', 'name',
  'intent', 'capability', 'destructiveIntent', 'allowAll', 'allow-all', 'reason',
  'actor', 'deploymentId', 'deployment-id', 'maxAffected', 'max-affected',

  // RawNode Console payload metadata and global presentation/runtime options.
  // These values describe the invocation; they are never MongoDB command fields.
  '_', 'command', 'help', 'version', 'plain', 'no-color', 'noColor', 'no-ansi',
  'noAnsi', 'ansi', 'no-interaction', 'noInteraction', 'yes', 'timeout', 'tenant',
  'correlation-id', 'correlationId', 'trace',
]);

const INDEX_OPTION_KEYS = Object.freeze([
  'name', 'unique', 'sparse', 'expireAfterSeconds', 'partialFilterExpression',
  'collation', 'wildcardProjection', 'hidden', 'weights', 'default_language',
  'language_override', 'textIndexVersion', '2dsphereIndexVersion', 'bits',
  'min', 'max', 'bucketSize', 'storageEngine', 'commitQuorum',
]);

function indexName(key) {
  return Object.entries(key).map(([name, direction]) => `${name}_${direction}`).join('_');
}

function normalizeKey(columns) {
  if (typeof columns === 'string') return { [columns]: 1 };
  if (!columns || typeof columns !== 'object' || Array.isArray(columns)) {
    throw new TypeError('Index columns must be a field name or key specification object.');
  }
  return { ...columns };
}

export function normalizeIndexSpec(spec) {
  if (!spec || typeof spec !== 'object') throw new TypeError('Index specification must be an object.');
  const key = normalizeKey(spec.key || spec.keys || spec.columns || spec);
  const options = { ...(spec.options || {}) };
  for (const option of INDEX_OPTION_KEYS) {
    if (spec[option] !== undefined && options[option] === undefined) options[option] = spec[option];
  }
  if (!options.name) options.name = indexName(key);
  return { key, options };
}

function comparableIndex(index) {
  const options = index.options || index;
  const normalizedOptions = Object.create(null);
  for (const name of INDEX_OPTION_KEYS) {
    if (name === 'name') continue;
    if (options?.[name] !== undefined) normalizedOptions[name] = options[name];
  }
  return canonicalize({ key: index.key || {}, options: normalizedOptions });
}

function commandOptions(options = {}) {
  const output = {};
  for (const [key, value] of Object.entries(options || {})) {
    if (value === undefined) continue;
    if (INTERNAL_OPTION_KEYS.has(key)) continue;

    // Console and framework internals use private underscore-prefixed keys.
    // Never serialize those keys into MongoDB command documents.
    if (key.startsWith('_')) continue;

    output[key] = value;
  }
  return output;
}

function normalizeIndexList(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.cursor?.firstBatch)) return value.cursor.firstBatch;
  if (Array.isArray(value?.firstBatch)) return value.firstBatch;
  return null;
}

async function materializeIndexList(value) {
  const resolved = await value;
  const direct = normalizeIndexList(resolved);
  if (direct) return direct;
  if (resolved && typeof resolved.toArray === 'function') return resolved.toArray();
  if (resolved && typeof resolved[Symbol.asyncIterator] === 'function') {
    const output = [];
    for await (const item of resolved) output.push(item);
    return output;
  }
  return [];
}

function isNamespaceMissing(error) {
  return Number(error?.mongoCode ?? error?.code) === 26
    || /ns not found|namespace not found|NamespaceNotFound/i.test(String(error?.message || error || ''));
}

function isNamespaceExists(error) {
  return Number(error?.mongoCode ?? error?.code) === 48
    || /already exists|NamespaceExists/i.test(String(error?.message || error || ''));
}

function resolveTarget(options = {}) {
  return options.manager || options.schemaManager || options.db || options.connection || options.client || null;
}

function resolveDbName(options = {}) {
  return options.dbName || options.database || 'test';
}

function resolveSchemaClient(manager, options = {}) {
  const target = options.client || options.connection || options.db || manager?.target || null;
  if (target?.executeCommand && target?.options) return target;
  return target?.client || target?.s?.client || manager?.target?.client || null;
}

function authorizeDestructiveSchemaOperation(manager, operation, namespace, options = {}) {
  const client = resolveSchemaClient(manager, options);
  return assertDestructiveIntent({
    broad: true,
    client,
    profile: options.profile || manager?.profile || client?.options?.profile,
    policy: options.destructiveIntentPolicy,
    operation,
    namespace,
    intent: options.intent || options.destructiveIntent || options.capability,
    allowAll: options.allowAll === true || options['allow-all'] === true || options.force === true,
  });
}

/**
 * Explicitly bound schema manager. It avoids process-global database state while
 * the legacy static Schema facade remains fully compatible.
 */
export class SchemaManager {
  constructor(target = null, options = {}) {
    this.target = target;
    this.options = { ...(options || {}) };
    this.dbName = resolveDbName(options);
    this.profile = options.profile || target?.options?.profile || 'compat';
    this.logger = options.logger || null;
  }

  database(options = {}) {
    const target = options.db || options.connection || options.client || this.target;
    const dbName = resolveDbName({ ...this.options, ...options });

    if (target?.databaseName && typeof target.collection === 'function') return target;
    if (target && typeof target.db === 'function') return target.db(dbName);
    if (target && typeof target.rawDb === 'function') return target.rawDb(dbName);
    if (typeof Mongo.rawDb === 'function') return Mongo.rawDb(dbName);
    throw new RawMongoMigrationError('A RawMongo client or Db instance is required for schema operations.', {
      phase: 'schemaResolveDatabase',
      details: { dbName },
    });
  }

  collection(collectionName, options = {}) {
    const db = this.database(options);
    if (!db || typeof db.collection !== 'function') {
      throw new RawMongoMigrationError('Resolved database does not expose collection().', {
        phase: 'schemaResolveCollection', details: { collectionName },
      });
    }
    return db.collection(collectionName, commandOptions(options));
  }

  async create(collectionName, callback, options = {}) {
    const blueprint = new Blueprint(collectionName, this);
    if (callback) await callback(blueprint);
    if (options.explicit !== false) {
      await this.ensureCollection(collectionName, {
        ...options,
        ...(blueprint.collectionOptions || {}),
        ...(options.collectionOptions || {}),
      });
    }
    await blueprint.build(options);
    return blueprint;
  }

  async table(collectionName, callback, options = {}) {
    const blueprint = new Blueprint(collectionName, this);
    if (callback) await callback(blueprint);
    await blueprint.build(options);
    return blueprint;
  }

  async drop(collectionName, options = {}) {
    authorizeDestructiveSchemaOperation(
      this,
      'dropCollection',
      `${resolveDbName({ ...this.options, ...options })}.${collectionName}`,
      options,
    );
    try {
      const db = this.database(options);
      if (typeof db.dropCollection === 'function') return await db.dropCollection(collectionName, commandOptions(options));
      return await this.collection(collectionName, options).drop(commandOptions(options));
    } catch (error) {
      if (isNamespaceMissing(error)) return false;
      throw error;
    }
  }

  async dropIfExists(collectionName, options = {}) {
    return this.drop(collectionName, options);
  }

  async ensureCollection(collectionName, options = {}) {
    const db = this.database(options);
    try {
      await db.createCollection(collectionName, commandOptions(options));
      return true;
    } catch (error) {
      if (isNamespaceExists(error)) return false;
      throw error;
    }
  }

  async hasCollection(collectionName, options = {}) {
    const db = this.database(options);
    if (typeof db.getCollectionInfos === 'function') {
      const infos = await db.getCollectionInfos({ name: collectionName }, { nameOnly: true, ...commandOptions(options) });
      return infos.some((entry) => entry?.name === collectionName);
    }
    try {
      await this.inspect(collectionName, options);
      return true;
    } catch (error) {
      if (isNamespaceMissing(error)) return false;
      throw error;
    }
  }

  async inspect(collectionName, options = {}) {
    const db = this.database(options);
    const database = db.databaseName || resolveDbName({ ...this.options, ...options });
    let information = null;

    if (typeof db.getCollectionInfos === 'function') {
      const infos = await db.getCollectionInfos(
        { name: collectionName },
        { nameOnly: false, ...commandOptions(options) },
      );
      information = infos.find((entry) => entry?.name === collectionName) || null;
      if (!information) {
        return Object.freeze({
          collection: collectionName,
          database,
          exists: false,
          type: null,
          options: Object.freeze({}),
          info: null,
          indexes: Object.freeze([]),
        });
      }
    }

    const collection = db.collection(collectionName, commandOptions(options));
    const indexes = await materializeIndexList(collection.listIndexes(commandOptions(options)));
    const { options: _collectionOptions, ...metadata } = information || {};
    return Object.freeze({
      collection: collectionName,
      database,
      exists: true,
      type: information?.type || 'collection',
      options: Object.freeze({ ...(information?.options || {}) }),
      info: information ? Object.freeze(metadata) : null,
      indexes: Object.freeze(indexes.map((index) => Object.freeze({ ...index }))),
    });
  }

  async diff(collectionName, callbackOrBlueprint, options = {}) {
    const desired = callbackOrBlueprint instanceof Blueprint
      ? callbackOrBlueprint
      : new Blueprint(collectionName, this);
    if (typeof callbackOrBlueprint === 'function') await callbackOrBlueprint(desired);

    const current = await this.inspect(collectionName, options).catch((error) => {
      if (isNamespaceMissing(error)) return { collection: collectionName, indexes: [] };
      throw error;
    });
    const currentByName = new Map((current.indexes || []).map((index) => [index.name, index]));
    const desiredIndexes = desired.indexes.map(normalizeIndexSpec);
    const create = [];
    const unchanged = [];
    const rebuildRequired = [];

    for (const specification of desiredIndexes) {
      const existing = currentByName.get(specification.options.name);
      if (!existing) {
        create.push(specification);
        continue;
      }
      const before = comparableIndex({ key: existing.key, options: existing });
      const after = comparableIndex(specification);
      if (before === after) unchanged.push({ existing, desired: specification });
      else rebuildRequired.push({ existing, desired: specification, reason: 'index options or key order differ' });
    }

    const desiredNames = new Set(desiredIndexes.map((index) => index.options.name));
    const dropCandidate = (current.indexes || []).filter((index) => index.name !== '_id_' && !desiredNames.has(index.name));
    const unsafe = rebuildRequired.map((entry) => ({
      action: 'rebuild',
      index: entry.existing.name,
      reason: entry.reason,
    }));

    return Object.freeze({
      collection: collectionName,
      create: Object.freeze(create),
      unchanged: Object.freeze(unchanged),
      rebuildRequired: Object.freeze(rebuildRequired),
      changed: Object.freeze(rebuildRequired), // v1 compatibility alias
      dropCandidate: Object.freeze(dropCandidate),
      drop: Object.freeze(dropCandidate), // v1 compatibility alias
      unsafe: Object.freeze(unsafe),
      unsupported: Object.freeze([]),
    });
  }

  async syncIndexes(collectionName, callbackOrBlueprint, options = {}) {
    const plan = await this.diff(collectionName, callbackOrBlueprint, options);
    const productionSafe = (options.profile || this.profile) !== 'compat';
    const dryRun = options.dryRun === true || (productionSafe && options.apply !== true);
    if (dryRun) return { dryRun: true, applied: [], ...plan };

    const collection = this.collection(collectionName, options);
    const applied = [];

    for (const entry of plan.rebuildRequired) {
      const allowed = options.rebuildChanged === true || options.dropChanged === true;
      if (!allowed) continue;
      authorizeDestructiveSchemaOperation(
        this,
        'rebuildIndex',
        `${resolveDbName({ ...this.options, ...options })}.${collectionName}.${entry.existing.name}`,
        options,
      );
      await collection.dropIndex(entry.existing.name, commandOptions(options));
      await collection.createIndex(entry.desired.key, entry.desired.options);
      applied.push({ action: 'rebuild', index: entry.desired.options.name });
    }

    for (const specification of plan.create) {
      await collection.createIndex(specification.key, specification.options);
      applied.push({ action: 'create', index: specification.options.name });
    }

    if (options.dropUnknown === true) {
      for (const index of plan.dropCandidate) {
        authorizeDestructiveSchemaOperation(
          this,
          'dropIndex',
          `${resolveDbName({ ...this.options, ...options })}.${collectionName}.${index.name}`,
          options,
        );
        await collection.dropIndex(index.name, commandOptions(options));
        applied.push({ action: 'drop', index: index.name });
      }
    }

    return { ...plan, dryRun: false, applied };
  }

  async dropIndexIfExists(collectionName, indexName, options = {}) {
    const information = await this.inspect(collectionName, options).catch((error) => {
      if (isNamespaceMissing(error)) return { indexes: [] };
      throw error;
    });
    if (!information.indexes.some((index) => index.name === indexName)) return false;
    authorizeDestructiveSchemaOperation(
      this,
      'dropIndex',
      `${resolveDbName({ ...this.options, ...options })}.${collectionName}.${indexName}`,
      options,
    );
    await this.collection(collectionName, options).dropIndex(indexName, commandOptions(options));
    return true;
  }

  async collMod(collectionName, changes = {}, options = {}) {
    return this.database(options).command({ collMod: collectionName, ...changes }, commandOptions(options));
  }

  async createView(name, source, pipeline = [], options = {}) {
    const db = this.database(options);
    if (typeof db.createView === 'function') return db.createView(name, source, pipeline, commandOptions(options));
    return db.command({ create: name, viewOn: source, pipeline, ...commandOptions(options) });
  }

  async rename(from, to, options = {}) {
    if (options.dropTarget === true) {
      authorizeDestructiveSchemaOperation(
        this,
        'renameCollectionDropTarget',
        `${resolveDbName({ ...this.options, ...options })}.${to}`,
        options,
      );
    }
    return this.database(options).renameCollection(from, to, commandOptions(options));
  }
}

/**
 * Backward-compatible static facade. Pass `{ client }`, `{ db }`, or a bound
 * SchemaManager to any operation to avoid process-global connection state.
 */
export class Schema {
  static manager(target = null, options = {}) {
    if (target instanceof SchemaManager) return target;
    return new SchemaManager(target, options);
  }

  static for(target = null, options = {}) { return Schema.manager(target, options); }
  static connection(target = null, options = {}) { return Schema.manager(target, options); }

  static _manager(options = {}) {
    const explicit = resolveTarget(options);
    return explicit instanceof SchemaManager
      ? explicit
      : new SchemaManager(explicit, options);
  }

  static async create(collectionName, callback, options = {}) { return Schema._manager(options).create(collectionName, callback, options); }
  static async table(collectionName, callback, options = {}) { return Schema._manager(options).table(collectionName, callback, options); }
  static async drop(collectionName, options = {}) { return Schema._manager(options).drop(collectionName, options); }
  static async dropIfExists(collectionName, options = {}) { return Schema._manager(options).dropIfExists(collectionName, options); }
  static async ensureCollection(collectionName, options = {}) { return Schema._manager(options).ensureCollection(collectionName, options); }
  static async hasCollection(collectionName, options = {}) { return Schema._manager(options).hasCollection(collectionName, options); }
  static async inspect(collectionName, options = {}) { return Schema._manager(options).inspect(collectionName, options); }
  static async diff(collectionName, callbackOrBlueprint, options = {}) { return Schema._manager(options).diff(collectionName, callbackOrBlueprint, options); }
  static async syncIndexes(collectionName, callbackOrBlueprint, options = {}) { return Schema._manager(options).syncIndexes(collectionName, callbackOrBlueprint, options); }
  static async dropIndexIfExists(collectionName, indexName, options = {}) { return Schema._manager(options).dropIndexIfExists(collectionName, indexName, options); }
  static async collMod(collectionName, changes = {}, options = {}) { return Schema._manager(options).collMod(collectionName, changes, options); }
  static async createView(name, source, pipeline = [], options = {}) { return Schema._manager(options).createView(name, source, pipeline, options); }
  static async rename(from, to, options = {}) { return Schema._manager(options).rename(from, to, options); }
}

/**
 * MongoDB collection blueprint. MongoDB is schema-flexible, so the blueprint
 * records collection-level capabilities and indexes rather than pretending to
 * create relational columns.
 */
export class Blueprint {
  constructor(collectionName, manager = null) {
    this.collectionName = collectionName;
    this.manager = manager;
    this.indexes = [];
    this.collectionOptions = {};
  }

  index(columns, options = {}) {
    this.indexes.push({ key: normalizeKey(columns), options: { ...options } });
    return this;
  }
  unique(columns, options = {}) { return this.index(columns, { ...options, unique: true }); }
  ttl(column, expireAfterSeconds = 0, options = {}) { return this.index(column, { ...options, expireAfterSeconds }); }
  text(columns, options = {}) {
    const list = Array.isArray(columns) ? columns : [columns];
    return this.index(Object.fromEntries(list.map((column) => [column, 'text'])), options);
  }
  wildcard(path = '$**', options = {}) { return this.index({ [path]: 1 }, options); }
  geo2d(column, options = {}) { return this.index({ [column]: '2d' }, options); }
  geo2dsphere(column, options = {}) { return this.index({ [column]: '2dsphere' }, options); }
  hashed(column, options = {}) { return this.index({ [column]: 'hashed' }, options); }

  validator(document, validationLevel = undefined, validationAction = undefined) {
    this.collectionOptions.validator = document;
    if (validationLevel !== undefined) this.collectionOptions.validationLevel = validationLevel;
    if (validationAction !== undefined) this.collectionOptions.validationAction = validationAction;
    return this;
  }
  timeSeries(options = {}) { this.collectionOptions.timeseries = { ...(options || {}) }; return this; }
  capped(size, max = undefined) {
    this.collectionOptions.capped = true;
    this.collectionOptions.size = Number(size);
    if (max !== undefined) this.collectionOptions.max = Number(max);
    return this;
  }
  clusteredIndex(key, options = {}) { this.collectionOptions.clusteredIndex = { key: normalizeKey(key), ...options }; return this; }
  collation(options = {}) { this.collectionOptions.collation = { ...(options || {}) }; return this; }
  changeStreamPreAndPostImages(enabled = true) { this.collectionOptions.changeStreamPreAndPostImages = { enabled: enabled !== false }; return this; }
  expireAfterSeconds(seconds) { this.collectionOptions.expireAfterSeconds = Number(seconds); return this; }

  string(column) { return this._columnProxy(column); }
  number(column) { return this._columnProxy(column); }
  date(column) { return this._columnProxy(column); }
  objectId(column) { return this._columnProxy(column); }
  boolean(column) { return this._columnProxy(column); }
  json(column) { return this._columnProxy(column); }

  _columnProxy(column) {
    const blueprint = this;
    return Object.freeze({
      index(options = {}) { blueprint.index(column, options); return blueprint; },
      unique(options = {}) { blueprint.unique(column, options); return blueprint; },
      ttl(seconds = 0, options = {}) { blueprint.ttl(column, seconds, options); return blueprint; },
    });
  }

  export() { return this.indexes.map(normalizeIndexSpec); }

  async build(options = {}) {
    if (this.indexes.length === 0) return [];
    const manager = options.manager instanceof SchemaManager
      ? options.manager
      : (this.manager || Schema._manager(options));
    const collection = manager.collection(this.collectionName, options);
    const created = [];
    const logger = options.logger || manager.logger;

    for (const raw of this.indexes) {
      const specification = normalizeIndexSpec(raw);
      try {
        if (!options.dryRun) await collection.createIndex(specification.key, specification.options);
        created.push(specification);
        logger?.debug?.('RawMongo index prepared', {
          collection: this.collectionName,
          index: specification.options.name,
          dryRun: options.dryRun === true,
        });
      } catch (error) {
        if (options.failFast) throw error;
        logger?.warn?.('RawMongo index creation failed', {
          collection: this.collectionName,
          index: specification.options.name,
          error: error?.message || String(error),
        });
      }
    }
    return created;
  }
}
