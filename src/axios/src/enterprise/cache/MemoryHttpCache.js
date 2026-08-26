'use strict';

import { HeaderBag } from '../support/headers.js';

export class MemoryHttpCache {
  constructor(options = {}) {
    this.options = {
      enabled: options.enabled === true,
      defaultTtlMs: Math.max(0, Number(options.defaultTtlMs) || 0),
      staleIfErrorMs: Math.max(0, Number(options.staleIfErrorMs) || 0),
      staleWhileRevalidateMs: Math.max(0, Number(options.staleWhileRevalidateMs) || 0),
      maxEntries: Math.max(1, Number(options.maxEntries) || 1_000),
      maxBytes: Math.max(1, Number(options.maxBytes) || 64 * 1024 * 1024),
      maxEntryBytes: Math.max(1, Number(options.maxEntryBytes) || 4 * 1024 * 1024),
      cacheAuthenticated: options.cacheAuthenticated === true,
      cacheSetCookie: options.cacheSetCookie === true,
      methods: new Set((options.methods || ['GET', 'HEAD']).map((value) => String(value).toUpperCase())),
    };
    this.buckets = new Map();
    this.inflight = new Map();
    this.entries = 0;
    this.bytes = 0;
    this.stats = { hits: 0, misses: 0, stale: 0, stores: 0, skipped: 0, evictions: 0, revalidations: 0, coalesced: 0 };
  }

  eligible(request) {
    if (!this.options.enabled || request.cache === false || !this.options.methods.has(request.method)) return false;
    if (!this.options.cacheAuthenticated && (request.headers.has('authorization') || request.headers.has('cookie'))) return false;
    return true;
  }

  key(request) { return `${request.method} ${request.url.href}`; }

  get(request, now = Date.now()) {
    if (!this.eligible(request)) return { state: 'bypass', entry: null };
    const bucket = this.buckets.get(this.key(request));
    if (!bucket) { this.stats.misses++; return { state: 'miss', entry: null }; }
    for (const entry of bucket.values()) {
      if (!varyMatches(entry, request)) continue;
      entry.lastAccess = now;
      if (entry.expiresAt > now) { this.stats.hits++; return { state: 'fresh', entry }; }
      if (entry.staleWhileRevalidateUntil > now) { this.stats.stale++; return { state: 'stale-while-revalidate', entry }; }
      if (entry.staleIfErrorUntil > now) { this.stats.stale++; return { state: 'stale-if-error', entry }; }
      if (entry.etag || entry.lastModified) { this.stats.stale++; return { state: 'stale', entry }; }
      this._remove(entry);
    }
    this.stats.misses++;
    return { state: 'miss', entry: null };
  }

  set(request, response, options = {}) {
    if (!this.eligible(request)) { this.stats.skipped++; return false; }
    const headers = response.headers instanceof HeaderBag ? response.headers : new HeaderBag(response.headers);
    if (!this.options.cacheSetCookie && headers.has('set-cookie')) { this.stats.skipped++; return false; }
    const cacheControl = parseCacheControl(headers.get('cache-control'));
    if (cacheControl['no-store'] || cacheControl.private && !options.allowPrivate) { this.stats.skipped++; return false; }
    if (![200, 203, 204, 206, 300, 301, 404, 405, 410, 414, 501].includes(Number(response.status)) && options.force !== true) { this.stats.skipped++; return false; }

    const body = response.rawBody == null ? Buffer.alloc(0) : Buffer.from(response.rawBody);
    if (body.length > this.options.maxEntryBytes) { this.stats.skipped++; return false; }
    const now = Date.now();
    const ttl = determineTtl(headers, cacheControl, options.ttlMs ?? this.options.defaultTtlMs, now);
    if (ttl <= 0 && !headers.get('etag') && !headers.get('last-modified') && options.force !== true) { this.stats.skipped++; return false; }
    const vary = parseVary(headers.get('vary'));
    if (vary.includes('*')) { this.stats.skipped++; return false; }
    const baseKey = this.key(request);
    const varyKey = makeVaryKey(vary, request.headers);
    let bucket = this.buckets.get(baseKey);
    if (!bucket) { bucket = new Map(); this.buckets.set(baseKey, bucket); }
    const existing = bucket.get(varyKey);
    if (existing) this._remove(existing, false);
    const staleIfErrorMs = secondsDirective(cacheControl['stale-if-error']) ?? options.staleIfErrorMs ?? this.options.staleIfErrorMs;
    const staleWhileRevalidateMs = secondsDirective(cacheControl['stale-while-revalidate']) ?? options.staleWhileRevalidateMs ?? this.options.staleWhileRevalidateMs;
    const entry = {
      baseKey,
      varyKey,
      vary,
      varyValues: Object.fromEntries(vary.map((name) => [name, request.headers.get(name, '')])),
      status: response.status,
      statusText: response.statusText,
      headers: headers.toObject({ preserveArrays: true }),
      body,
      url: response.url,
      storedAt: now,
      expiresAt: now + ttl,
      staleIfErrorUntil: now + ttl + staleIfErrorMs,
      staleWhileRevalidateUntil: now + ttl + staleWhileRevalidateMs,
      lastAccess: now,
      bytes: body.length + headers.byteLength() + 256,
      etag: headers.get('etag', null),
      lastModified: headers.get('last-modified', null),
    };
    bucket.set(varyKey, entry);
    this.entries++;
    this.bytes += entry.bytes;
    this.stats.stores++;
    this._evict();
    return true;
  }

  validators(entry) {
    const headers = {};
    if (entry?.etag) headers['If-None-Match'] = entry.etag;
    if (entry?.lastModified) headers['If-Modified-Since'] = entry.lastModified;
    return headers;
  }

  revalidated(entry, response) {
    if (!entry || Number(response.status) !== 304) return entry;
    const incoming = response.headers instanceof HeaderBag ? response.headers : new HeaderBag(response.headers);
    const headers = new HeaderBag(entry.headers).merge(incoming);
    const cacheControl = parseCacheControl(headers.get('cache-control'));
    const now = Date.now();
    const ttl = determineTtl(headers, cacheControl, this.options.defaultTtlMs, now);
    entry.headers = headers.toObject({ preserveArrays: true });
    entry.storedAt = now;
    entry.expiresAt = now + ttl;
    entry.staleIfErrorUntil = entry.expiresAt + (secondsDirective(cacheControl['stale-if-error']) ?? this.options.staleIfErrorMs);
    entry.staleWhileRevalidateUntil = entry.expiresAt + (secondsDirective(cacheControl['stale-while-revalidate']) ?? this.options.staleWhileRevalidateMs);
    entry.lastAccess = now;
    this.stats.revalidations++;
    return entry;
  }

  coalesce(key, factory) {
    if (this.inflight.has(key)) { this.stats.coalesced++; return this.inflight.get(key); }
    const promise = Promise.resolve().then(factory).finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  delete(requestOrKey) {
    const key = typeof requestOrKey === 'string' ? requestOrKey : this.key(requestOrKey);
    const bucket = this.buckets.get(key);
    if (!bucket) return 0;
    let count = 0;
    for (const entry of bucket.values()) { this.bytes -= entry.bytes; this.entries--; count++; }
    this.buckets.delete(key);
    return count;
  }
  clear() { this.buckets.clear(); this.inflight.clear(); const count = this.entries; this.entries = 0; this.bytes = 0; return count; }
  close() { this.clear(); }
  snapshot() { return { enabled: this.options.enabled, entries: this.entries, bytes: this.bytes, inflight: this.inflight.size, maxEntries: this.options.maxEntries, maxBytes: this.options.maxBytes, stats: { ...this.stats } }; }

  _remove(entry, deleteBucket = true) {
    const bucket = this.buckets.get(entry.baseKey);
    if (!bucket?.delete(entry.varyKey)) return false;
    this.entries--;
    this.bytes -= entry.bytes;
    if (deleteBucket && bucket.size === 0) this.buckets.delete(entry.baseKey);
    return true;
  }
  _evict() {
    while (this.entries > this.options.maxEntries || this.bytes > this.options.maxBytes) {
      let oldest = null;
      for (const bucket of this.buckets.values()) for (const entry of bucket.values()) if (!oldest || entry.lastAccess < oldest.lastAccess) oldest = entry;
      if (!oldest) break;
      this._remove(oldest);
      this.stats.evictions++;
    }
  }
}

function varyMatches(entry, request) { return entry.vary.every((name) => request.headers.get(name, '') === entry.varyValues[name]); }
function makeVaryKey(vary, headers) { return vary.map((name) => `${name}:${headers.get(name, '')}`).join('\n') || '-'; }
function parseVary(value) { return String(value || '').split(',').map((part) => part.trim().toLowerCase()).filter(Boolean); }
function parseCacheControl(value) {
  const output = Object.create(null);
  for (const part of String(value || '').split(',')) {
    const [key, raw] = part.trim().split('=', 2);
    if (!key) continue;
    output[key.toLowerCase()] = raw == null ? true : raw.replace(/^"|"$/g, '');
  }
  return output;
}
function secondsDirective(value) { const number = Number(value); return Number.isFinite(number) ? Math.max(0, number * 1_000) : null; }
function determineTtl(headers, cacheControl, fallback, now) {
  const maxAge = secondsDirective(cacheControl['s-maxage'] ?? cacheControl['max-age']);
  if (maxAge != null) return maxAge;
  const expires = Date.parse(headers.get('expires', ''));
  if (Number.isFinite(expires)) return Math.max(0, expires - now);
  return Math.max(0, Number(fallback) || 0);
}
