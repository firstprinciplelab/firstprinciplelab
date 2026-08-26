'use strict';

// src/session/revocation.js
// User/tenant revocation epochs invalidate whole session families in O(1).

import { resolveMongoSource } from './mongo-source.js';

export class MemoryRevocationEpochStore {
  constructor(options = {}) {
    this.name = options.name || 'memory-revocation';
    this.values = new Map();
    this._closed = false;
  }
  key(scope, id) { return `${scope}:${String(id)}`; }
  async get(scope, id) { return id == null ? 0 : (this.values.get(this.key(scope, id)) || 0); }
  async bump(scope, id) {
    if (id == null) return 0;
    const key = this.key(scope, id);
    const next = (this.values.get(key) || 0) + 1;
    this.values.set(key, next);
    return next;
  }
  async health() { return { ok: !this._closed, driver: this.name, entries: this.values.size }; }
  stats() { return { driver: this.name, entries: this.values.size, closed: this._closed }; }
  async close() { this._closed = true; this.values.clear(); }
}

export class RedisRevocationEpochStore {
  constructor(clientOrOptions = {}, maybeOptions = {}) {
    const options = clientOrOptions?.client ? clientOrOptions : { ...maybeOptions, client: clientOrOptions };
    if (!options.client) throw new TypeError('RedisRevocationEpochStore requires a Redis client.');
    this.client = options.client;
    this.prefix = options.prefix || 'rawnode:sessions:epoch:';
    this.name = options.name || 'redis-revocation';
    this.ownsClient = options.owned === true;
    this._stats = { reads: 0, bumps: 0, errors: 0, createdAt: Date.now() };
  }
  key(scope, id) { return `${this.prefix}${scope}:${encodeURIComponent(String(id))}`; }
  async get(scope, id) {
    if (id == null) return 0;
    this._stats.reads++;
    return Number(await this.client.get(this.key(scope, id))) || 0;
  }
  async bump(scope, id) {
    if (id == null) return 0;
    this._stats.bumps++;
    return Number(await this.client.incr(this.key(scope, id))) || 0;
  }
  async health() {
    try { await this.client.ping?.(); return { ok: true, driver: this.name, stats: this.stats() }; }
    catch (error) { this._stats.errors++; return { ok: false, driver: this.name, error: error?.message || String(error), stats: this.stats() }; }
  }
  stats() { return { ...this._stats, ownsClient: this.ownsClient, uptimeMs: Date.now() - this._stats.createdAt }; }
  async close() {
    if (!this.ownsClient) return;
    if (typeof this.client.quit === 'function') await this.client.quit();
    else if (typeof this.client.close === 'function') await this.client.close();
  }
}

export class MongoRevocationEpochStore {
  constructor(mongoOrOptions = {}, maybeOptions = {}) {
    const direct = resolveMongoSource(mongoOrOptions, maybeOptions);
    if (direct) {
      this.mongo = direct;
      this.options = maybeOptions || {};
    } else {
      this.options = mongoOrOptions || {};
      this.mongo = resolveMongoSource(this.options.mongo || this.options.client || null, this.options);
    }
    if (!this.mongo) {
      throw new TypeError('MongoRevocationEpochStore requires a RawMongo source exposing table() or collection().');
    }
    this.collection = this.options.collection || 'session_revocation_epochs';
    this.name = this.options.name || 'mongo-revocation';
    this.ownsClient = this.options.owned === true;
    this._stats = { reads: 0, bumps: 0, errors: 0, createdAt: Date.now() };
  }
  table() { return this.mongo.table(this.collection); }
  id(scope, id) { return `${scope}:${String(id)}`; }
  async get(scope, id) {
    if (id == null) return 0;
    this._stats.reads++;
    const table = this.table();
    const doc = typeof table.find === 'function'
      ? await table.find(this.id(scope, id))
      : await table.where('_id', this.id(scope, id)).first();
    return Number(doc?.epoch) || 0;
  }
  async bump(scope, id) {
    if (id == null) return 0;
    this._stats.bumps++;
    const now = new Date();
    const doc = await this.table().findOneAndUpdate(
      { _id: this.id(scope, id) },
      {
        $inc: { epoch: 1 },
        $set: { scope, subject_id: String(id), updated_at: now },
        $setOnInsert: { created_at: now },
      },
      { upsert: true, returnDocument: 'after', returnOriginal: false },
    );
    return Number(doc?.epoch ?? doc?.value?.epoch) || 1;
  }
  async health() {
    try {
      const table = this.table();
      if (typeof table.limit === 'function') await table.limit(1).get?.();
      return { ok: true, driver: this.name, stats: this.stats() };
    } catch (error) {
      this._stats.errors++;
      return { ok: false, driver: this.name, error: error?.message || String(error), stats: this.stats() };
    }
  }
  stats() { return { ...this._stats, collection: this.collection, ownsClient: this.ownsClient, uptimeMs: Date.now() - this._stats.createdAt }; }
  async close() { if (this.ownsClient) await this.mongo.close?.(); }
}

export class SessionRevocationService {
  constructor(storeOrOptions = new MemoryRevocationEpochStore(), maybeOptions = {}) {
    const objectForm = storeOrOptions && typeof storeOrOptions === 'object' && storeOrOptions.store
      && typeof storeOrOptions.get !== 'function';
    const options = objectForm ? storeOrOptions : maybeOptions;
    this.store = objectForm ? storeOrOptions.store : storeOrOptions;
    if (!this.store || typeof this.store.get !== 'function' || typeof this.store.bump !== 'function') {
      this.store = new MemoryRevocationEpochStore();
      this.ownsStore = true;
    } else {
      this.ownsStore = options.owned !== false;
    }
    this.enabled = options.enabled === true;
    this.failClosed = options.failClosed === true;
    this.cacheTtlMs = Math.max(0, Number(options.cacheTtlMs) || 5_000);
    this.maxCacheEntries = Math.max(1, Number(options.maxCacheEntries) || 100_000);
    this.cache = new Map();
    this.name = options.name || 'session-revocation';
    this._stats = { reads: 0, cacheHits: 0, cacheMisses: 0, checks: 0, revoked: 0, bumps: 0, errors: 0 };
  }

  _cacheKey(scope, id) { return `${scope}:${String(id)}`; }
  _cacheSet(key, value) {
    if (this.cache.size >= this.maxCacheEntries && !this.cache.has(key)) this.cache.delete(this.cache.keys().next().value);
    this.cache.delete(key);
    this.cache.set(key, { value, expiresAt: Date.now() + this.cacheTtlMs });
  }

  async epoch(scope, id, options = {}) {
    if (!this.enabled || id == null) return 0;
    this._stats.reads++;
    const key = this._cacheKey(scope, id);
    const cached = this.cache.get(key);
    const now = Date.now();
    if (!options.fresh && cached && cached.expiresAt > now) {
      this._stats.cacheHits++;
      return cached.value;
    }
    this._stats.cacheMisses++;
    try {
      const value = Number(await this.store.get(scope, id)) || 0;
      this._cacheSet(key, value);
      return value;
    } catch (error) {
      this._stats.errors++;
      if (options.failClosed ?? this.failClosed) throw error;
      return cached?.value || 0;
    }
  }

  userEpoch(id, options) { return this.epoch('user', id, options); }
  tenantEpoch(id, options) { return this.epoch('tenant', id, options); }

  async _bump(scope, id) {
    if (!this.enabled || id == null) return 0;
    this._stats.bumps++;
    const value = Number(await this.store.bump(scope, id)) || 0;
    this._cacheSet(this._cacheKey(scope, id), value);
    return value;
  }
  bumpUser(id) { return this._bump('user', id); }
  bumpTenant(id) { return this._bump('tenant', id); }
  revokeUser(id) { return this.bumpUser(id); }
  revokeTenant(id) { return this.bumpTenant(id); }

  async snapshotFor(meta = {}, options = {}) {
    if (!this.enabled) return { user: 0, tenant: 0 };
    return {
      user: meta.userId == null ? 0 : await this.userEpoch(meta.userId, options),
      tenant: meta.tenantId == null ? 0 : await this.tenantEpoch(meta.tenantId, options),
    };
  }

  async stamp(meta = {}) {
    const epochs = await this.snapshotFor(meta);
    return {
      ...meta,
      userEpoch: epochs.user,
      tenantEpoch: epochs.tenant,
      revocation: epochs,
    };
  }

  async isRevoked(meta = {}, recorded = {}, options = {}) {
    if (!this.enabled) return { revoked: false, current: { user: 0, tenant: 0 }, recorded: { user: 0, tenant: 0 } };
    const current = await this.snapshotFor(meta, options);
    const normalized = {
      user: Number(recorded.user ?? recorded.userEpoch ?? meta.userEpoch ?? 0),
      tenant: Number(recorded.tenant ?? recorded.tenantEpoch ?? meta.tenantEpoch ?? 0),
    };
    return {
      revoked: current.user > normalized.user || current.tenant > normalized.tenant,
      current,
      recorded: normalized,
    };
  }

  async check(meta = {}, options = {}) {
    this._stats.checks++;
    try {
      const result = await this.isRevoked(meta, meta.revocation || meta, { failClosed: options.failClosed });
      if (result.revoked) this._stats.revoked++;
      return { ok: !result.revoked, ...result };
    } catch (error) {
      this._stats.errors++;
      if (options.failClosed ?? this.failClosed) return { ok: false, revoked: true, error };
      return { ok: true, revoked: false, degraded: true, error };
    }
  }

  stats() { return { ...this._stats, enabled: this.enabled, cacheEntries: this.cache.size, cacheTtlMs: this.cacheTtlMs }; }
  async health() {
    if (!this.enabled) return { ok: true, enabled: false, driver: this.store?.name || 'disabled', stats: this.stats() };
    try { return { ...(await this.store.health?.() || { ok: true }), enabled: true, stats: this.stats() }; }
    catch (error) { return { ok: !this.failClosed, enabled: true, degraded: true, error: error?.message || String(error), stats: this.stats() }; }
  }
  async close() { this.cache.clear(); if (this.ownsStore) await this.store.close?.(); }
}

export default SessionRevocationService;
