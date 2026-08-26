'use strict';

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { assertKeyCompatible, hasPrivateJwkMaterial } from '../security/KeyClassifier.js';
import { isSupportedAlgorithm } from '../algs/index.js';
import {
  JWTConfigurationError,
  InvalidAlgorithmError,
  KeyNotFoundError,
  JWKSFetchError,
  JWKSValidationError,
} from '../utils/errors.js';
import { combineAbortSignals, createDeadline, raceWithSignal } from '../utils/abort.js';

const SHARED_INFLIGHT = new Map();

function sha256(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function parseMaxAge(value) {
  const match = typeof value === 'string' ? /(?:^|,)\s*(?:s-maxage|max-age)\s*=\s*(\d+)/i.exec(value) : null;
  return match ? Number(match[1]) : undefined;
}
function parseRetryAfter(value, now = Date.now()) {
  if (typeof value !== 'string' || !value.trim()) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.floor(seconds * 1000);
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : 0;
}
function maybePromise(value) { return value && typeof value.then === 'function' ? value : Promise.resolve(value); }
function byteLength(value) { return Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value), 'utf8'); }

function isPrivateAddress(address) {
  if (!address) return true;
  if (address === '::1' || address === '::' || address.startsWith('fe80:') || address.startsWith('fc') || address.startsWith('fd')) return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPrivateAddress(mapped[1]);
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  return false;
}

async function validateNetworkTarget(url, options) {
  if (!['https:', 'http:'].includes(url.protocol)) throw new JWTConfigurationError(`Unsupported JWKS protocol: ${url.protocol}`);
  if (url.username || url.password) throw new JWTConfigurationError('JWKS URLs must not contain credentials');
  if (url.protocol === 'http:' && options.allowInsecureHttp !== true) throw new JWTConfigurationError('JWKS URI must use https://');
  if (Array.isArray(options.allowedHosts) && options.allowedHosts.length && !options.allowedHosts.includes(url.hostname)) {
    throw new JWTConfigurationError(`JWKS host is not allowlisted: ${url.hostname}`);
  }
  if (options.allowPrivateNetworks === true || options.skipDnsValidation === true) return;
  let addresses;
  try {
    addresses = isIP(url.hostname)
      ? [{ address: url.hostname }]
      : await lookup(url.hostname, { all: true, verbatim: true });
  } catch (cause) {
    throw new JWKSFetchError(`Unable to resolve JWKS host: ${url.hostname}`, {
      cause,
      retryable: true,
      details: { host: url.hostname },
    });
  }
  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new JWTConfigurationError(`JWKS target resolves to a private or reserved network: ${url.hostname}`);
  }
}

function transient(error) {
  if (error?.retryable === true) return true;
  const status = Number(error?.details?.status);
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function normalizeHeaders(headers) {
  if (!headers) return { get() { return null; } };
  if (typeof headers.get === 'function') return headers;
  const map = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]));
  return { get(name) { return map.get(String(name).toLowerCase()) || null; } };
}

async function readResponseText(response, maxBytes) {
  if (response.body && typeof response.body[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let total = 0;
    for await (const chunk of response.body) {
      const buffer = Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) throw new JWKSValidationError(`JWKS response exceeds ${maxBytes} bytes`);
      chunks.push(buffer);
    }
    return Buffer.concat(chunks, total).toString('utf8');
  }
  const text = typeof response.text === 'function' ? await response.text() : JSON.stringify(await response.json());
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new JWKSValidationError(`JWKS response exceeds ${maxBytes} bytes`);
  return text;
}

async function sharedFetch(key, factory) {
  if (SHARED_INFLIGHT.has(key)) return await SHARED_INFLIGHT.get(key);
  const promise = Promise.resolve().then(factory).finally(() => SHARED_INFLIGHT.delete(key));
  SHARED_INFLIGHT.set(key, promise);
  return await promise;
}

export class JwksKeyStore {
  constructor(options = {}) {
    const uri = options.jwksUri || options.uri || options.url;
    if (typeof uri !== 'string' || !uri) throw new JWTConfigurationError('createJWKSKeyStore() requires options.jwksUri');
    this.jwksUri = new URL(uri).toString();
    this.options = {
      timeout: 5000,
      coolDown: 1000,
      cacheTtl: 300,
      staleTtl: 3600,
      maxCacheTtl: 86400,
      maxResponseBytes: 1024 * 1024,
      maxKeys: 100,
      maxJwkBytes: 64 * 1024,
      maxKidBytes: 512,
      negativeTtl: 30,
      maxNegativeEntries: 1000,
      maxRefreshesPerMinute: 30,
      refreshWindowMs: 60000,
      maxPendingMisses: 1000,
      circuitFailures: 5,
      circuitOpenMs: 30000,
      baseBackoffMs: 500,
      maxBackoffMs: 30000,
      backoffJitter: 0.2,
      honorRetryAfter: true,
      maxRedirects: 3,
      sharedInflight: true,
      etagFirst: true,
      requireJsonContentType: true,
      allowPrivateJwks: false,
      allowSymmetricJwks: false,
      ...options,
    };
    this.fetch = options.fetch || globalThis.fetch;
    if (typeof this.fetch !== 'function') throw new JWTConfigurationError('Global fetch() is unavailable; provide options.fetch');
    this.cache = options.cache || null;
    this.cacheKey = `${options.cachePrefix || 'jwks:'}${sha256(this.jwksUri)}`;
    this.keys = [];
    this.keysByKid = new Map();
    this.negative = new Map();
    this.expiresAt = 0;
    this.staleUntil = 0;
    this.etag = null;
    this.lastModified = null;
    this.lastFetchAt = 0;
    this.inflight = null;
    this.pendingMisses = 0;
    this.failureCount = 0;
    this.circuitOpenUntil = 0;
    this.nextRefreshAt = 0;
    this.tokens = this.options.maxRefreshesPerMinute;
    this.lastRefill = Date.now();
    this.closed = false;
    this.closeController = new AbortController();
    this.timer = null;
    this.metrics = {
      refreshTotal: 0, refreshOk: 0, refreshFailed: 0, staleUsed: 0,
      fetchStarted: 0, fetch200: 0, fetch304: 0, fetchFailed: 0,
      cacheHits: 0, cacheMisses: 0, negativeHits: 0, refreshSuppressed: 0,
      inflightJoins: 0, circuitOpened: 0, redirects: 0,
      backoffScheduled: 0, backoffSuppressed: 0, aborted: 0,
      lastFetchAt: 0, lastFetchMs: 0, lastError: null,
    };
    if (options.backgroundRefresh === true) this.startBackgroundRefresh();
  }

  async getKey(kid, header = {}, _token, context = {}) {
    if (this.closed) throw new JWKSFetchError('JWKS store is closed', { retryable: false });
    const effectiveKid = typeof kid === 'string' && kid ? kid : typeof header.kid === 'string' && header.kid ? header.kid : null;
    if (effectiveKid && Buffer.byteLength(effectiveKid, 'utf8') > this.options.maxKidBytes) throw new KeyNotFoundError('JWKS kid exceeds configured limit');
    this._pruneNegative();
    if (effectiveKid && this.negative.has(effectiveKid)) {
      this.metrics.negativeHits++;
      throw new KeyNotFoundError(`No JWKS key found for kid: ${effectiveKid}`);
    }

    await this.ensureFresh(context);
    if (!effectiveKid) {
      if (this.keys.length === 1) return this._validateForHeader(this.keys[0], header);
      throw new KeyNotFoundError('Token header missing "kid" and JWKS has multiple keys', { details: { jwksUri: this.jwksUri } });
    }
    const hit = this.keysByKid.get(effectiveKid);
    if (hit) { this.metrics.cacheHits++; return this._validateForHeader(hit, header); }
    this.metrics.cacheMisses++;

    if (++this.pendingMisses > this.options.maxPendingMisses) {
      this.pendingMisses--;
      throw new JWKSFetchError('Too many pending JWKS key misses', { code: 'jwks_backpressure', retryable: true });
    }
    try {
      const refreshed = await this.refresh({ force: true, reason: 'kid-miss', signal: context.signal });
      const rotated = this.keysByKid.get(effectiveKid);
      if (rotated) return this._validateForHeader(rotated, header);
      this._rememberNegative(effectiveKid);
      throw new KeyNotFoundError(`No JWKS key found for kid: ${effectiveKid}`, { details: { kid: effectiveKid, jwksUri: this.jwksUri, refreshed } });
    } finally {
      this.pendingMisses--;
    }
  }

  async ensureFresh(context = {}) {
    const now = Date.now();
    if (this.keys.length && now < this.expiresAt) return;
    if (!this.keys.length || now >= this.expiresAt) await this._loadCache();
    if (this.keys.length && Date.now() < this.expiresAt) return;
    await this.refresh({ force: this.keys.length === 0, reason: 'expiry', signal: context.signal });
  }

  async refresh(input = {}) {
    const config = typeof input === 'boolean' ? { force: input } : input;
    if (this.closed) throw new JWKSFetchError('JWKS store is closed', { retryable: false });
    if (this.inflight) { this.metrics.inflightJoins++; return await this.inflight; }
    const now = Date.now();
    if (now < this.nextRefreshAt && config.overrideBackoff !== true) {
      this.metrics.refreshSuppressed++;
      this.metrics.backoffSuppressed++;
      if (this.keys.length && now < this.staleUntil) { this.metrics.staleUsed++; return false; }
      throw new JWKSFetchError('JWKS refresh is in backoff', {
        code: 'jwks_backoff',
        details: { until: this.nextRefreshAt },
      });
    }
    if (now < this.circuitOpenUntil) {
      this.metrics.refreshSuppressed++;
      if (this.keys.length && now < this.staleUntil) { this.metrics.staleUsed++; return false; }
      throw new JWKSFetchError('JWKS circuit breaker is open', { code: 'jwks_circuit_open', details: { until: this.circuitOpenUntil } });
    }
    if (!this._consumeRefreshBudget(config.force === true)) {
      this.metrics.refreshSuppressed++;
      if (this.keys.length) return false;
      throw new JWKSFetchError('JWKS refresh budget exhausted', { code: 'jwks_refresh_limited' });
    }

    this.metrics.refreshTotal++;
    const started = Date.now();
    this.inflight = (async () => {
      try {
        await this._loadCache();
        const result = await this._fetch(this.keys.length === 0, config.signal);
        this._applyFetchResult(result);
        await this._saveCache();
        this.failureCount = 0;
        this.nextRefreshAt = 0;
        this.circuitOpenUntil = 0;
        this.metrics.refreshOk++;
        this._emit('jwt:jwks:refreshed', { uri: this.jwksUri, status: result.status, keys: this.keys.length });
        return true;
      } catch (error) {
        this.metrics.refreshFailed++;
        this.metrics.lastError = { code: error?.code, message: error?.message, at: Date.now() };
        if (transient(error)) {
          this.failureCount++;
          this._scheduleBackoff(error);
          if (this.failureCount >= this.options.circuitFailures) {
            this.circuitOpenUntil = Date.now() + this.options.circuitOpenMs;
            this.nextRefreshAt = Math.max(this.nextRefreshAt, this.circuitOpenUntil);
            this.metrics.circuitOpened++;
          }
          if (this.keys.length && Date.now() < this.staleUntil) {
            this.metrics.staleUsed++;
            this._emit('jwt:jwks:stale-used', { uri: this.jwksUri, code: error?.code });
            return false;
          }
        }
        throw error;
      } finally {
        this.metrics.lastFetchMs = Date.now() - started;
      }
    })();
    try { return await this.inflight; }
    finally { this.inflight = null; }
  }

  async warmup() { await this.refresh({ force: true, reason: 'warmup' }); }

  startBackgroundRefresh() {
    if (this.timer || this.closed) return this;
    const interval = Math.max(1000, Number(this.options.backgroundIntervalMs) || Math.floor(this.options.cacheTtl * 1000 * 0.8));
    this.timer = setInterval(() => this.refresh({ force: false, reason: 'background' }).catch(() => {}), interval);
    this.timer.unref?.();
    return this;
  }

  close() {
    this.closed = true;
    if (!this.closeController.signal.aborted) {
      this.closeController.abort(new JWKSFetchError('JWKS store closed', { retryable: false }));
    }
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  getMetrics() { return { ...this.metrics, keys: this.keys.length, negativeEntries: this.negative.size, pendingMisses: this.pendingMisses, failureCount: this.failureCount, nextRefreshAt: this.nextRefreshAt }; }
  snapshot() { return { jwksUri: this.jwksUri, expiresAt: this.expiresAt, staleUntil: this.staleUntil, etag: this.etag, nextRefreshAt: this.nextRefreshAt, circuitOpenUntil: this.circuitOpenUntil, keys: this.keys.map((key) => ({ kid: key.kid, kty: key.kty, alg: key.alg, use: key.use })), metrics: this.getMetrics() }; }
  health() {
    const now = Date.now();
    const state = this.closed
      ? 'closed'
      : now < this.expiresAt
        ? 'fresh'
        : now < this.staleUntil
          ? 'stale'
          : 'expired';
    return {
      ready: !this.closed && this.keys.length > 0 && now < this.staleUntil,
      state,
      keys: this.keys.length,
      failureCount: this.failureCount,
      nextRefreshAt: this.nextRefreshAt,
      circuitOpenUntil: this.circuitOpenUntil,
      throttled: now < this.nextRefreshAt,
      circuitOpen: now < this.circuitOpenUntil,
    };
  }

  async _fetch(needsBody, parentSignal) {
    const fetchKey = `${this.jwksUri}:${needsBody ? 'body' : 'conditional'}`;
    if (this.options.sharedInflight === false) {
      const combined = combineAbortSignals([parentSignal, this.closeController.signal]);
      try { return await this._fetchFollowingRedirects(needsBody, combined.signal); }
      finally { combined.cleanup(); }
    }

    // A shared upstream fetch is not tied to any individual caller's cancellation.
    // Each caller may stop waiting independently while the bounded shared request
    // completes for other processes/stores using the same JWKS endpoint.
    const promise = sharedFetch(fetchKey, () => this._fetchFollowingRedirects(needsBody, this.closeController.signal));
    return await raceWithSignal(promise, parentSignal, 'jwt.jwks.wait');
  }

  async _fetchFollowingRedirects(needsBody, parentSignal) {
    let url = new URL(this.jwksUri);
    for (let redirect = 0; redirect <= this.options.maxRedirects; redirect++) {
      await validateNetworkTarget(url, this.options);
      const headers = { accept: 'application/json' };
      if (!needsBody) {
        if (this.etag) headers['if-none-match'] = this.etag;
        if ((!this.etag || this.options.etagFirst === false) && this.lastModified) headers['if-modified-since'] = this.lastModified;
      }
      const deadline = createDeadline({ signal: parentSignal, deadlineMs: this.options.timeout }, 'jwt.jwks.fetch');
      this.metrics.fetchStarted++;
      const started = Date.now();
      try {
        let response;
        try { response = await this.fetch(url, { method: 'GET', headers, signal: deadline.signal, redirect: 'manual' }); }
        catch (cause) {
          this.metrics.fetchFailed++;
          if (deadline.signal?.aborted) this.metrics.aborted++;
          const reason = deadline.signal?.reason;
          throw new JWKSFetchError('JWKS network request failed', {
            cause: reason instanceof Error ? reason : cause,
            details: { url: url.toString() },
          });
        }
        const normalizedHeaders = normalizeHeaders(response.headers);
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = normalizedHeaders.get('location');
          if (!location || redirect >= this.options.maxRedirects) throw new JWKSFetchError('JWKS redirect limit exceeded', { retryable: false });
          url = new URL(location, url);
          this.metrics.redirects++;
          continue;
        }
        this.metrics.lastFetchAt = Date.now();
        this.metrics.lastFetchMs = Date.now() - started;
        if (response.status === 304) {
          if (!this.keys.length) throw new JWKSValidationError('JWKS returned 304 while the local key set is empty');
          this.metrics.fetch304++;
          return { status: 304, ttl: this._ttl(normalizedHeaders), etag: normalizedHeaders.get('etag') || this.etag, lastModified: normalizedHeaders.get('last-modified') || this.lastModified };
        }
        if (!response.ok) {
          this.metrics.fetchFailed++;
          const retryAfterMs = this.options.honorRetryAfter === false
            ? 0
            : parseRetryAfter(normalizedHeaders.get('retry-after'));
          throw new JWKSFetchError(`JWKS fetch failed with status ${response.status}`, {
            details: { status: response.status, url: url.toString(), retryAfterMs },
            retryable: response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500,
          });
        }
        const contentType = normalizedHeaders.get('content-type') || '';
        if (this.options.requireJsonContentType && !contentType) {
          throw new JWKSValidationError('JWKS response is missing a JSON Content-Type');
        }
        if (this.options.requireJsonContentType && !/(?:application|text)\/(?:[\w.+-]*\+)?json/i.test(contentType)) {
          throw new JWKSValidationError(`JWKS response has unsupported content type: ${contentType}`);
        }
        const text = await readResponseText(response, this.options.maxResponseBytes);
        let body;
        try { body = JSON.parse(text); }
        catch (cause) { throw new JWKSValidationError('JWKS response is not valid JSON', { cause }); }
        const keys = this._validateKeySet(body);
        this.metrics.fetch200++;
        return { status: 200, keys, ttl: this._ttl(normalizedHeaders), etag: normalizedHeaders.get('etag') || null, lastModified: normalizedHeaders.get('last-modified') || null };
      } finally {
        deadline.cleanup();
      }
    }
    throw new JWKSFetchError('JWKS redirect limit exceeded', { retryable: false });
  }

  _validateKeySet(body) {
    if (!body || typeof body !== 'object' || !Array.isArray(body.keys)) throw new JWKSValidationError('JWKS response is missing "keys"');
    if (body.keys.length > this.options.maxKeys) throw new JWKSValidationError(`JWKS contains more than ${this.options.maxKeys} keys`);
    const seen = new Set();
    const output = [];
    for (const key of body.keys) {
      if (!key || typeof key !== 'object' || typeof key.kty !== 'string') continue;
      if (byteLength(key) > this.options.maxJwkBytes) throw new JWKSValidationError(`JWK exceeds ${this.options.maxJwkBytes} bytes`);
      if (hasPrivateJwkMaterial(key) && this.options.allowPrivateJwks !== true) throw new JWKSValidationError('Public JWKS must not contain private key material');
      if (key.kty === 'oct' && this.options.allowSymmetricJwks !== true) throw new JWKSValidationError('Symmetric oct keys are disabled for remote JWKS');
      if (!['RSA', 'EC', 'OKP', ...(this.options.allowSymmetricJwks ? ['oct'] : [])].includes(key.kty)) continue;
      if (typeof key.use === 'string' && key.use !== 'sig') continue;
      if (Array.isArray(key.key_ops) && !key.key_ops.includes('verify')) continue;
      if (key.kid !== undefined) {
        if (typeof key.kid !== 'string' || !key.kid || Buffer.byteLength(key.kid) > this.options.maxKidBytes) throw new JWKSValidationError('JWKS contains an invalid kid');
        if (seen.has(key.kid)) throw new JWKSValidationError(`JWKS contains duplicate kid: ${key.kid}`);
        seen.add(key.kid);
      }
      if (key.alg !== undefined) {
        if (typeof key.alg !== 'string' || !isSupportedAlgorithm(key.alg)) continue;
        try { assertKeyCompatible(key, key.alg, 'verify', { compatibility: 'strict' }); }
        catch (cause) { throw new JWKSValidationError(`JWK '${key.kid || '<no-kid>'}' is incompatible with alg '${key.alg}'`, { cause }); }
      }
      output.push(Object.freeze({ ...key }));
    }
    if (!output.length) throw new JWKSValidationError('JWKS contains no usable verification keys');
    return output;
  }

  _applyFetchResult(result) {
    const ttl = Math.max(1, Math.min(this.options.maxCacheTtl, result.ttl || this.options.cacheTtl));
    if (result.status === 200) {
      this.keys = result.keys;
      this.keysByKid = new Map(result.keys.filter((key) => key.kid).map((key) => [key.kid, key]));
      this.negative.clear();
    }
    this.etag = result.etag || this.etag;
    this.lastModified = result.lastModified || this.lastModified;
    this.expiresAt = Date.now() + ttl * 1000;
    this.staleUntil = this.expiresAt + Math.max(0, this.options.staleTtl) * 1000;
    this.lastFetchAt = Date.now();
  }

  _validateForHeader(key, header) {
    if (typeof key.alg === 'string' && typeof header.alg === 'string' && key.alg !== header.alg && !(header.alg === 'EdDSA' && ['Ed25519', 'Ed448'].includes(key.alg))) {
      throw new InvalidAlgorithmError('JWKS key alg does not match token header alg', { details: { kid: key.kid, jwksKeyAlg: key.alg, tokenAlg: header.alg } });
    }
    if (header.alg) assertKeyCompatible(key, header.alg, 'verify', { compatibility: 'strict' });
    return key;
  }

  _ttl(headers) { return parseMaxAge(headers.get('cache-control')) ?? this.options.cacheTtl; }

  async _loadCache() {
    if (!this.cache || typeof this.cache.get !== 'function') return false;
    try {
      let value = await maybePromise(this.cache.get(this.cacheKey));
      if (typeof value === 'string') value = JSON.parse(value);
      if (!value || !Array.isArray(value.keys)) return false;
      const keys = this._validateKeySet({ keys: value.keys });
      if (Number(value.staleUntil) <= Date.now()) return false;
      this.keys = keys;
      this.keysByKid = new Map(keys.filter((key) => key.kid).map((key) => [key.kid, key]));
      this.expiresAt = Number(value.expiresAt) || 0;
      this.staleUntil = Number(value.staleUntil) || 0;
      this.etag = value.etag || null;
      this.lastModified = value.lastModified || null;
      return true;
    } catch { return false; }
  }

  async _saveCache() {
    if (!this.cache || typeof this.cache.set !== 'function') return;
    const ttl = Math.max(1, Math.ceil((this.staleUntil - Date.now()) / 1000));
    try { await maybePromise(this.cache.set(this.cacheKey, { keys: this.keys, expiresAt: this.expiresAt, staleUntil: this.staleUntil, etag: this.etag, lastModified: this.lastModified }, ttl)); }
    catch {}
  }

  _consumeRefreshBudget(force) {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const windowMs = Math.max(1000, Number(this.options.refreshWindowMs) || 60000);
    if (elapsed > 0) {
      this.tokens = Math.min(
        this.options.maxRefreshesPerMinute,
        this.tokens + elapsed * (this.options.maxRefreshesPerMinute / windowMs),
      );
      this.lastRefill = now;
    }
    if (this.keys.length && now - this.lastFetchAt < this.options.coolDown) return false;
    if (this.tokens < 1 && this.keys.length) return false;
    if (this.tokens >= 1) this.tokens -= 1;
    return true;
  }

  _scheduleBackoff(error) {
    const exponent = Math.max(0, this.failureCount - 1);
    const configuredBase = Number(this.options.baseBackoffMs);
    const configuredMax = Number(this.options.maxBackoffMs);
    const base = Number.isFinite(configuredBase) && configuredBase >= 0 ? configuredBase : 500;
    const max = Number.isFinite(configuredMax) && configuredMax >= 0 ? configuredMax : 30000;
    const computed = Math.min(
      max,
      base * (2 ** exponent),
    );
    const retryAfterMs = Math.max(0, Number(error?.details?.retryAfterMs) || 0);
    const ratio = Math.min(1, Math.max(0, Number(this.options.backoffJitter) || 0));
    const jitter = computed * ratio * ((Math.random() * 2) - 1);
    const delay = Math.max(retryAfterMs, Math.max(0, Math.round(computed + jitter)));
    this.nextRefreshAt = Math.max(this.nextRefreshAt, Date.now() + delay);
    this.metrics.backoffScheduled++;
  }

  _rememberNegative(kid) {
    if (this.negative.has(kid)) this.negative.delete(kid);
    this.negative.set(kid, Date.now() + this.options.negativeTtl * 1000);
    while (this.negative.size > this.options.maxNegativeEntries) this.negative.delete(this.negative.keys().next().value);
  }
  _pruneNegative() {
    const now = Date.now();
    for (const [kid, expiry] of this.negative) if (expiry <= now) this.negative.delete(kid);
  }
  _emit(name, payload) {
    try { this.options.events?.dispatch?.(name, payload); this.options.events?.emit?.(name, payload); this.options.metrics?.emit?.(name, payload); } catch {}
  }
}

export function createJWKSKeyStore(options = {}) { return new JwksKeyStore(options); }
export function createJWKSKeyResolver(options = {}) {
  const store = new JwksKeyStore(options);
  const resolver = async (header, token, context = {}) => store.getKey(header?.kid, header, token, context);
  resolver.store = store;
  return resolver;
}

export default JwksKeyStore;
