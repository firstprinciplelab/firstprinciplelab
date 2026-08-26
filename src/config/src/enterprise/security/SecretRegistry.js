'use strict';

import { readFile } from 'node:fs/promises';
import { ConfigSecurityError } from '../errors/ConfigError.js';
import { RedactionPolicy } from './RedactionPolicy.js';

export class EnvSecretProvider {
  constructor(options = {}) { this.name = options.name || 'env'; this.env = options.env || process.env; }
  async resolve(ref) {
    const value = this.env[ref.key];
    if (value === undefined) throw new ConfigSecurityError(`Secret environment key not found: ${ref.key}`, { code: 'CONFIG_SECRET_ENV_MISSING', source: this.name });
    return { value, version: ref.version || null, provider: this.name };
  }
}

export class FileSecretProvider {
  constructor(options = {}) {
    this.name = options.name || 'file';
    this.root = options.root;
    this.encoding = options.encoding || 'utf8';
    this.maxBytes = Math.max(1, Number(options.maxBytes || 1024 * 1024));
  }
  async resolve(ref) {
    const file = new URL(ref.key, this.root ? new URL(`file://${String(this.root).replace(/\\/g, '/')}/`) : undefined);
    const data = await readFile(file);
    if (data.length > this.maxBytes) throw new ConfigSecurityError(`Secret file exceeds ${this.maxBytes} bytes`, { code: 'CONFIG_SECRET_FILE_TOO_LARGE', source: this.name });
    return { value: data.toString(ref.encoding || this.encoding).replace(/\r?\n$/, ''), version: ref.version || null, provider: this.name };
  }
}

export class HttpSecretProvider {
  constructor(options = {}) {
    this.name = options.name || 'http';
    this.baseUrl = options.baseUrl || '';
    this.headers = { ...(options.headers || {}) };
    this.timeoutMs = Math.max(1, Number(options.timeoutMs || 5000));
    this.policy = options.policy || null;
  }
  async resolve(ref, context = {}) {
    if (typeof fetch !== 'function') throw new ConfigSecurityError('Global fetch is unavailable', { code: 'CONFIG_SECRET_HTTP_UNAVAILABLE' });
    const url = new URL(ref.key, this.baseUrl || undefined);
    if (this.policy) await this.policy.assert(url, { purpose: 'secret', ...context });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('secret request timeout')), context.timeoutMs || this.timeoutMs);
    timeout.unref?.();
    try {
      const response = await fetch(url, { headers: { ...this.headers, ...(ref.headers || {}) }, signal: context.signal || controller.signal, redirect: 'error' });
      if (!response.ok) throw new ConfigSecurityError(`Secret provider responded with HTTP ${response.status}`, { code: 'CONFIG_SECRET_HTTP_STATUS', details: { status: response.status } });
      const value = await response.text();
      return { value, version: response.headers.get('etag') || ref.version || null, provider: this.name };
    } finally { clearTimeout(timeout); }
  }
}

export class SecretRegistry {
  constructor(options = {}) {
    this.providers = new Map();
    this.cache = new Map();
    this.inFlight = new Map();
    this.defaultTtlMs = Math.max(0, Number(options.ttlMs || 60_000));
    this.defaultStaleMs = Math.max(0, Number(options.staleWhileRevalidateMs || 300_000));
    this.redaction = options.redaction instanceof RedactionPolicy ? options.redaction : new RedactionPolicy(options.redaction || {});
    this.register('env', options.envProvider || new EnvSecretProvider(options.env || {}));
    if (options.fileProvider || options.fileRoot) this.register('file', options.fileProvider || new FileSecretProvider({ root: options.fileRoot }));
  }

  register(name, provider, options = {}) {
    if (!provider || typeof provider.resolve !== 'function') throw new TypeError('secret provider must expose resolve(ref, context)');
    const key = String(name || provider.name || '').trim();
    if (!key) throw new TypeError('secret provider name required');
    if (this.providers.has(key) && options.replace !== true) throw new ConfigSecurityError(`Secret provider already registered: ${key}`, { code: 'CONFIG_SECRET_PROVIDER_DUPLICATE' });
    this.providers.set(key, provider);
    return this;
  }

  unregister(name) { return this.providers.delete(String(name)); }

  ref(provider, key, options = {}) {
    return Object.freeze({ __rawnodeSecretRef: true, provider: String(provider || 'env'), key: String(key || ''), ...options });
  }

  isRef(value) { return !!value && value.__rawnodeSecretRef === true; }

  cacheKey(ref) { return `${ref.provider}:${ref.key}:${ref.version || ''}`; }

  async resolve(ref, context = {}) {
    if (!this.isRef(ref)) return ref;
    const key = this.cacheKey(ref);
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) return cached.value;
    if (cached && cached.staleUntil > now) {
      void this._refresh(ref, context, key).catch(() => {});
      return cached.value;
    }
    return this._refresh(ref, context, key);
  }

  async _refresh(ref, context, key) {
    if (this.inFlight.has(key)) return this.inFlight.get(key);
    const promise = (async () => {
      const provider = this.providers.get(ref.provider);
      if (!provider) throw new ConfigSecurityError(`No secret provider registered: ${ref.provider}`, { code: 'CONFIG_SECRET_PROVIDER_MISSING' });
      const result = await provider.resolve(ref, context);
      const value = result && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : result;
      const now = Date.now();
      const ttlMs = Math.max(0, Number(ref.ttlMs ?? context.ttlMs ?? this.defaultTtlMs));
      const staleMs = Math.max(0, Number(ref.staleWhileRevalidateMs ?? context.staleWhileRevalidateMs ?? this.defaultStaleMs));
      this.cache.set(key, { value, provider: ref.provider, version: result?.version || ref.version || null, resolvedAt: now, expiresAt: now + ttlMs, staleUntil: now + ttlMs + staleMs });
      return value;
    })().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  invalidate(ref = null) {
    if (!ref) { this.cache.clear(); return true; }
    return this.cache.delete(this.cacheKey(ref));
  }

  snapshot() {
    return Object.freeze({
      providers: Object.freeze(Array.from(this.providers.keys())),
      cacheEntries: this.cache.size,
      inFlight: this.inFlight.size,
    });
  }

  async close() {
    for (const provider of this.providers.values()) await provider.close?.();
    this.cache.clear();
    this.inFlight.clear();
  }
}

export default SecretRegistry;
