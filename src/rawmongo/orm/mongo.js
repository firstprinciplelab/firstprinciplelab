
'use strict';

// src/rawmongo/orm/mongo.js
import BSON from '#bson';
import { UnitOfWork } from './unit-of-work.js';
import { Collection } from '../driver/collection.js';
import { GridFSBucket } from '../gridfs/bucket.js';
import { Model } from './model.js';
import { runMongoContext, getMongoContext } from '../context.js';

const {
  ObjectId,
  Decimal128,
  Long,
  Timestamp,
  Double,
  Int32,
  MinKey,
  MaxKey,
  UUID,
  Binary,
} = BSON;

const RAW_DB = Symbol.for('rawnode.rawmongo.rawDb');
const SHELL_PROXY = Symbol.for('rawnode.rawmongo.shellProxy');
const SHELL_DB_PROXY_CACHE = new WeakMap();

const DYNAMIC_COLLECTION_DENY = new Set([
  '',
  'then',
  'catch',
  'finally',
  'constructor',
  'prototype',
  '__proto__',
  'inspect',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeName(value, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value);
}

function assertCollectionName(name) {
  const out = normalizeName(name, null);
  if (!out || out.includes('\0')) {
    throw new Error('Mongo: collection name must be a non-empty string without null bytes.');
  }
  return out;
}

function stripInternalOptions(options = {}) {
  if (!options || typeof options !== 'object') return {};

  const {
    client: _client,
    dbName: _dbName,
    database: _database,
    shell: _shell,
    proxy: _proxy,
    raw: _raw,
    cache: _cache,
    collectionOptions: _collectionOptions,
    transactionOptions: _transactionOptions,
    ...rest
  } = options;

  return rest;
}

function collectionOptionsFrom(options = {}) {
  if (!options || typeof options !== 'object') return {};

  const explicit = isPlainObject(options.collectionOptions) ? options.collectionOptions : null;
  const {
    client: _client,
    dbName: _dbName,
    database: _database,
    shell: _shell,
    proxy: _proxy,
    raw: _raw,
    cache: _cache,
    collectionOptions: _collectionOptions,
    transactionOptions: _transactionOptions,
    session: _session,
    ...rest
  } = options;

  return explicit ? { ...rest, ...explicit } : rest;
}

function sessionOptionsFrom(options = {}) {
  if (!options || typeof options !== 'object') return {};

  const {
    client: _client,
    dbName: _dbName,
    database: _database,
    shell: _shell,
    proxy: _proxy,
    raw: _raw,
    cache: _cache,
    collectionOptions: _collectionOptions,
    transactionOptions: _transactionOptions,
    ...rest
  } = options;

  return rest;
}

function canTreatAsDynamicCollectionProperty(prop) {
  if (typeof prop !== 'string') return false;
  if (DYNAMIC_COLLECTION_DENY.has(prop)) return false;
  if (prop.includes('\0')) return false;
  return true;
}

function getCachedShellProxy(db, options) {
  if (!db || !db.client || !db.databaseName || options.cache === false) return null;

  let perClient = SHELL_DB_PROXY_CACHE.get(db.client);
  if (!perClient) {
    perClient = new Map();
    SHELL_DB_PROXY_CACHE.set(db.client, perClient);
  }

  return perClient.get(db.databaseName) || null;
}

function setCachedShellProxy(db, proxy, options) {
  if (!db || !db.client || !db.databaseName || options.cache === false) return;

  let perClient = SHELL_DB_PROXY_CACHE.get(db.client);
  if (!perClient) {
    perClient = new Map();
    SHELL_DB_PROXY_CACHE.set(db.client, perClient);
  }

  perClient.set(db.databaseName, proxy);
}

function createShellDbProxy(db, options = {}) {
  if (!db || typeof db !== 'object') return db;
  if (db[SHELL_PROXY]) return db;
  if (options.proxy === false || options.shell === false || options.raw === true) return db;

  const cached = getCachedShellProxy(db, options);
  if (cached) return cached;

  const collections = new Map();

  const handler = {
    get(target, prop, receiver) {
      if (prop === RAW_DB) return target;
      if (prop === SHELL_PROXY) return true;
      if (prop === Symbol.toStringTag) return 'RawMongoShellDb';

      if (typeof prop === 'symbol') {
        return Reflect.get(target, prop, receiver);
      }

      // Prevent Promise assimilation: await Mongo.db('app') should not hang.
      if (prop === 'then' || prop === 'catch' || prop === 'finally') {
        return undefined;
      }

      if (prop === 'toString') {
        return () => `[RawMongo Db: ${target.databaseName}]`;
      }

      if (prop === 'valueOf') {
        return () => target;
      }

      if (prop === 'toJSON') {
        return () => ({ databaseName: target.databaseName });
      }

      // Keep real Db methods/properties first, so db.stats() means Db.stats(),
      // not the "stats" collection. Use db.getCollection('stats') for collisions.
      if (Reflect.has(target, prop)) {
        const value = Reflect.get(target, prop, receiver);

        if (typeof value !== 'function') return value;

        if (prop === 'getSiblingDB') {
          return (name) => createShellDbProxy(target.getSiblingDB(name), options);
        }

        return value.bind(target);
      }

      if (!canTreatAsDynamicCollectionProperty(prop)) {
        return undefined;
      }

      let collection = collections.get(prop);
      if (!collection) {
        collection = target.collection(prop);
        collections.set(prop, collection);
      }

      return collection;
    },

    has(target, prop) {
      return Reflect.has(target, prop) || canTreatAsDynamicCollectionProperty(prop);
    },
  };

  const proxy = new Proxy(db, handler);
  setCachedShellProxy(db, proxy, options);
  return proxy;
}

/**
 * Pillar 3: Mongo — Native Driver + mongosh Compatibility Facade.
 *
 * Core promises:
 * - `new Mongo('users')` remains an alias for `client.db().collection('users')`.
 * - `Mongo.collection('users')` returns a raw driver Collection.
 * - `Mongo.db('app')` returns a Db-compatible shell proxy: db.users.find(...).
 * - `Mongo.rawDb('app')` returns the unproxied Db for exact driver internals.
 * - No external dependencies. No sync I/O. No hot-path blocking.
 */
export class Mongo {
  static _client = null;
  static _dbName = null;
  static _app = null;

  static BSON = BSON;
  static Collection = Collection;
  static GridFSBucket = GridFSBucket;

  static ObjectId = ObjectId;
  static Decimal128 = Decimal128;
  static Long = Long;
  static Timestamp = Timestamp;
  static Double = Double;
  static Int32 = Int32;
  static MinKey = MinKey;
  static MaxKey = MaxKey;
  static UUID = UUID;
  static Binary = Binary;

  static RAW_DB = RAW_DB;
  static SHELL_PROXY = SHELL_PROXY;

  /**
   * @param {string} collectionName
   * @param {Object} options
   * @returns {Collection}
   */
  constructor(collectionName, options = {}) {
    return Mongo.collection(collectionName, options);
  }

  // ==========================================
  // Configuration / container integration
  // ==========================================

  static setApplication(app) {
    Mongo._app = app || null;
    return Mongo;
  }

  static setApp(app) {
    return Mongo.setApplication(app);
  }

  static setClient(client, options = {}) {
    if (!client) throw new Error('Mongo.setClient(client): client is required.');

    Mongo._client = client;

    if (options.syncModel !== false && Model._client !== client) {
      Model.setClient(client);
    }

    if (options.dbName || options.database) {
      Mongo.setDbName(options.dbName || options.database);
    }

    return Mongo;
  }

  static clearClient(options = {}) {
    const syncModel = options.syncModel === true;
    Mongo._client = null;
    if (syncModel) Model._client = null;
    return Mongo;
  }

  static setDbName(name) {
    const dbName = normalizeName(name, null);
    if (!dbName || dbName.includes('\0')) {
      throw new Error('Mongo.setDbName(name): database name must be a non-empty string without null bytes.');
    }

    Mongo._dbName = dbName;
    Model._dbName = dbName;
    return Mongo;
  }

  static configure(options = {}) {
    if (options.app) Mongo.setApplication(options.app);
    if (options.client) Mongo.setClient(options.client, options);
    if (options.dbName || options.database) Mongo.setDbName(options.dbName || options.database);
    return Mongo;
  }

  static hasClient() {
    return !!(Mongo._client || Model._client || Mongo._tryResolveClientFromApp());
  }

  static client(options = {}) {
    return Mongo.resolveClient(options);
  }

  static getClient(options = {}) {
    return Mongo.resolveClient(options);
  }

  static getMongo(options = {}) {
    return Mongo.resolveClient(options);
  }

  static getDbName(options = {}) {
    return Mongo.resolveDbName(options.dbName || options.database);
  }

  static getName(options = {}) {
    return Mongo.getDbName(options);
  }

  static resolveClient(options = {}) {
    const explicit = options && typeof options === 'object' ? options.client : null;
    const client = explicit || Mongo._client || Model._client || Mongo._tryResolveClientFromApp();

    if (!client) {
      throw new Error('Mongo: Client not connected. Call Mongo.setClient(client), Mongo.connect(uri), or boot RawMongoServiceProvider first.');
    }

    return client;
  }

  static resolveDbName(name = undefined) {
    const dbName = normalizeName(name, null) || Mongo._dbName || Model._dbName || 'test';
    return String(dbName);
  }

  static _tryResolveClientFromApp() {
    const app = Mongo._app;
    if (!app || typeof app.resolve !== 'function') return null;

    try {
      if (app.container?.has?.('mongoClient')) {
        const direct = app.resolve('mongoClient');
        if (direct) return direct;
      }
    } catch {
      // ignore
    }

    try {
      if (app.container?.has?.('mongo')) {
        const manager = app.resolve('mongo');
        if (manager && typeof manager.client === 'function') return manager.client();
      }
    } catch {
      // ignore
    }

    return null;
  }

  // ==========================================
  // Connection lifecycle
  // ==========================================

  static async connect(uri, options = {}) {
    const url = uri || options.uri || options.url || process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!url) throw new Error('Mongo.connect(uri): connection URI is required.');

    // Dynamic import avoids a module-init cycle because MongoClient imports Mongo.
    const { MongoClient } = await import('../driver/mongo_client.js');
    const client = new MongoClient(url, options);

    await client.connect();

    Mongo.setClient(client);

    if (options.dbName || options.database) {
      Mongo.setDbName(options.dbName || options.database);
    }

    return client;
  }

  static async disconnect(options = {}) {
    const client = Mongo._client || Model._client || Mongo._tryResolveClientFromApp();
    if (!client) return false;

    if (typeof client.close === 'function') {
      await client.close();
    }

    if (options.clear !== false) {
      Mongo._client = null;
      if (Model._client === client) Model._client = null;
    }

    return true;
  }

  static async close(options = {}) {
    return Mongo.disconnect(options);
  }

  // ==========================================
  // Db access: native + shell
  // ==========================================

  static rawDb(name = undefined, options = {}) {
    if (isPlainObject(name)) {
      options = name;
      name = options.dbName || options.database;
    }

    const client = Mongo.resolveClient(options);
    const dbName = Mongo.resolveDbName(name || options.dbName || options.database);
    return client.db(dbName);
  }

  static db(name = undefined, options = {}) {
    if (isPlainObject(name)) {
      options = name;
      name = options.dbName || options.database;
    }

    return Mongo.shell(name, options);
  }

  static getDB(name = undefined, options = {}) {
    return Mongo.db(name, options);
  }

  static use(name, options = {}) {
    Mongo.setDbName(name);
    return Mongo.db(name, options);
  }

  static getSiblingDB(name, options = {}) {
    return Mongo.db(name, options);
  }

  static shell(name = undefined, options = {}) {
    const db = Mongo.rawDb(name, options);
    return createShellDbProxy(db, options);
  }

  static unwrapDb(db) {
    return db && db[RAW_DB] ? db[RAW_DB] : db;
  }

  // ==========================================
  // Collection access
  // ==========================================

  static collection(name, options = {}) {
    const collectionName = assertCollectionName(name);
    const db = Mongo.rawDb(options.dbName || options.database, options);
    return db.collection(collectionName, collectionOptionsFrom(options));
  }

  static getCollection(name, options = {}) {
    return Mongo.collection(name, options);
  }

  static get(name, options = {}) {
    return Mongo.collection(name, options);
  }

  static table(name, options = {}) {
    return Mongo.collection(name, options).table();
  }

  static query(name, options = {}) {
    return Mongo.table(name, options);
  }

  static async withCollection(name, callback, options = {}) {
    if (typeof callback !== 'function') {
      throw new TypeError('Mongo.withCollection(name, callback): callback must be a function.');
    }

    return callback(Mongo.collection(name, options));
  }

  // ==========================================
  // Commands / admin / GridFS
  // ==========================================

  static command(command, options = {}) {
    return Mongo.rawDb(options.dbName || options.database, options).command(command, stripInternalOptions(options));
  }

  static runCommand(command, options = {}) {
    return Mongo.command(command, options);
  }

  static admin(options = {}) {
    return Mongo.rawDb(options.dbName || options.database, options).admin();
  }

  static gridfs(options = {}) {
    return new GridFSBucket(
      Mongo.rawDb(options.dbName || options.database, options),
      stripInternalOptions(options)
    );
  }

  static watch(pipeline = [], options = {}) {
    return Mongo.resolveClient(options).watch(pipeline, stripInternalOptions(options));
  }

  static async ping(options = {}) {
    return Mongo.command({ ping: 1 }, options);
  }

  static context(context, callback) {
    return runMongoContext(context, callback);
  }

  static getContext() {
    return getMongoContext();
  }

  static health(options = {}) {
    return Mongo.resolveClient(options).health(options);
  }

  static metrics(options = {}) {
    return Mongo.resolveClient(options).metrics();
  }

  static diagnostics(options = {}) {
    return Mongo.resolveClient(options).diagnostics();
  }

  static prometheus(options = {}) {
    return Mongo.resolveClient(options).exportPrometheus();
  }

  static useCommandMiddleware(fn, options = {}) {
    Mongo.resolveClient(options).useCommandMiddleware(fn);
    return Mongo;
  }

  static async stats(options = {}) {
    return Mongo.rawDb(options.dbName || options.database, options).stats(stripInternalOptions(options));
  }

  static async listCollections(options = {}) {
    return Mongo.rawDb(options.dbName || options.database, options).collections(stripInternalOptions(options));
  }

  static async getCollectionNames(options = {}) {
    return Mongo.rawDb(options.dbName || options.database, options).getCollectionNames();
  }

  static async listDatabases(options = {}) {
    return Mongo.admin(options).listDatabases(stripInternalOptions(options));
  }

  static async serverStatus(options = {}) {
    return Mongo.admin(options).serverStatus(stripInternalOptions(options));
  }

  // ==========================================
  // Sessions / transactions
  // ==========================================

  static startSession(options = {}) {
    return Mongo.resolveClient(options).startSession(sessionOptionsFrom(options));
  }

  static async withSession(callback, options = {}) {
    if (typeof callback !== 'function') {
      throw new TypeError('Mongo.withSession(callback): callback must be a function.');
    }

    const client = Mongo.resolveClient(options);
    const session = client.startSession(sessionOptionsFrom(options));
    const dbName = options.dbName || options.database || Mongo.getDbName();

    try {
      return await callback(session, {
        client,
        db: Mongo.db(dbName, { client }),
        rawDb: Mongo.rawDb(dbName, { client }),
        collection: (name, collectionOptions = {}) => Mongo.collection(name, {
          ...collectionOptions,
          client,
          dbName,
        }),
        Mongo,
      });
    } finally {
      if (session && typeof session.endSession === 'function') {
        await session.endSession();
      }
    }
  }

  static async transaction(callback, options = {}) {
    if (typeof callback !== 'function') {
      throw new TypeError('Mongo.transaction(callback): callback must be a function.');
    }

    const { transactionOptions = {}, ...sessionOptions } = options || {};

    return Mongo.withSession((session, ctx) => {
      if (!session || typeof session.withTransaction !== 'function') {
        throw new Error('Mongo.transaction(): current client does not support sessions/transactions.');
      }

      return session.withTransaction(() => callback(session, ctx), transactionOptions);
    }, sessionOptions);
  }

  static async withTransaction(callback, options = {}) {
    return Mongo.transaction(callback, options);
  }

  static unitOfWork(options = {}) {
    return new UnitOfWork(Mongo.resolveClient(options), options);
  }

  static async withUnitOfWork(callback, options = {}) {
    const unit = Mongo.unitOfWork(options);
    return unit.run(callback, options);
  }

  // ==========================================
  // BSON helpers
  // ==========================================

  static objectId(value = undefined) {
    if (value instanceof ObjectId) return value;
    return value === undefined || value === null || value === '' ? new ObjectId() : new ObjectId(value);
  }

  static id(value = undefined) {
    return Mongo.objectId(value);
  }

  static isObjectId(value) {
    if (value instanceof ObjectId) return true;
    return typeof ObjectId?.isValid === 'function' ? ObjectId.isValid(value) : false;
  }

  static types() {
    return {
      BSON,
      ObjectId,
      Decimal128,
      Long,
      Timestamp,
      Double,
      Int32,
      MinKey,
      MaxKey,
      UUID,
      Binary,
      Collection,
      GridFSBucket,
    };
  }

  // ==========================================
  // Shell help / diagnostics
  // ==========================================

  static help() {
    return {
      connection: [
        'Mongo.connect(uri, options)',
        'Mongo.client()',
        'Mongo.close()',
      ],
      database: [
        'Mongo.db(name).users.find({...})',
        'Mongo.rawDb(name).collection("users")',
        'Mongo.use(name)',
        'Mongo.command({ ping: 1 })',
      ],
      collection: [
        'Mongo.collection("users")',
        'Mongo.getCollection("users")',
        'Mongo.table("users")',
      ],
      sessions: [
        'Mongo.withSession(async (session) => { ... })',
        'Mongo.transaction(async (session) => { ... })',
      ],
      bson: [
        'Mongo.ObjectId',
        'Mongo.objectId(value)',
        'Mongo.isObjectId(value)',
        'Mongo.BSON',
      ],
    };
  }
}

export { createShellDbProxy as createMongoShellDbProxy, RAW_DB as RAW_MONGO_DB_SYMBOL };
