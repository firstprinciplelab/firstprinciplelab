'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SessionServiceProvider,
  SessionStoreManager,
  MongoStore,
  MongoSessionRegistry,
  MongoRevocationEpochStore,
} from '../src/session/index.js';
import { resolveMongoSource } from '../src/session/mongo-source.js';

class FakeQueryTable {
  constructor(name) {
    this.name = name;
    this.rows = new Map();
    this._field = null;
    this._value = null;
  }

  async find(id) { return this.rows.get(String(id)) || null; }
  async findOneAndUpdate(filter, update, options = {}) {
    const id = String(filter?._id ?? this._value ?? '');
    const current = this.rows.get(id) || { _id: id, version: 0 };
    if (!current._id && options.upsert !== true) return null;
    const next = {
      ...current,
      ...(update?.$setOnInsert || {}),
      ...(update?.$set || {}),
      version: Number(current.version || 0) + Number(update?.$inc?.version || 0),
    };
    this.rows.set(id, next);
    return next;
  }
  where(field, value) { this._field = field; this._value = value; return this; }
  limit() { return this; }
  async get() {
    if (!this._field) return Array.from(this.rows.values());
    return Array.from(this.rows.values()).filter((row) => String(row[this._field]) === String(this._value));
  }
  async delete() {
    const deleted = this.rows.delete(String(this._value));
    return deleted ? 1 : 0;
  }
}

class FakeCollection {
  constructor(table) { this._table = table; }
  table() { return this._table; }
}

class FakeRawMongoDb {
  constructor() { this.tables = new Map(); }
  collection(name) {
    if (!this.tables.has(name)) this.tables.set(name, new FakeQueryTable(name));
    return new FakeCollection(this.tables.get(name));
  }
}

function application(database) {
  return {
    resolve(key) {
      if (key === 'database') return database;
      return null;
    },
  };
}

test('provider resolves the framework database binding exposed as Db.collection().table()', () => {
  const database = new FakeRawMongoDb();
  const provider = new SessionServiceProvider(application(database));
  const source = provider._resolveMongo({ binding: 'database' });
  assert.equal(typeof source?.table, 'function');
  assert.equal(source.table('sessions').name, 'sessions');
});

test('Mongo source adapter is stable and accepts collection-capable databases', () => {
  const database = new FakeRawMongoDb();
  const first = resolveMongoSource(database);
  const second = resolveMongoSource(database);
  assert.equal(first, second);
  assert.equal(first.table('sessions').name, 'sessions');
});

test('SessionStoreManager builds a MongoStore from SESSION_MONGO_BINDING=database shape', () => {
  const database = new FakeRawMongoDb();
  const manager = new SessionStoreManager({
    app: application(database),
    config: {
      driver: 'mongo',
      ttlMs: 60_000,
      collection: 'sessions',
      mongo: { binding: 'database', collection: 'sessions' },
    },
  });
  const store = manager.store();
  assert.ok(store instanceof MongoStore);
  assert.equal(store.table().name, 'sessions');
});

test('all Mongo-backed session components accept a RawMongo Db collection surface', async () => {
  const database = new FakeRawMongoDb();
  const store = new MongoStore(database, { collection: 'sessions' });
  const registry = new MongoSessionRegistry(database, { collection: 'session_registry' });
  const revocation = new MongoRevocationEpochStore(database, { collection: 'session_revocation_epochs' });

  await store.set('session-a', { userId: 'u1' }, 60_000, { meta: { userId: 'u1' } });
  assert.equal((await store.getWithMeta('session-a')).data.userId, 'u1');
  assert.equal(registry.table().name, 'session_registry');
  assert.equal(revocation.table().name, 'session_revocation_epochs');
});
