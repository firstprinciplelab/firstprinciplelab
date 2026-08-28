'use strict';
// src/redis/features/tracking/ClientTrackingCache.js
import { Buffer } from 'node:buffer';

function toKey(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : String(value); }

function estimateBytes(key, value) {
  let bytes = Buffer.byteLength(String(key));
  if (value == null) return bytes;
  if (Buffer.isBuffer(value)) return bytes + value.length;
  if (value instanceof Uint8Array) return bytes + value.byteLength;
  if (typeof value === 'string') return bytes + Buffer.byteLength(value);
  try { return bytes + Buffer.byteLength(JSON.stringify(value)); }
  catch { return bytes + 64; }
}

export class ClientTrackingCache {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('ClientTrackingCache requires a Redis client.');
    this.client = client;
    this.maxEntries = Math.max(1, Number(options.maxEntries ?? options.maxItems) || 10_000);
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 64 * 1024 * 1024);
    this.ttlMs = Math.max(0, Number(options.ttlMs) || 0);
    this.mode = String(options.mode || client.options?.tracking?.mode || 'optin').toLowerCase();
    this.store = new Map();
    this.bytes = 0;
    this.inFlight = new Map();
    this.metrics = {
      hits: 0, misses: 0, sets: 0, invalidations: 0, evictions: 0,
      coalesced: 0, loaderErrors: 0, bytes: 0,
    };
    this._onInvalidation = ({ keys } = {}) => this.invalidate(keys || []);
    client.on?.('tracking:invalidate', this._onInvalidation);
  }

  has(key) {
    const normalized = toKey(key);
    const entry = this.store.get(normalized);
    if (!entry) return false;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this._delete(normalized, entry);
      return false;
    }
    return true;
  }

  get(key) {
    const normalized = toKey(key);
    const entry = this.store.get(normalized);
    if (!entry || (entry.expiresAt && entry.expiresAt <= Date.now())) {
      if (entry) this._delete(normalized, entry);
      this.metrics.misses++;
      return undefined;
    }
    this.store.delete(normalized);
    this.store.set(normalized, entry);
    this.metrics.hits++;
    return entry.value;
  }

  set(key, value, options = {}) {
    const normalized = toKey(key);
    const previous = this.store.get(normalized);
    if (previous) this._delete(normalized, previous);

    const bytes = estimateBytes(normalized, value);
    if (bytes > this.maxBytes) return value;
    while (this.store.size >= this.maxEntries || this.bytes + bytes > this.maxBytes) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.store.get(oldestKey);
      this._delete(oldestKey, oldest);
      this.metrics.evictions++;
    }

    const ttlMs = Number(options.ttlMs ?? this.ttlMs) || 0;
    this.store.set(normalized, {
      value,
      bytes,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
    });
    this.bytes += bytes;
    this.metrics.bytes = this.bytes;
    this.metrics.sets++;
    return value;
  }

  async remember(key, loader, options = {}) {
    const normalized = toKey(key);
    const cached = this.get(normalized);
    if (cached !== undefined) return cached;
    if (this.inFlight.has(normalized)) {
      this.metrics.coalesced++;
      return this.inFlight.get(normalized);
    }

    const promise = Promise.resolve()
      .then(() => loader(key))
      .then((value) => this.set(normalized, value, options))
      .catch((error) => { this.metrics.loaderErrors++; throw error; })
      .finally(() => this.inFlight.delete(normalized));
    this.inFlight.set(normalized, promise);
    return promise;
  }

  /**
   * Read a Redis key through server-assisted client tracking. OPTIN mode sends
   * CLIENT CACHING YES and GET as one protected pipeline on the same socket.
   */
  async getRedis(key, options = {}) {
    const normalized = toKey(key);
    const cached = this.get(normalized);
    if (cached !== undefined) return cached;
    return this.remember(normalized, async () => {
      if (this.mode === 'optin') {
        const results = await this.client.pipeline([
          ['CLIENT', 'CACHING', 'YES'],
          ['GET', key],
        ], { timeoutMs: options.timeoutMs, signal: options.signal });
        return results[1];
      }
      return this.client.sendCommand(['GET', key], options);
    }, options);
  }

  invalidate(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    if (list.length === 0 || list.some((key) => key == null)) {
      const count = this.store.size;
      this.store.clear();
      this.bytes = 0;
      this.metrics.bytes = 0;
      this.metrics.invalidations += count;
      return count;
    }
    let count = 0;
    for (const key of list) {
      const normalized = toKey(key);
      const entry = this.store.get(normalized);
      if (!entry) continue;
      this._delete(normalized, entry);
      count++;
    }
    this.metrics.invalidations += count;
    return count;
  }

  clear() {
    const count = this.store.size;
    this.store.clear();
    this.bytes = 0;
    this.metrics.bytes = 0;
    return count;
  }

  snapshot() {
    return {
      size: this.store.size,
      bytes: this.bytes,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
      ttlMs: this.ttlMs,
      mode: this.mode,
      inFlight: this.inFlight.size,
      metrics: { ...this.metrics },
    };
  }

  close() {
    this.client.off?.('tracking:invalidate', this._onInvalidation);
    this.clear();
    this.inFlight.clear();
  }

  _delete(key, entry) {
    if (!entry || !this.store.delete(key)) return false;
    this.bytes = Math.max(0, this.bytes - Number(entry.bytes || 0));
    this.metrics.bytes = this.bytes;
    return true;
  }
}

export default ClientTrackingCache;
