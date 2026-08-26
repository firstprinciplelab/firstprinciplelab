'use strict';

import { canonicalHash } from '../utils/canonical.js';
import { RawMongoBackpressureError } from '../errors.js';
import { getMongoContext, setMongoContextValue } from '../context.js';

function keyOf(value) { return String(value); }
function keyBytes(value) { return Buffer.byteLength(keyOf(value)); }

/**
 * Request-scoped DataLoader-style relation batcher. It coalesces concurrent
 * relation loads by query shape, caches missing keys, and emits evidence-backed
 * N+1 diagnostics only when the same shape must flush repeatedly.
 */
export class RelationBatchRegistry {
  constructor(options = {}) {
    this.maxGroups = Math.max(1, Number(options.maxGroups) || 256);
    this.maxKeysPerGroup = Math.max(1, Number(options.maxKeysPerGroup) || 10_000);
    this.maxPendingBytes = Math.max(1024, Number(options.maxPendingBytes) || 8 * 1024 * 1024);
    this.nPlusOneThreshold = Math.max(2, Number(options.nPlusOneThreshold) || 3);
    this.onNPlusOne = typeof options.onNPlusOne === 'function' ? options.onNPlusOne : null;
    this.groups = new Map();
    this.stats = { requests: 0, batches: 0, fetchedKeys: 0, cacheHits: 0, deduplicatedKeys: 0, rejected: 0, nPlusOne: 0 };
  }

  async load(options = {}) {
    if (typeof options.loader !== 'function' || typeof options.keyOf !== 'function') {
      throw new TypeError('RelationBatchRegistry.load() requires loader() and keyOf().');
    }
    const signature = String(options.signature || canonicalHash(options.shape || {}));
    let group = this.groups.get(signature);
    if (!group) {
      if (this.groups.size >= this.maxGroups) {
        this.stats.rejected++;
        throw new RawMongoBackpressureError('RawMongo relation batch group limit exceeded.', {
          code: 'RAWMONGO_RELATION_BATCH_GROUP_LIMIT',
          details: { maxGroups: this.maxGroups, groups: this.groups.size },
        });
      }
      group = {
        signature,
        shape: options.shape || null,
        loader: options.loader,
        keyOf: options.keyOf,
        cache: new Map(),
        pending: new Map(),
        waiters: [],
        scheduled: false,
        flushes: 0,
        pendingBytes: 0,
      };
      this.groups.set(signature, group);
    }

    const requested = Array.from(new Map((options.keys || []).map((value) => [keyOf(value), value])).values());
    this.stats.requests++;
    const missing = [];
    for (const value of requested) {
      const id = keyOf(value);
      if (group.cache.has(id)) this.stats.cacheHits++;
      else if (group.pending.has(id)) this.stats.deduplicatedKeys++;
      else missing.push(value);
    }

    if (group.pending.size + missing.length > this.maxKeysPerGroup) {
      this.stats.rejected++;
      throw new RawMongoBackpressureError('RawMongo relation batch key limit exceeded.', {
        code: 'RAWMONGO_RELATION_BATCH_KEY_LIMIT',
        details: { signature, maxKeysPerGroup: this.maxKeysPerGroup, pending: group.pending.size, requested: missing.length },
      });
    }
    const addedBytes = missing.reduce((sum, value) => sum + keyBytes(value), 0);
    if (group.pendingBytes + addedBytes > this.maxPendingBytes) {
      this.stats.rejected++;
      throw new RawMongoBackpressureError('RawMongo relation batch byte limit exceeded.', {
        code: 'RAWMONGO_RELATION_BATCH_BYTE_LIMIT',
        details: { signature, maxPendingBytes: this.maxPendingBytes, pendingBytes: group.pendingBytes, requestedBytes: addedBytes },
      });
    }
    for (const value of missing) group.pending.set(keyOf(value), value);
    group.pendingBytes += addedBytes;

    const promise = new Promise((resolve, reject) => group.waiters.push({ requested: requested.map(keyOf), resolve, reject }));
    if (!group.scheduled) {
      group.scheduled = true;
      setImmediate(() => { void this._flush(group).catch(() => {}); });
    }
    return promise;
  }

  async _flush(group) {
    group.scheduled = false;
    const pending = Array.from(group.pending.values());
    const waiters = group.waiters.splice(0);
    group.pending.clear();
    group.pendingBytes = 0;
    if (!pending.length) {
      for (const waiter of waiters) waiter.resolve(this._resolve(group, waiter.requested));
      return;
    }
    group.flushes++;
    this.stats.batches++;
    this.stats.fetchedKeys += pending.length;
    try {
      const rows = await group.loader(pending);
      const touched = new Set(pending.map(keyOf));
      for (const id of touched) group.cache.set(id, []);
      for (const row of rows || []) {
        const id = keyOf(group.keyOf(row));
        const values = group.cache.get(id) || [];
        values.push(row);
        group.cache.set(id, values);
      }
      for (const waiter of waiters) waiter.resolve(this._resolve(group, waiter.requested));
      if (group.flushes >= this.nPlusOneThreshold) {
        this.stats.nPlusOne++;
        const diagnostic = Object.freeze({
          code: 'RAWMONGO_RELATION_N_PLUS_ONE',
          signature: group.signature,
          flushes: group.flushes,
          cachedKeys: group.cache.size,
          shape: group.shape,
        });
        try { this.onNPlusOne?.(diagnostic); } catch {}
      }
    } catch (error) {
      for (const waiter of waiters) waiter.reject(error);
    }
  }

  _resolve(group, ids) {
    const output = [];
    for (const id of ids) output.push(...(group.cache.get(id) || []));
    return output;
  }

  clear() { this.groups.clear(); }
  snapshot() {
    return Object.freeze({
      maxGroups: this.maxGroups,
      maxKeysPerGroup: this.maxKeysPerGroup,
      maxPendingBytes: this.maxPendingBytes,
      groups: this.groups.size,
      stats: Object.freeze({ ...this.stats }),
      entries: Object.freeze(Array.from(this.groups.values(), (group) => Object.freeze({
        signature: group.signature,
        cacheKeys: group.cache.size,
        pendingKeys: group.pending.size,
        pendingBytes: group.pendingBytes,
        waiters: group.waiters.length,
        flushes: group.flushes,
        shape: group.shape,
      }))),
    });
  }
}

export function getRelationBatchRegistry(options = {}) {
  const context = getMongoContext();
  if (!context) return null;
  if (context.relationBatchRegistry instanceof RelationBatchRegistry) return context.relationBatchRegistry;
  if (options.create === false) return null;
  const registry = new RelationBatchRegistry({
    ...(context.relationBatchOptions || {}),
    ...(options || {}),
    onNPlusOne: options.onNPlusOne || context.onRelationNPlusOne,
  });
  setMongoContextValue('relationBatchRegistry', registry);
  return registry;
}

export function relationBatchSignature(input = {}) {
  return canonicalHash(input);
}

export default RelationBatchRegistry;
