'use strict';

import v8 from 'node:v8';
import { LRUPolicy } from './lru.js';
import { LFUPolicy } from './lfu.js';

const INF = Infinity;
const EMPTY_EVICTIONS = Object.freeze([]);
const ADMITTED_WITHOUT_EVICTION = Object.freeze({
  evictedKeys: EMPTY_EVICTIONS,
  admitted: true,
  rejected: false,
  reason: null,
  size: 0,
});
function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
function keyBytes(key) {
  if (typeof key === 'string') return Buffer.byteLength(key);
  if (Buffer.isBuffer(key) || key instanceof Uint8Array) return key.byteLength;
  if (typeof key === 'number' || typeof key === 'bigint') return 8;
  return 16;
}

function estimateValueBytes(value, options = {}) {
  if (value == null) return 4;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (typeof value === 'number') return 8;
  if (typeof value === 'boolean') return 4;
  if (typeof value === 'bigint') return 16;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof Date) return 16;

  const maxNodes = Math.max(16, Number(options.maxEstimateNodes) || 256);
  const maxDepth = Math.max(1, Number(options.maxEstimateDepth) || 8);
  const seen = new WeakSet();
  const stack = [{ value, depth: 0 }];
  let bytes = 0;
  let nodes = 0;
  while (stack.length && nodes < maxNodes) {
    const item = stack.pop();
    const current = item.value;
    nodes++;
    if (current == null) { bytes += 4; continue; }
    if (typeof current === 'string') { bytes += Buffer.byteLength(current); continue; }
    if (typeof current === 'number' || typeof current === 'bigint') { bytes += 8; continue; }
    if (typeof current === 'boolean') { bytes += 4; continue; }
    if (Buffer.isBuffer(current) || current instanceof Uint8Array) { bytes += current.byteLength; continue; }
    if (typeof current !== 'object') { bytes += 16; continue; }
    if (seen.has(current)) { bytes += 8; continue; }
    seen.add(current);
    bytes += 32;
    if (item.depth >= maxDepth) continue;
    if (Array.isArray(current)) {
      bytes += current.length * 8;
      for (let i = 0; i < current.length && nodes + stack.length < maxNodes; i++) stack.push({ value: current[i], depth: item.depth + 1 });
    } else if (current instanceof Map) {
      bytes += current.size * 16;
      for (const [key, child] of current) {
        if (nodes + stack.length >= maxNodes) break;
        stack.push({ value: key, depth: item.depth + 1 }, { value: child, depth: item.depth + 1 });
      }
    } else if (current instanceof Set) {
      bytes += current.size * 8;
      for (const child of current) {
        if (nodes + stack.length >= maxNodes) break;
        stack.push({ value: child, depth: item.depth + 1 });
      }
    } else {
      const keys = Object.keys(current);
      for (const key of keys) {
        bytes += Buffer.byteLength(key) + 8;
        if (nodes + stack.length < maxNodes) stack.push({ value: current[key], depth: item.depth + 1 });
      }
    }
  }
  return bytes + (stack.length ? 128 : 0);
}

/** Coordinates the Map and an O(1) LRU/LFU policy with hard count/byte bounds. */
export class MemoryStore {
  constructor(options = {}) {
    this.map = new Map();
    this.policyName = options.policy === 'lfu' ? 'lfu' : 'lru';
    this.policy = this.policyName === 'lfu'
      ? new LFUPolicy(options.lfu || {})
      : new LRUPolicy(options.maxItems || 1000, options.lru || {});
    this.maxItems = finite(options.maxItems) ? Math.max(1, Math.trunc(options.maxItems)) : INF;
    this.maxSize = finite(options.maxSize) && options.maxSize > 0 ? Math.trunc(options.maxSize) : INF;
    const mode = options.sizeCalculation;
    this.sizeMode = mode === true || mode === 'precise' ? 'precise'
      : mode === 'estimate' ? 'estimate'
      : mode === false || mode === 'none' ? (this.maxSize < INF ? 'estimate' : 'none')
      : (this.maxSize < INF ? 'estimate' : 'none');
    this.sizeOf = typeof options.sizeOf === 'function' ? options.sizeOf : null;
    this.estimateOptions = options.estimate || {};
    this.currentSize = 0;
    this.trackAdmissionStats = options.profile !== 'compat' || options.trackAdmissionStats === true;
    this.admissions = 0;
    this.rejections = 0;
    this.forcedEvictions = 0;
  }

  get(key) { const rec = this.map.get(key); if (rec !== undefined) this.policy.touch(key); return rec; }
  peek(key) { return this.map.get(key); }
  keys() { return this.map.keys(); }
  values() { return this.map.values(); }
  entries() { return this.map.entries(); }

  set(key, record) {
    const existing = this.map.get(key);

    // Compatibility hot path: no byte accounting and no eviction required.
    // Avoid allocating an eviction array/result object for every overwrite.
    if (this.sizeMode === 'none') {
      if (existing !== undefined) this.policy.touch(key);
      else this.policy.add(key);
      this.map.set(key, record);
      if (this.map.size <= this.maxItems) {
        if (this.trackAdmissionStats) this.admissions++;
        return ADMITTED_WITHOUT_EVICTION;
      }

      const evictedKeys = [];
      while (this.map.size > this.maxItems) {
        let evictedKey = this.policy.evict();
        if (evictedKey == null) {
          evictedKey = this.map.keys().next().value;
          if (evictedKey === undefined) break;
          this.policy.remove(evictedKey);
          this.forcedEvictions++;
        }
        this.map.delete(evictedKey);
        evictedKeys.push(evictedKey);
      }
      const admitted = this.map.has(key);
      if (this.trackAdmissionStats) {
        if (admitted) this.admissions++;
        else this.rejections++;
      }
      return { evictedKeys, admitted, rejected: !admitted, reason: admitted ? null : 'evicted', size: 0 };
    }

    const evictedKeys = [];
    const size = this._computeSize(key, record);

    // An item larger than the complete L1 budget is intentionally not admitted;
    // callers may still persist it in L2.
    if (this.maxSize < INF && size > this.maxSize) {
      if (existing !== undefined) this.delete(key);
      if (this.trackAdmissionStats) this.rejections++;
      return { evictedKeys, admitted: false, rejected: true, reason: 'oversized', size };
    }

    if (existing !== undefined) {
      this.currentSize -= existing._size || 0;
      this.policy.touch(key);
    } else this.policy.add(key);

    if (this.sizeMode !== 'none') { record._size = size; this.currentSize += size; }
    this.map.set(key, record);

    while (this._isOverLimit()) {
      let evictedKey = this.policy.evict();
      if (evictedKey == null) {
        // Invariant-safe fallback: never leave a store above its configured bound.
        evictedKey = this.map.keys().next().value;
        if (evictedKey === undefined) break;
        this.policy.remove(evictedKey);
        this.forcedEvictions++;
      }
      this._removeData(evictedKey);
      evictedKeys.push(evictedKey);
    }

    const admitted = this.map.has(key);
    if (this.trackAdmissionStats) {
      if (admitted) this.admissions++;
      else this.rejections++;
    }
    return { evictedKeys, admitted, rejected: !admitted, reason: admitted ? null : 'evicted', size };
  }

  evictOne() {
    let key = this.policy.evict();
    if (key == null) {
      key = this.map.keys().next().value;
      if (key === undefined) return null;
      this.policy.remove(key);
      this.forcedEvictions++;
    }
    const record = this.map.get(key);
    this._removeData(key, record);
    return { key, record };
  }

  delete(key) {
    const rec = this.map.get(key);
    if (rec === undefined) return false;
    this.policy.remove(key);
    this._removeData(key, rec);
    return true;
  }

  has(key) { return this.map.has(key); }
  clear() { this.map.clear(); this.policy.clear(); this.currentSize = 0; }
  trimPool(target) { return this.policy.trimPool?.(target) ?? 0; }
  age() { return this.policy.age?.() ?? 0; }

  stats() {
    return {
      keys: this.map.size,
      size: Math.max(0, this.currentSize),
      policy: this.policyName,
      admissions: this.admissions,
      admissionRejections: this.rejections,
      forcedEvictions: this.forcedEvictions,
      policyStats: this.policy.stats?.() || undefined,
    };
  }

  assertInvariants() {
    if (this.map.size > this.maxItems || this.currentSize > this.maxSize || this.currentSize < 0) return false;
    if (typeof this.policy.assertInvariants === 'function' && !this.policy.assertInvariants()) return false;
    return true;
  }

  _isOverLimit() { return this.map.size > this.maxItems || this.currentSize > this.maxSize; }
  _removeData(key, rec = null) {
    const record = rec ?? this.map.get(key);
    if (record && this.sizeMode !== 'none') this.currentSize = Math.max(0, this.currentSize - (record._size || 0));
    this.map.delete(key);
  }

  _computeSize(key, record) {
    if (this.sizeOf) {
      try { const value = this.sizeOf(key, record); if (finite(value) && value >= 0) return Math.trunc(value); } catch {}
    }
    if (record && finite(record._encodedSize) && record._encodedSize >= 0) return keyBytes(key) + Math.trunc(record._encodedSize) + 32;
    if (this.sizeMode === 'precise') {
      try { return v8.serialize(record).length + keyBytes(key); } catch {}
    }
    return 32 + keyBytes(key) + estimateValueBytes(record?.value, this.estimateOptions);
  }
}

export { estimateValueBytes };
