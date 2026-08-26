'use strict';

// src/session/store-manager.js
// Named stores, custom drivers, capability snapshots, and explicit ownership.

import { MemoryStore } from './store.js';
import { NativeStore } from './store-native.js';
import { RedisStore } from './store-redis.js';
import { MongoStore } from './store-mongo.js';
import { EncryptedStore } from './store-encrypted.js';
import { storeCapabilities } from './store-capabilities.js';
import { SessionConfigurationError } from './errors.js';
import { resolveMongoSource } from './mongo-source.js';

const STATELESS = new Set(['stateless', 'cookie', 'cookies']);

export class SessionStoreManager {
  constructor(options = {}) {
    // V1 Foundation compatibility accepted `new SessionStoreManager(provider)`.
    // Keep that constructor shape while retaining the standalone options form.
    this.provider = typeof options?.config === 'function' && options?.app
      ? options
      : null;
    this.app = this.provider?.app || options.app || null;
    this.config = this.provider ? null : (options.config || {});
    this.logger = options.logger || this.provider?.logger || console;
    this.factories = new Map();
    this.customDrivers = this.factories;
    this.instances = new Map();
    this.transferred = new Set();
    for (const [driver, factory] of Object.entries(options.drivers || {})) this.extend(driver, factory);
  }

  _configuration() {
    if (!this.provider) return this.config || {};
    if (typeof this.provider._runtimeConfigurationForStores === 'function') {
      return this.provider._runtimeConfigurationForStores();
    }
    return this.provider.config?.() || {};
  }

  extend(driver, factory, options = {}) {
    const name = normalizeDriver(driver);
    if (!name || typeof factory !== 'function') throw new TypeError('SessionStoreManager.extend(driver, factory) requires a driver name and factory function.');
    if (this.factories.has(name) && options.replace !== true) throw new SessionConfigurationError(`Session store driver '${name}' is already registered.`, { code: 'SESSION_DRIVER_DUPLICATE' });
    this.factories.set(name, factory);
    return this;
  }

  hasDriver(driver) {
    const name = normalizeDriver(driver);
    return ['memory', 'native', 'redis', 'mongo', 'stateless'].includes(name) || this.factories.has(name);
  }

  store(name = 'default', overrides = {}) {
    const root = this._configuration();
    const stores = isPlain(root.stores) ? root.stores : {};
    const named = name === 'default'
      ? {}
      : (isPlain(stores[name]) ? stores[name] : { driver: name });
    const options = deepMerge(root, named, overrides);
    const driver = normalizeDriver(options.driver || root.driver || 'native');
    const cacheKey = `${String(name)}:${driver}`;
    if (!this.instances.has(cacheKey)) this.instances.set(cacheKey, this._make(driver, options, name));
    return this.instances.get(cacheKey);
  }

  _make(driver, options, name) {
    if (STATELESS.has(driver)) return null;
    let store;
    if (driver === 'memory') store = new MemoryStore({ ...options.memory, ...options.storeOptions, defaultTtlMs: options.ttlMs });
    else if (driver === 'native') {
      const cache = options.cache || safeResolve(this.app, 'cache.sessions') || safeResolve(this.app, 'cache.session') || safeResolve(this.app, 'cache');
      store = new NativeStore({ ...options.native, ...options.storeOptions, cache: cache || undefined, owned: false, ttlMs: options.ttlMs });
    } else if (driver === 'redis') {
      const client = options.redis?.client || options.client || safeResolve(this.app, 'redis.sessions') || safeResolve(this.app, 'redis.client') || safeResolve(this.app, 'redis');
      if (!client) throw new SessionConfigurationError('Redis session driver requires a Redis client binding.', { code: 'SESSION_REDIS_CLIENT_MISSING' });
      store = new RedisStore(client, {
        ...options.redis,
        ...options.storeOptions,
        prefix: options.prefix ?? options.redis?.prefix,
        lockPrefix: options.lockPrefix ?? options.redis?.lockPrefix,
        owned: false,
      });
    } else if (driver === 'mongo') {
      const mongoOptions = options.mongo || {};
      const resolution = {
        connection: mongoOptions.connection ?? options.connection,
        database: mongoOptions.database ?? mongoOptions.dbName ?? options.database ?? options.dbName,
      };
      const candidates = [
        mongoOptions.client,
        mongoOptions.mongo,
        options.client,
        mongoOptions.binding ? safeResolve(this.app, mongoOptions.binding) : null,
        safeResolve(this.app, 'mongo'),
        safeResolve(this.app, 'database'),
        safeResolve(this.app, 'db'),
        safeResolve(this.app, 'rawmongo'),
        safeResolve(this.app, 'Mongo'),
      ];
      let mongo = null;
      for (const candidate of candidates) {
        mongo = resolveMongoSource(candidate, resolution);
        if (mongo) break;
      }
      if (!mongo) {
        throw new SessionConfigurationError(
          'Mongo session driver requires a RawMongo binding exposing table() or collection().',
          { code: 'SESSION_MONGO_CLIENT_MISSING' },
        );
      }
      store = new MongoStore(mongo, {
        ...mongoOptions,
        ...options.storeOptions,
        collection: options.collection ?? mongoOptions.collection,
        owned: false,
      });
    } else if (this.factories.has(driver)) {
      store = this.factories.get(driver)({
        app: this.app,
        manager: this,
        name,
        driver,
        options,
        config: options,
        provider: this.provider,
      });
    } else {
      throw new SessionConfigurationError(`Unsupported session store driver '${driver}'.`, {
        code: 'SESSION_DRIVER_INVALID',
        details: { driver, supported: ['memory', 'native', 'redis', 'mongo', 'stateless', ...this.factories.keys()] },
      });
    }

    if (options.encryption?.enabled === true && store) {
      const secrets = options.encryption.keys || options.encryption.secret || options.keys || options.secret;
      store = new EncryptedStore(store, secrets, {
        ...options.encryption,
        owned: true,
        audience: options.token?.audience,
      });
    }
    return store;
  }

  transfer(store) { if (store) this.transferred.add(store); return store; }
  forget(name = null) {
    if (name == null) { this.instances.clear(); this.transferred.clear(); return this; }
    for (const key of [...this.instances.keys()]) if (key.startsWith(`${name}:`)) this.instances.delete(key);
    return this;
  }

  capabilities(name = 'default') { return storeCapabilities(this.store(name)); }
  stores() {
    return Object.fromEntries(this.instances.entries());
  }
  stats() {
    const output = {};
    for (const [name, store] of this.instances) output[name] = store?.stats?.() || null;
    return output;
  }
  async health() {
    const stores = {};
    let ok = true;
    for (const [name, store] of this.instances) {
      const health = store?.health ? await store.health() : { ok: !!store, driver: name };
      stores[name] = health;
      if (health?.ok === false) ok = false;
    }
    return { ok, stores };
  }
  snapshot() {
    const config = this._configuration();
    return {
      default: normalizeDriver(config.driver || 'native'),
      customDrivers: [...this.factories.keys()],
      stores: [...this.instances.entries()].map(([key, store]) => ({ key, driver: store?.name || 'stateless', capabilities: storeCapabilities(store), transferred: this.transferred.has(store) })),
    };
  }
  diagnostics() { return this.snapshot(); }

  async close() {
    const closed = new Set();
    for (const store of this.instances.values()) {
      if (!store || closed.has(store) || this.transferred.has(store)) continue;
      closed.add(store);
      await store.close?.();
    }
    this.instances.clear();
    this.transferred.clear();
  }
}

function normalizeDriver(value) { const driver = String(value || '').trim().toLowerCase(); if (driver === 'mongodb') return 'mongo'; if (driver === 'cookies' || driver === 'cookie') return 'stateless'; return driver; }
function isPlain(value) { if (!value || typeof value !== 'object' || Array.isArray(value)) return false; const prototype = Object.getPrototypeOf(value); return prototype === Object.prototype || prototype === null; }
function deepMerge(...values) { const output = {}; for (const value of values) for (const [key, child] of Object.entries(isPlain(value) ? value : {})) output[key] = isPlain(child) && isPlain(output[key]) ? deepMerge(output[key], child) : child; return output; }
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }

export default SessionStoreManager;
