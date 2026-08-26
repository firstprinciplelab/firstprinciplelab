'use strict';

// RawMongo integration boundary for Session.
//
// RawNode historically exposed two valid database shapes:
//   1. the Mongo facade/query root: table(collectionName)
//   2. the modern Db/manager surface: collection(collectionName).table()
//
// Session normalizes both shapes once, outside request hot paths, so every
// Mongo-backed component can depend on one stable table(collectionName) API.

const ADAPTERS = new WeakMap();

export function isMongoTableSource(value) {
  return isReference(value) && typeof value.table === 'function';
}

export function isMongoCollectionSource(value) {
  return isReference(value) && typeof value.collection === 'function';
}

export function adaptMongoSource(value, options = {}) {
  if (!isReference(value)) return null;
  if (isMongoTableSource(value)) return value;
  if (!isMongoCollectionSource(value)) return null;

  const key = adapterKey(options);
  let variants = ADAPTERS.get(value);
  if (!variants) {
    variants = new Map();
    ADAPTERS.set(value, variants);
  }
  if (variants.has(key)) return variants.get(key);

  const adapter = new MongoCollectionTableAdapter(value, options);
  variants.set(key, adapter);
  return adapter;
}

export function resolveMongoSource(value, options = {}) {
  const direct = adaptMongoSource(value, options);
  if (direct) return direct;
  if (!isReference(value)) return null;

  const connection = nonEmpty(options.connection);
  const database = nonEmpty(options.database || options.dbName);

  // Multi-connection manager/connection wrappers.
  try {
    const selected = value.connection?.(connection || undefined);
    const adapted = adaptMongoSource(selected, { ...options, connection: null });
    if (adapted) return adapted;

    const db = selected?.db?.(database || undefined);
    const databaseSource = adaptMongoSource(db, { ...options, connection: null, database: null });
    if (databaseSource) return databaseSource;
  } catch {}

  // Manager and MongoClient-style db() surfaces.
  try {
    const db = value.db?.(database || undefined, connection ? { connection } : undefined);
    const adapted = adaptMongoSource(db, { ...options, connection: null, database: null });
    if (adapted) return adapted;
  } catch {}

  // Manager/client factories used by some RawMongo provider generations.
  try {
    const client = value.client?.(connection || undefined);
    const directClient = adaptMongoSource(client, { ...options, connection: null });
    if (directClient) return directClient;

    const db = client?.db?.(database || undefined);
    const adapted = adaptMongoSource(db, { ...options, connection: null, database: null });
    if (adapted) return adapted;
  } catch {}

  try {
    const selected = value.default?.();
    const adapted = resolveMongoSource(selected, options);
    if (adapted) return adapted;
  } catch {}

  return null;
}

export class MongoCollectionTableAdapter {
  constructor(source, options = {}) {
    if (!isMongoCollectionSource(source)) {
      throw new TypeError('MongoCollectionTableAdapter requires a RawMongo source exposing collection().');
    }
    this.source = source;
    this.connection = nonEmpty(options.connection);
    this.database = nonEmpty(options.database || options.dbName);
    this.name = options.name || source.name || 'rawmongo-collection-adapter';
  }

  table(collectionName) {
    const name = String(collectionName || '').trim();
    if (!name) throw new TypeError('RawMongo collection name is required.');

    const selection = compact({
      connection: this.connection,
      database: this.database,
      dbName: this.database,
    });
    const collection = this.source.collection(name, selection);
    if (!collection) {
      throw new TypeError(`RawMongo collection('${name}') returned no collection instance.`);
    }

    if (typeof collection.table === 'function') {
      const table = collection.table();
      if (table) return table;
    }
    if (typeof collection.query === 'function') {
      const table = collection.query();
      if (table) return table;
    }
    if (looksLikeQueryTable(collection)) return collection;

    throw new TypeError(
      `RawMongo collection('${name}') must expose table(), query(), or a compatible fluent query surface.`,
    );
  }

  collection(name, options = {}) {
    return this.source.collection(name, {
      ...compact({ connection: this.connection, database: this.database, dbName: this.database }),
      ...(options || {}),
    });
  }

  async close(...args) {
    if (typeof this.source.close === 'function') return await this.source.close(...args);
    return undefined;
  }
}

function looksLikeQueryTable(value) {
  return isReference(value)
    && typeof value.findOneAndUpdate === 'function'
    && (typeof value.where === 'function' || typeof value.find === 'function');
}

function adapterKey(options) {
  return `${nonEmpty(options.connection) || ''}\u0000${nonEmpty(options.database || options.dbName) || ''}`;
}

function compact(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== null && entry !== ''));
}

function nonEmpty(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized || null;
}

function isReference(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

export default resolveMongoSource;
