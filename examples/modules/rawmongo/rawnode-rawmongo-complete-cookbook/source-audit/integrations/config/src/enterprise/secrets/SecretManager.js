'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ConfigError } from '../errors/ConfigError.js';

function clone(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, clone(child)]));
  return value;
}

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 0; }
}

export class EnvSecretProvider {
  constructor(options = {}) { this.name = options.name || 'env'; this.prefix = options.prefix || ''; }
  async resolve(ref) {
    const key = `${this.prefix}${ref.key}`;
    const value = process.env[key];
    if (value === undefined) throw new ConfigError(`Environment secret not found: ${key}`, { code: 'CONFIG_SECRET_NOT_FOUND', stage: 'secret', path: ref.key, source: 'env' });
    return { value, version: null, source: `env:${key}` };
  }
}

export class FileSecretProvider {
  constructor(options = {}) {
    this.name = options.name || 'file';
    this.root = path.resolve(options.root || process.cwd());
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 1024 * 1024);
    this.encoding = options.encoding || 'utf8';
  }

  async resolve(ref) {
    const absolute = path.resolve(this.root, String(ref.key || ''));
    const relative = path.relative(this.root, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new ConfigError('Secret file escapes the configured root', { code: 'CONFIG_SECRET_FILE_OUTSIDE_ROOT', stage: 'secret', path: ref.key, source: this.root });
    const data = await readFile(absolute);
    if (data.byteLength > this.maxBytes) throw new ConfigError(`Secret file exceeds ${this.maxBytes} bytes`, { code: 'CONFIG_SECRET_FILE_TOO_LARGE', stage: 'secret', path: ref.key, source: absolute });
    const value = this.encoding === 'buffer' ? data : data.toString(this.encoding).replace(/\r?\n$/, '');
    return { value, version: null, source: `file:${absolute}` };
  }
}

export class SecretManager {
  constructor(options = {}) {
    this.options = {
      ttlMs: Math.max(0, Number(options.ttlMs) || 60_000),
      staleMs: Math.max(0, Number(options.staleMs) || 300_000),
      maxEntries: Math.max(1, Number(options.maxEntries) || 1024),
      maxBytes: Math.max(1024, Number(options.maxBytes) || 16 * 1024 * 1024),
      maxResolveDepth: Math.max(1, Number(options.maxResolveDepth) || 32),
      onEvent: typeof options.onEvent === 'function' ? options.onEvent : null,
    };
    this.providers = new Map();
    this.cache = new Map();
    this.inFlight = new Map();
    this.cacheBytes = 0;
    this.closed = false;
    this.metrics = { resolved: 0, cacheHits: 0, staleHits: 0, failures: 0, evictions: 0, rotations: 0 };
    this.register('env', new EnvSecretProvider(options.env));
    this.register('file', new FileSecretProvider(options.file));
  }

  register(name, provider, options = {}) {
    const key = String(name || provider?.name || '').trim();
    if (!key || !provider || typeof provider.resolve !== 'function') throw new TypeError('Secret provider must expose resolve(ref, context)');
    if (this.providers.has(key) && options.replace !== true) throw new ConfigError(`Secret provider already registered: ${key}`, { code: 'CONFIG_SECRET_PROVIDER_DUPLICATE', stage: 'secret' });
    this.providers.set(key, provider);
    return this;
  }

  unregister(name) { return this.providers.delete(String(name)); }
  ref(provider, key, meta = {}) { return Object.freeze({ __rawnodeSecretRef: true, provider: String(provider || 'env'), key: String(key || ''), ...clone(meta) }); }
  isRef(value) { return !!value && value.__rawnodeSecretRef === true; }

  _cacheKey(ref) { return `${ref.provider}:${ref.key}:${ref.version || ''}`; }

  async resolve(ref, context = {}) {
    if (!this.isRef(ref)) return ref;
    if (this.closed) throw new ConfigError('Secret manager is closed', { code: 'CONFIG_SECRET_MANAGER_CLOSED', stage: 'secret' });
    const key = this._cacheKey(ref);
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) { this.metrics.cacheHits += 1; cached.lastAccess = now; return clone(cached.value); }
    if (this.inFlight.has(key)) return clone(await this.inFlight.get(key));

    const promise = this._resolveFresh(ref, context).then((value) => {
      this._store(key, value, ref.ttlMs);
      return value;
    }).catch((error) => {
      this.metrics.failures += 1;
      if (cached && cached.staleUntil > now && context.allowStale !== false) { this.metrics.staleHits += 1; return cached.value; }
      throw error;
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return clone(await promise);
  }

  async _resolveFresh(ref, context) {
    const provider = this.providers.get(String(ref.provider || 'env'));
    if (!provider) throw new ConfigError(`No secret provider registered: ${ref.provider}`, { code: 'CONFIG_SECRET_PROVIDER_MISSING', stage: 'secret', path: ref.key });
    const result = await provider.resolve(ref, context);
    const value = result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : result;
    this.metrics.resolved += 1;
    this._event('resolved', { provider: ref.provider, key: ref.key, version: result?.version || null, source: result?.source || null });
    return value;
  }

  _store(key, value, ttlOverride) {
    const now = Date.now();
    const bytes = byteLength(value);
    const ttlMs = Math.max(0, Number(ttlOverride) || this.options.ttlMs);
    if (this.cache.has(key)) this.cacheBytes -= this.cache.get(key).bytes;
    this.cache.set(key, { value: clone(value), bytes, expiresAt: now + ttlMs, staleUntil: now + ttlMs + this.options.staleMs, lastAccess: now });
    this.cacheBytes += bytes;
    this._evict();
  }

  _evict() {
    while (this.cache.size > this.options.maxEntries || this.cacheBytes > this.options.maxBytes) {
      let oldestKey = null; let oldest = Infinity;
      for (const [key, entry] of this.cache) if (entry.lastAccess < oldest) { oldest = entry.lastAccess; oldestKey = key; }
      if (oldestKey == null) break;
      const entry = this.cache.get(oldestKey);
      if (Buffer.isBuffer(entry?.value)) entry.value.fill(0);
      this.cacheBytes -= entry?.bytes || 0;
      this.cache.delete(oldestKey);
      this.metrics.evictions += 1;
    }
  }

  async resolveTree(value, context = {}, depth = 0, seen = new WeakMap()) {
    if (depth > this.options.maxResolveDepth) throw new ConfigError('Secret resolution depth exceeded', { code: 'CONFIG_SECRET_DEPTH_EXCEEDED', stage: 'secret' });
    if (this.isRef(value)) return this.resolve(value, context);
    if (!value || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);
    const output = Array.isArray(value) ? [] : Object.create(null);
    seen.set(value, output);
    for (const [key, child] of Object.entries(value)) output[key] = await this.resolveTree(child, context, depth + 1, seen);
    return output;
  }

  invalidate(provider = null, key = null) {
    const prefix = provider == null ? '' : `${provider}:${key == null ? '' : key}`;
    let removed = 0;
    for (const cacheKey of Array.from(this.cache.keys())) {
      if (!prefix || cacheKey.startsWith(prefix)) {
        const entry = this.cache.get(cacheKey);
        if (Buffer.isBuffer(entry?.value)) entry.value.fill(0);
        this.cacheBytes -= entry?.bytes || 0;
        this.cache.delete(cacheKey);
        removed += 1;
      }
    }
    if (removed) { this.metrics.rotations += 1; this._event('rotated', { provider, key, removed }); }
    return removed;
  }

  _event(type, payload) { try { this.options.onEvent?.(type, payload); } catch {} }
  snapshot() { return { providers: Array.from(this.providers.keys()), cacheEntries: this.cache.size, cacheBytes: this.cacheBytes, inFlight: this.inFlight.size, metrics: { ...this.metrics } }; }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of this.cache.values()) if (Buffer.isBuffer(entry.value)) entry.value.fill(0);
    this.cache.clear(); this.cacheBytes = 0;
    await Promise.allSettled(Array.from(this.providers.values()).map((provider) => provider.close?.()));
    this.providers.clear(); this.inFlight.clear();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default SecretManager;
