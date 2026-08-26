'use strict';

import { EventEmitter } from 'node:events';
import { runMongoContext, getMongoContext } from '../context.js';
import { RawMongoConfigurationError } from '../errors.js';

function nameOf(value, fallback = 'default') {
  const name = String(value || fallback).trim();
  if (!name || name.includes('\0')) throw new RawMongoConfigurationError('RawMongo connection name must be non-empty and contain no null bytes.');
  return name;
}

/** Named, application-scoped RawMongo connection registry. */
export class RawMongoManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.defaultConnection = nameOf(options.defaultConnection || options.default || 'default');
    this.connections = new Map();
    this.factories = new Map();
    this._connectPromises = new Map();
    this.closed = false;
    this.maxConnections = Math.max(1, Number(options.maxConnections) || 128);
    if (options.connections) {
      for (const [name, value] of Object.entries(options.connections)) {
        if (value && typeof value.connect === 'function') this.add(name, value);
        else if (typeof value === 'function') this.factory(name, value);
      }
    }
  }

  add(name, client, options = {}) {
    const key = nameOf(name);
    if (!client || typeof client.db !== 'function') throw new TypeError(`RawMongo connection [${key}] must expose db().`);
    if (!this.connections.has(key) && this.connections.size >= this.maxConnections) {
      throw new RawMongoConfigurationError(`RawMongo connection registry exceeded ${this.maxConnections} entries.`, { code: 'RAWMONGO_CONNECTION_REGISTRY_FULL' });
    }
    if (this.connections.has(key) && options.replace !== true) throw new RawMongoConfigurationError(`RawMongo connection [${key}] is already registered.`);
    this.connections.set(key, Object.freeze({ client, owned: options.owned === true, database: options.database || null, registeredAt: Date.now() }));
    this.emit('connectionRegistered', { name: key, owned: options.owned === true, database: options.database || null });
    return this;
  }

  factory(name, callback, options = {}) {
    const key = nameOf(name);
    if (typeof callback !== 'function') throw new TypeError('RawMongoManager.factory(name, callback) requires a function.');
    if (this.factories.has(key) && options.replace !== true) throw new RawMongoConfigurationError(`RawMongo connection factory [${key}] is already registered.`);
    this.factories.set(key, Object.freeze({ callback, owned: options.owned !== false, database: options.database || null }));
    return this;
  }

  has(name = this.defaultConnection) { return this.connections.has(nameOf(name)) || this.factories.has(nameOf(name)); }

  currentName(fallback = this.defaultConnection) {
    return nameOf(getMongoContext()?.connectionName || fallback, this.defaultConnection);
  }

  client(name = null) {
    const key = nameOf(name || this.currentName());
    const record = this.connections.get(key);
    if (!record) throw new RawMongoConfigurationError(`RawMongo connection [${key}] is not connected.`, { code: 'RAWMONGO_CONNECTION_NOT_READY', details: { name: key } });
    return record.client;
  }

  async connect(name = null, options = {}) {
    if (this.closed) throw new RawMongoConfigurationError('RawMongoManager is closed.');
    const key = nameOf(name || this.currentName());
    const existing = this.connections.get(key);
    if (existing) {
      if (existing.client.connected || existing.client.s?.connected) return existing.client;
      await existing.client.connect?.(options);
      return existing.client;
    }
    if (this._connectPromises.has(key)) return this._connectPromises.get(key);
    const definition = this.factories.get(key);
    if (!definition) throw new RawMongoConfigurationError(`RawMongo connection [${key}] is not defined.`, { code: 'RAWMONGO_CONNECTION_UNDEFINED' });
    const promise = (async () => {
      const client = await definition.callback({ name: key, manager: this, options });
      if (!client || typeof client.db !== 'function') throw new TypeError(`RawMongo connection factory [${key}] did not return a client.`);
      await client.connect?.(options);
      this.add(key, client, { replace: true, owned: definition.owned, database: definition.database });
      this.emit('connectionReady', { name: key, database: definition.database });
      return client;
    })().finally(() => this._connectPromises.delete(key));
    this._connectPromises.set(key, promise);
    return promise;
  }

  db(name = null, database = null, options = {}) {
    const key = nameOf(name || this.currentName());
    const record = this.connections.get(key);
    if (!record) return this.connect(key, options).then((client) => client.db(database || options.database || this.factories.get(key)?.database));
    return record.client.db(database || options.database || record.database);
  }

  model(ModelClass, options = {}) {
    if (typeof ModelClass !== 'function') throw new TypeError('RawMongoManager.model(ModelClass) requires a model class.');
    const name = nameOf(options.connection || this.currentName());
    const client = this.client(name);
    const database = options.database || this.connections.get(name)?.database || ModelClass.database || null;
    const Scoped = ModelClass.onConnection ? ModelClass.onConnection(name, { manager: this }) : class extends ModelClass {};
    Scoped.setClient(client);
    if (database) Scoped.setDatabase(database);
    return Scoped;
  }

  run(name, callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('RawMongoManager.run(name, callback) requires a callback.');
    const connectionName = nameOf(name || this.defaultConnection);
    return runMongoContext({ ...(getMongoContext() || {}), ...options, connectionName }, () => callback(this.client(connectionName), this));
  }

  setDefault(name) { this.defaultConnection = nameOf(name); return this; }

  snapshot() {
    return Object.freeze({
      defaultConnection: this.defaultConnection,
      maxConnections: this.maxConnections,
      closed: this.closed,
      connections: Object.freeze(Array.from(this.connections, ([name, record]) => Object.freeze({
        name,
        owned: record.owned,
        database: record.database,
        connected: record.client?.connected === true || record.client?.s?.connected === true,
        registeredAt: record.registeredAt,
      }))),
      factories: Object.freeze(Array.from(this.factories.keys())),
      connecting: Object.freeze(Array.from(this._connectPromises.keys())),
    });
  }

  async close(options = {}) {
    if (this.closed) return this.snapshot();
    this.closed = true;
    await Promise.allSettled(Array.from(this._connectPromises.values()));
    const tasks = [];
    for (const [name, record] of this.connections) {
      if (record.owned || options.closeExternal === true) tasks.push(Promise.resolve(record.client.close?.(options)).catch((error) => this.emit('connectionCloseFailed', { name, error })));
    }
    await Promise.allSettled(tasks);
    this.connections.clear();
    this._connectPromises.clear();
    this.emit('closed');
    return this.snapshot();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default RawMongoManager;
