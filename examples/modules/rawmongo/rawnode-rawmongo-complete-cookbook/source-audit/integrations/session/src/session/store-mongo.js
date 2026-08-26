'use strict';

// src/session/store-mongo.js
// RawMongo-backed session store with single-command CAS and availability-safe rotation.

import { normalizeRecord, conflictResult, throwConflict } from './store-contract.js';
import { defineStoreCapabilities } from './store-capabilities.js';
import { resolveMongoSource } from './mongo-source.js';

export class MongoStore {
  constructor(mongoOrOptions = {}, maybeOptions = undefined) {
    const directOptions = maybeOptions || {};
    const direct = resolveMongoSource(mongoOrOptions, directOptions);
    if (direct) {
      this.mongo = direct;
      this.options = directOptions;
    } else {
      this.options = mongoOrOptions || {};
      this.mongo = resolveMongoSource(
        this.options.mongo || this.options.client || globalThis.Mongo || null,
        this.options,
      );
    }
    this.ownsClient = this.options.owned === true;
    if (!this.mongo) {
      throw new TypeError('MongoStore requires an injected RawMongo source exposing table() or collection().');
    }
    this.collection = this.options.collection || 'sessions';
    this.name = this.options.name || 'mongo';
    this._stats = { gets: 0, hits: 0, misses: 0, sets: 0, destroys: 0, touches: 0, conflicts: 0, rotations: 0, createdAt: Date.now() };
    defineStoreCapabilities(this, {
      ttl: true,
      touch: true,
      atomicCompareAndSwap: true,
      atomicRotate: false,
      distributedLock: false,
      durable: true,
      shared: true,
      ownsClient: this.ownsClient,
      consistencyScope: 'distributed',
    });
  }

  table() { return this.mongo.table(this.collection); }

  _record(doc) {
    if (!doc) return null;
    const expiresAt = doc.expires_at ?? doc.expiresAt;
    if (expiresAt && Date.now() > new Date(expiresAt).getTime()) return null;
    return normalizeRecord({
      formatVersion: doc.format_version ?? doc.formatVersion,
      data: doc.data || Object.create(null),
      internal: doc.internal || Object.create(null),
      version: doc.version || 0,
      created_at: doc.created_at,
      updated_at: doc.updated_at,
      expires_at: expiresAt,
      absolute_expires_at: doc.absolute_expires_at ?? doc.absoluteExpiresAt,
      meta: doc.meta || Object.create(null),
    });
  }

  async get(id) { const record = await this.getWithMeta(id); return record ? record.data : null; }
  async getWithMeta(id) {
    this._stats.gets++;
    const doc = await this.table().find(id);
    const record = this._record(doc);
    if (!record) {
      if (doc) await this.destroy(id).catch(() => {});
      this._stats.misses++;
      return null;
    }
    this._stats.hits++;
    return record;
  }

  _update(data, ttlMs, options = {}, now = new Date()) {
    const expiresAt = ttlMs ? new Date(Date.now() + Number(ttlMs)) : null;
    const meta = options.meta || Object.create(null);
    return {
      $set: {
        data,
        internal: options.internal || Object.create(null),
        meta,
        format_version: Number(options.formatVersion || 3),
        user_id: meta.userId ?? meta.user_id ?? null,
        tenant_id: meta.tenantId ?? meta.tenant_id ?? null,
        expires_at: expiresAt,
        absolute_expires_at: options.absoluteExpiresAt ? new Date(Number(options.absoluteExpiresAt)) : null,
        updated_at: now,
      },
      $setOnInsert: { created_at: now },
      $inc: { version: 1 },
    };
  }

  async set(id, data, ttlMs, options = {}) {
    const doc = await this.table().findOneAndUpdate(
      { _id: id },
      this._update(data, ttlMs, options),
      { upsert: true, returnDocument: 'after', returnOriginal: false },
    );
    const version = Number(doc?.version || options.version || 1);
    this._stats.sets++;
    return { ok: true, version };
  }

  async compareAndSwap(id, data, ttlMs, expectedVersion, options = {}) {
    const expected = Number(expectedVersion || 0);
    const filter = expected === 0
      ? { _id: id, $or: [{ version: 0 }, { version: { $exists: false } }] }
      : { _id: id, version: expected };
    try {
      const doc = await this.table().findOneAndUpdate(
        filter,
        this._update(data, ttlMs, options),
        { upsert: expected === 0, returnDocument: 'after', returnOriginal: false },
      );
      if (doc) {
        this._stats.sets++;
        return { ok: true, version: Number(doc.version || expected + 1) };
      }
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }

    const current = await this.getWithMeta(id);
    const actual = current?.version || 0;
    this._stats.conflicts++;
    if (options.throwOnConflict) throwConflict(id, expected, actual, { store: this.name });
    return conflictResult(expected, actual);
  }

  async rotate(oldId, newId, data, ttlMs, options = {}) {
    const created = await this.compareAndSwap(newId, data, ttlMs, 0, options);
    if (created?.conflict) return created;
    if (oldId && oldId !== newId) await this.destroy(oldId);
    this._stats.rotations++;
    return { ...created, id: newId, oldId, rotated: true, atomic: false };
  }

  async destroy(id) {
    let result;
    const table = this.table();
    if (typeof table.deleteOne === 'function') result = await table.deleteOne({ _id: id });
    else result = await table.where('_id', id).delete();
    this._stats.destroys++;
    return Number(result?.deletedCount ?? result) > 0;
  }

  async touch(id, ttlMs) {
    if (!ttlMs) return false;
    const doc = await this.table().findOneAndUpdate(
      { _id: id },
      { $set: { expires_at: new Date(Date.now() + Number(ttlMs)), updated_at: new Date() } },
      { returnDocument: 'after', returnOriginal: false },
    );
    this._stats.touches++;
    return !!doc;
  }

  async has(id) { return !!(await this.getWithMeta(id)); }
  async ttl(id) { const record = await this.getWithMeta(id); return !record?.expiresAt ? null : Math.max(0, Number(record.expiresAt) - Date.now()); }
  stats() { return { ...this._stats, ownsClient: this.ownsClient, collection: this.collection, uptimeMs: Date.now() - this._stats.createdAt }; }
  async health() {
    try {
      const table = this.table();
      if (typeof table.limit === 'function') await table.limit(1).get?.();
      return { ok: true, driver: this.name, collection: this.collection, stats: this.stats() };
    } catch (error) {
      return { ok: false, driver: this.name, collection: this.collection, error: error?.message || String(error), stats: this.stats() };
    }
  }
  async close() { if (this.ownsClient) await this.mongo?.close?.(); }
}

function isDuplicateKey(error) { return error?.code === 11000 || /duplicate key/i.test(error?.message || ''); }
export default MongoStore;
