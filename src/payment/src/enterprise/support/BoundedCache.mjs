'use strict';

import { byteLength } from './stable.mjs';

export class BoundedCache {
  constructor(options = {}) {
    this.maxItems = Math.max(1, Number(options.maxItems ?? 50_000));
    this.maxBytes = Math.max(1, Number(options.maxBytes ?? 64 * 1024 * 1024));
    this.defaultTtlMs = Math.max(0, Number(options.ttlMs ?? 60_000));
    this.items = new Map();
    this.bytes = 0;
  }

  get(key) {
    const normalized = String(key);
    const record = this.items.get(normalized);
    if (!record) return null;
    if (record.expiresAt && record.expiresAt <= Date.now()) { this.delete(normalized); return null; }
    this.items.delete(normalized);
    this.items.set(normalized, record);
    return record.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    const normalized = String(key);
    const size = Math.max(1, byteLength(value));
    if (size > this.maxBytes) return value;
    this.delete(normalized);
    while (this.items.size >= this.maxItems || this.bytes + size > this.maxBytes) this.#evictOldest();
    const record = { value, size, expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0 };
    this.items.set(normalized, record);
    this.bytes += size;
    return value;
  }

  delete(key) {
    const record = this.items.get(String(key));
    if (!record) return false;
    this.bytes -= record.size;
    return this.items.delete(String(key));
  }
  clear() { this.items.clear(); this.bytes = 0; }
  snapshot() { return { driver: 'memory', size: this.items.size, bytes: this.bytes, maxItems: this.maxItems, maxBytes: this.maxBytes }; }
  #evictOldest() { const key = this.items.keys().next().value; if (key !== undefined) this.delete(key); }
}

export class MemoryPaymentCache extends BoundedCache {}
export default BoundedCache;
