'use strict';

import { createHash } from 'node:crypto';
import { TokenRevokedError, RevocationBackendError, JWTConfigurationError } from '../utils/errors.js';
import { secondsNow } from '../utils/timespan.js';

function truthy(value) { return value === true || value === 'true' || value === 1 || value === '1'; }
function hash(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function clean(value, fallback = '-') { return value === undefined || value === null || value === '' ? fallback : String(value); }

async function cacheGet(cache, key) {
  if (typeof cache?.get === 'function') return await cache.get(key);
  if (typeof cache?.getOrFetch === 'function') return await cache.getOrFetch(key, async () => null, 0);
  throw new JWTConfigurationError('Revocation cache must expose get()');
}

async function cacheSet(cache, key, value, ttl) {
  if (typeof cache?.set !== 'function') throw new JWTConfigurationError('Revocation cache must expose set()');
  return await cache.set(key, value, ttl);
}

export class RevocationManager {
  constructor(options = {}) {
    this.cache = options.cache || null;
    this.prefix = options.prefix || 'rawnode:jwt:revocation:';
    this.environment = options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'production';
    this.application = options.application || process.env.APP_NAME || 'rawnode';
    this.failClosed = options.failClosed === true;
    this.legacyPrefix = options.legacyPrefix || 'blacklist:';
    this.checkLegacy = options.checkLegacy === true;
    this.writeLegacy = options.writeLegacy === true;
    this.events = options.events || null;
    this.redis = options.redis || null;
    this.channel = options.channel || 'rawnode:jwt:revoked';
    this.clock = typeof options.clock === 'function' ? options.clock : () => Math.floor(Date.now() / 1000);
    this.metrics = {
      checks: 0,
      revoked: 0,
      writes: 0,
      backendFailures: 0,
      publishFailures: 0,
      refreshConsumed: 0,
      refreshReuse: 0,
      lastError: null,
    };
  }

  namespace(context = {}) {
    return `${this.application}:${this.environment}:${clean(context.issuer)}:${clean(context.tenant)}:${clean(context.type)}`;
  }

  tokenKey(payload = {}, header = {}, context = {}) {
    const jti = payload.jti;
    if (!jti) return null;
    const identity = `${this.namespace({ issuer: payload.iss || context.issuer, tenant: context.tenant || payload.tid || payload.tenant, type: header.typ || context.type })}:${jti}`;
    return `${this.prefix}token:${hash(identity)}`;
  }

  fingerprintKey(token, context = {}) {
    return token ? `${this.prefix}fingerprint:${hash(`${this.namespace(context)}:${token}`)}` : null;
  }

  policyNamespace(context = {}) {
    return `${this.application}:${this.environment}:${clean(context.issuer, '*')}:${clean(context.tenant, '*')}:${clean(context.type, '*')}`;
  }

  subjectKey(payload = {}, context = {}) {
    if (!payload.sub) return null;
    const issuer = Object.hasOwn(context, 'issuer') ? context.issuer : payload.iss;
    const tenant = Object.hasOwn(context, 'tenant') ? context.tenant : (payload.tid || payload.tenant);
    return `${this.prefix}subject:${hash(`${this.policyNamespace({ issuer, tenant, type: context.type })}:${payload.sub}`)}`;
  }

  subjectKeys(payload = {}, context = {}) {
    if (!payload.sub) return [];
    const issuer = payload.iss || context.issuer;
    const tenant = context.tenant || payload.tid || payload.tenant;
    return this._policyKeys('subject', payload.sub, { issuer, tenant, type: context.type });
  }

  sessionKey(payload = {}, context = {}) {
    if (!payload.sid) return null;
    return `${this.prefix}session:${hash(`${this.policyNamespace(context)}:${payload.sid}`)}`;
  }

  sessionKeys(payload = {}, context = {}) {
    if (!payload.sid) return [];
    return this._policyKeys('session', payload.sid, {
      issuer: payload.iss || context.issuer,
      tenant: context.tenant || payload.tid || payload.tenant,
      type: context.type,
    });
  }

  tenantKey(payload = {}, context = {}) {
    const tenant = context.tenant || payload.tid || payload.tenant;
    if (!tenant) return null;
    return `${this.prefix}tenant:${hash(`${this.application}:${this.environment}:${tenant}`)}`;
  }

  signingKeyKey(header = {}, context = {}) {
    if (!header.kid) return null;
    return `${this.prefix}key:${hash(`${this.policyNamespace(context)}:${header.kid}`)}`;
  }

  signingKeyKeys(header = {}, context = {}) {
    if (!header.kid) return [];
    return this._policyKeys('key', header.kid, context);
  }

  _policyKeys(kind, identity, context = {}) {
    const dimensions = [context.issuer, context.tenant, context.type].map((value) => {
      const exact = value === undefined || value === null || value === '' ? '*' : String(value);
      return exact === '*' ? ['*'] : [exact, '*'];
    });
    const keys = new Set();
    for (const issuer of dimensions[0]) {
      for (const tenant of dimensions[1]) {
        for (const type of dimensions[2]) {
          keys.add(`${this.prefix}${kind}:${hash(`${this.policyNamespace({ issuer, tenant, type })}:${identity}`)}`);
        }
      }
    }
    return [...keys];
  }

  async check(payload, header, context = {}) {
    if (!this.cache) return false;
    this.metrics.checks++;
    const issuedAt = Number.isFinite(payload?.iat) ? payload.iat : 0;
    const checks = [
      { key: this.tokenKey(payload, header, context), mode: 'boolean' },
      { key: this.fingerprintKey(context.token, { issuer: payload?.iss, tenant: context.tenant, type: header?.typ }), mode: 'boolean' },
      ...this.subjectKeys(payload, { ...context, type: header?.typ || context.type }).map((key) => ({ key, mode: 'timestamp' })),
      ...this.sessionKeys(payload, { ...context, type: header?.typ || context.type }).map((key) => ({ key, mode: 'timestamp' })),
      { key: this.tenantKey(payload, context), mode: 'timestamp' },
      ...this.signingKeyKeys(header, { ...context, issuer: payload?.iss, type: header?.typ || context.type }).map((key) => ({ key, mode: 'timestamp' })),
    ].filter((entry) => entry.key);
    if (this.checkLegacy && payload?.jti) checks.push({ key: `${this.legacyPrefix}${payload.jti}`, mode: 'boolean' });

    try {
      for (const check of checks) {
        const value = await cacheGet(this.cache, check.key);
        if (check.mode === 'boolean' && truthy(value)) {
          this.metrics.revoked++;
          throw new TokenRevokedError();
        }
        if (check.mode === 'timestamp' && Number.isFinite(Number(value)) && issuedAt <= Number(value)) {
          this.metrics.revoked++;
          throw new TokenRevokedError();
        }
      }
      return false;
    } catch (error) {
      if (error instanceof TokenRevokedError) throw error;
      this.metrics.backendFailures++;
      this.metrics.lastError = { at: Date.now(), code: error?.code, message: error?.message };
      if (this.failClosed || context.required) {
        throw new RevocationBackendError('Revocation check failed', { cause: error });
      }
      return false;
    }
  }

  async revoke(tokenOrPayload, options = {}) {
    if (!this.cache) throw new JWTConfigurationError('RevocationManager requires a cache');
    const decoded = normalizeTokenInput(tokenOrPayload, options.decode);
    const payload = decoded.payload;
    const header = decoded.header || {};
    const now = Number.isFinite(options.now) ? options.now : this.clock();
    let ttl = options.ttl;
    if (ttl === undefined && Number.isFinite(payload.exp)) ttl = Math.max(0, payload.exp - now);
    if (Number.isFinite(ttl) && ttl <= 0) return false;

    let key = this.tokenKey(payload, header, options);
    if (!key && decoded.token) key = this.fingerprintKey(decoded.token, { issuer: payload.iss, tenant: options.tenant, type: header.typ });
    if (!key) throw new JWTConfigurationError('Revocation requires a jti or complete token');

    await cacheSet(this.cache, key, true, ttl);
    this.metrics.writes++;
    if ((options.writeLegacy ?? this.writeLegacy) && payload.jti) {
      await cacheSet(this.cache, `${this.legacyPrefix}${payload.jti}`, true, ttl);
      this.metrics.writes++;
    }
    await this._publish('token', { key, jti: payload.jti, exp: payload.exp, tenant: options.tenant });
    return true;
  }

  async revokeSubjectBefore(subject, timestamp = this.clock(), options = {}) {
    const payload = { sub: String(subject), iss: options.issuer };
    const key = this.subjectKey(payload, options);
    await cacheSet(this.cache, key, Number(timestamp), options.ttl);
    this.metrics.writes++;
    await this._publish('subject', { key, subject: hash(subject), timestamp });
    return true;
  }

  async revokeSession(sessionId, timestamp = this.clock(), options = {}) {
    const key = this.sessionKey({ sid: String(sessionId) }, options);
    await cacheSet(this.cache, key, Number(timestamp), options.ttl);
    this.metrics.writes++;
    await this._publish('session', { key, session: hash(sessionId), timestamp });
    return true;
  }

  async revokeTenantBefore(tenant, timestamp = this.clock(), options = {}) {
    const key = this.tenantKey({ tid: String(tenant) }, { ...options, tenant });
    await cacheSet(this.cache, key, Number(timestamp), options.ttl);
    this.metrics.writes++;
    await this._publish('tenant', { key, tenant: hash(tenant), timestamp });
    return true;
  }

  async revokeSigningKey(kid, timestamp = this.clock(), options = {}) {
    const key = this.signingKeyKey({ kid: String(kid) }, options);
    await cacheSet(this.cache, key, Number(timestamp), options.ttl);
    this.metrics.writes++;
    await this._publish('key', { key, kid: hash(kid), timestamp });
    return true;
  }

  async consumeRefreshToken(payload, options = {}) {
    if (!payload?.jti) throw new JWTConfigurationError('Refresh-token rotation requires jti');
    const family = payload.family || payload.fid || options.family || payload.sid || payload.sub;
    if (!family) throw new JWTConfigurationError('Refresh-token rotation requires a family identifier');
    const key = `${this.prefix}refresh:${hash(`${this.namespace({ issuer: payload.iss, tenant: options.tenant, type: 'refresh' })}:${family}:${payload.jti}`)}`;
    const ttl = Number.isFinite(payload.exp) ? Math.max(1, payload.exp - this.clock()) : options.ttl;

    try {
      if (typeof this.cache?.add === 'function') {
        const inserted = await this.cache.add(key, true, ttl);
        if (inserted === false) {
          this.metrics.refreshReuse++;
          throw new TokenRevokedError('Refresh token reuse detected', { code: 'refresh_token_reuse' });
        }
      } else if (typeof this.cache?.setIfAbsent === 'function') {
        const inserted = await this.cache.setIfAbsent(key, true, ttl);
        if (inserted === false) {
          this.metrics.refreshReuse++;
          throw new TokenRevokedError('Refresh token reuse detected', { code: 'refresh_token_reuse' });
        }
      } else {
        const existing = await cacheGet(this.cache, key);
        if (truthy(existing)) {
          this.metrics.refreshReuse++;
          throw new TokenRevokedError('Refresh token reuse detected', { code: 'refresh_token_reuse' });
        }
        await cacheSet(this.cache, key, true, ttl);
        this.metrics.writes++;
      }
      this.metrics.refreshConsumed++;
      return true;
    } catch (error) {
      if (error instanceof TokenRevokedError) throw error;
      this.metrics.backendFailures++;
      this.metrics.lastError = { at: Date.now(), code: error?.code, message: error?.message };
      if (this.failClosed || options.required) throw new RevocationBackendError('Refresh-token reuse check failed', { cause: error });
      return false;
    }
  }

  health() {
    let backend = null;
    try { backend = typeof this.cache?.health === 'function' ? this.cache.health() : null; } catch {}
    return {
      ready: !!this.cache && backend?.ready !== false,
      configured: !!this.cache,
      failClosed: this.failClosed,
      backend,
      lastError: this.metrics.lastError,
    };
  }

  snapshot() {
    return {
      prefix: this.prefix,
      application: this.application,
      environment: this.environment,
      failClosed: this.failClosed,
      checkLegacy: this.checkLegacy,
      writeLegacy: this.writeLegacy,
      metrics: { ...this.metrics, lastError: this.metrics.lastError ? { ...this.metrics.lastError } : null },
      health: this.health(),
    };
  }

  close() {}

  async _publish(type, payload) {
    try {
      this.events?.dispatch?.(`jwt:revoked:${type}`, payload);
      this.events?.emit?.(`jwt:revoked:${type}`, payload);
      if (typeof this.redis?.publish === 'function') await this.redis.publish(this.channel, JSON.stringify({ type, ...payload }));
    } catch (error) {
      this.metrics.publishFailures++;
      this.metrics.lastError = { at: Date.now(), code: error?.code, message: error?.message };
      // Revocation persistence already succeeded; invalidation publication is best-effort.
    }
  }
}

function normalizeTokenInput(input, decodeFn) {
  if (typeof input === 'string' && input.includes('.')) {
    if (typeof decodeFn !== 'function') throw new JWTConfigurationError('A decode function is required to revoke a compact token');
    const complete = decodeFn(input, { complete: true });
    return { token: input, payload: complete.payload, header: complete.header };
  }
  if (typeof input === 'string') return { token: null, payload: { jti: input }, header: {} };
  if (input && typeof input === 'object' && input.payload) return { token: input.token || null, payload: input.payload, header: input.header || {} };
  if (input && typeof input === 'object') return { token: null, payload: input, header: {} };
  throw new JWTConfigurationError('Invalid revocation input');
}

export default RevocationManager;
