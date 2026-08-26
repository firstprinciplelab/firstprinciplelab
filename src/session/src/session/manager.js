'use strict';

// src/session/manager.js
// RawNode Session orchestration: compatibility readers, versioned tokens,
// bounded serialization, atomic persistence, revocation, and graceful drain.

import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';

import { CryptoStrategy, normalizeKeyRing, validateSessionSecrets } from './crypto.js';
import { cookieProfile } from './cookie.js';
import { SessionCookieResolver } from './cookie-resolver.js';
import { NativeStore } from './store-native.js';
import { MemoryStore } from './store.js';
import { SessionSerializer } from './serializer.js';
import {
  assertSessionStore,
  extractLegacyInternal,
  normalizeRecord,
  storeHealth,
} from './store-contract.js';
import { storeCapabilities } from './store-capabilities.js';
import { SessionMetrics } from './metrics.js';
import { SessionFlightRecorder } from './flight-recorder.js';
import { MemorySessionRegistry } from './registry.js';
import { SessionConfiguration } from './configuration.js';
import { SessionCommitQueue } from './commit-queue.js';
import { KeyedMutex } from './keyed-mutex.js';
import { SessionRevocationService, MemoryRevocationEpochStore } from './revocation.js';
import {
  SessionCommitError,
  SessionConflictError,
  SessionConfigurationError,
  SessionLoadError,
  SessionRecordCorruptionError,
  SessionTokenAudienceError,
  SessionTokenExpiredError,
  SessionTokenPurposeError,
} from './errors.js';

const STATELESS_DRIVERS = new Set(['stateless', 'cookie', 'cookies']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeSecrets(options = {}) {
  return normalizeKeyRing(options.keys || options.keyRing || options.secrets || options.secret);
}

function dispatch(events, name, payload) {
  try {
    if (events && typeof events.dispatch === 'function') return events.dispatch(name, payload);
    if (events && typeof events.emit === 'function') return events.emit(name, payload);
  } catch {}
}

function policyOptions(options) {
  const copy = { ...options };
  for (const key of [
    'store', 'manager', 'logger', 'events', 'metrics', 'serializer', 'registry', 'revocationService',
    'invalidationBus', 'crypto', 'clock', 'idGenerator', 'commitQueue', 'lock', 'cookieResolver',
  ]) delete copy[key];
  if (options.metrics && isPlainObject(options.metrics)) {
    copy.observability = { ...(isPlainObject(copy.observability) ? copy.observability : {}), ...options.metrics };
  }
  return copy;
}

function nowFrom(clock) {
  if (typeof clock === 'function') return Number(clock()) || Date.now();
  if (clock && typeof clock.now === 'function') return Number(clock.now()) || Date.now();
  return Date.now();
}

function toId(value) { return value == null ? null : String(value); }

export class SessionManager {
  constructor(options = {}) {
    const keyRing = normalizeSecrets(options);
    if (!keyRing.length) {
      throw new SessionConfigurationError('RawNodeSession: secret is required.', { code: 'SESSION_SECRET_MISSING' });
    }

    this.options = options;
    this.configuration = options.configuration instanceof SessionConfiguration
      ? options.configuration
      : new SessionConfiguration(policyOptions(options));
    this.config = this.configuration.value;
    this.logger = options.logger || console;
    this.events = options.events || null;
    this.clock = options.clock || Date;
    this.idGenerator = options.idGenerator || null;

    const observability = isPlainObject(this.config.observability) ? this.config.observability : {};
    this.metrics = options.metrics instanceof SessionMetrics
      ? options.metrics
      : (options.metrics === false || this.config.observability === false
          ? null
          : new SessionMetrics({ ...observability, ...(isPlainObject(options.metrics) ? options.metrics : {}) }));
    this.serializer = options.serializer instanceof SessionSerializer
      ? options.serializer
      : new SessionSerializer({ ...this.config.serializer, ...(isPlainObject(options.serializer) ? options.serializer : {}) });

    this.flightRecorder = options.flightRecorder instanceof SessionFlightRecorder
      ? options.flightRecorder
      : new SessionFlightRecorder({
          enabled: observability.flightRecorder !== false,
          historyLimit: observability.historyLimit,
          ...(isPlainObject(options.flightRecorder) ? options.flightRecorder : {}),
        });
    this.ownsFlightRecorder = !(options.flightRecorder instanceof SessionFlightRecorder);

    this.baseCookieName = String(options.cookieName || this.config.cookieName || 'sid');
    const cookieSource = options.cookieOptions || options.cookie || this.config.cookieOptions || {};
    const profiled = cookieSource.profile ? cookieProfile(cookieSource.profile, cookieSource) : cookieSource;
    this.cookieOptions = { ...this.config.cookieOptions, ...profiled };
    this.cookieResolver = options.cookieResolver instanceof SessionCookieResolver
      ? options.cookieResolver
      : new SessionCookieResolver(this.baseCookieName, this.cookieOptions, {
          aliases: options.cookieAliases || this.config.cookieAliases,
          parser: { ...this.config.cookieParser, ...(options.cookieParser || {}) },
          clearAliases: options.clearCookieAliases !== false,
        });
    // Compatibility property. Auto-prefixing remains request-aware through cookieIdentity().
    this.cookieName = this.cookieResolver.identity({ secure: this.cookieOptions.secure === true }).name;

    this.crypto = options.crypto instanceof CryptoStrategy
      ? options.crypto
      : new CryptoStrategy(keyRing, {
          strict: options.strictSecrets || this.config.profile === 'strict',
          allowWeakSecrets: options.allowWeakSecrets,
          production: options.production ?? this.config.production,
          minBytes: options.secretMinBytes,
          maxTokenBytes: this.config.token.maxBytes,
          clockSkewMs: this.config.token.clockSkewMs,
        });

    this._ttlMs = finitePositiveOrZero(options.ttlMs, this.config.idleTtlMs ?? this.config.ttlMs);
    this._absoluteTtlMs = finitePositiveOrZero(options.absoluteTtlMs, this.config.absoluteTtlMs || 0);
    this._touchIntervalMs = finitePositiveOrZero(options.touchIntervalMs, this.config.touchIntervalMs);
    this._lastTouches = new Map();
    this.conflict = options.conflict || this.config.conflict;
    this.strictCapabilities = options.strictCapabilities ?? (this.config.failFast && this.conflict !== 'last-write-wins');

    const driver = String(options.driver || this.config.driver || 'native').toLowerCase();
    if (options.store === false || STATELESS_DRIVERS.has(driver)) {
      this.store = null;
      this.ownsStore = false;
    } else if (options.store) {
      this.store = assertSessionStore(options.store);
      this.ownsStore = options.ownsStore === true || options.ownedStore === true;
    } else if (driver === 'memory') {
      this.store = new MemoryStore({ defaultTtlMs: this._ttlMs, ...(options.storeOptions || {}) });
      this.ownsStore = true;
    } else if (driver === 'native') {
      this.store = new NativeStore({ ttlMs: this._ttlMs, ...(options.storeOptions || options.native || {}) });
      this.ownsStore = true;
    } else {
      throw new SessionConfigurationError(
        `Session driver '${driver}' requires an injected store instance.`,
        { code: 'SESSION_STORE_REQUIRED', details: { driver } },
      );
    }
    this.storeCapabilities = storeCapabilities(this.store);
    if (this.store && this.conflict !== 'last-write-wins' && this.strictCapabilities && !this.storeCapabilities.atomicCompareAndSwap) {
      throw new SessionConfigurationError(
        'The configured session conflict policy requires atomic compare-and-swap support.',
        {
          code: 'SESSION_STORE_CAPABILITY_MISSING',
          details: { conflict: this.conflict, capabilities: this.storeCapabilities },
        },
      );
    }

    if (options.registry === false) {
      this.registry = null;
      this.ownsRegistry = false;
    } else if (options.registry) {
      this.registry = options.registry;
      this.ownsRegistry = options.ownsRegistry === true;
    } else {
      this.registry = new MemorySessionRegistry({ ...this.config.registry, ...(options.registryOptions || {}) });
      this.ownsRegistry = true;
    }

    if (options.revocationService instanceof SessionRevocationService) {
      this.revocation = options.revocationService;
      this.ownsRevocation = options.ownsRevocation === true;
    } else {
      const revocationOptions = isPlainObject(options.revocation) ? options.revocation : {};
      const revocationStore = options.revocationStore || revocationOptions.store || new MemoryRevocationEpochStore();
      this.revocation = new SessionRevocationService(revocationStore, {
        ...this.config.revocation,
        ...revocationOptions,
        enabled: revocationOptions.enabled ?? this.config.revocation.enabled,
        owned: options.ownsRevocationStore !== false,
      });
      this.ownsRevocation = true;
    }

    this.commitQueue = options.commitQueue instanceof SessionCommitQueue
      ? options.commitQueue
      : new SessionCommitQueue({ ...this.config.commit, ...(options.commit || {}) });
    this.ownsCommitQueue = !(options.commitQueue instanceof SessionCommitQueue);
    this.lock = options.lock || new KeyedMutex({
      name: 'session-request-lock',
      maxKeys: this.config.concurrency.maxLockKeys,
    });

    this.namespace = String(this.config.token.namespace || options.namespace || 'default');
    this.audience = String(
      this.config.token.audience
      || options.audience
      || `${process.env.APP_NAME || 'rawnode'}:${process.env.APP_ENV || process.env.NODE_ENV || 'development'}`,
    );
    this._invalidationBus = null;
    this._invalidationOff = null;
    this.ownsInvalidationBus = false;
    this._closed = false;

    if (options.invalidationBus) this.setInvalidationBus(options.invalidationBus, { owned: options.ownsInvalidationBus === true });
  }

  now() { return nowFrom(this.clock); }
  ttlMs() { return this._ttlMs; }
  absoluteTtlMs() { return this._absoluteTtlMs; }
  newId() {
    if (typeof this.idGenerator === 'function') return String(this.idGenerator());
    return typeof randomUUID === 'function' ? randomUUID() : randomBytes(18).toString('base64url');
  }
  secretDiagnostics(options = {}) {
    return validateSessionSecrets(this.options.keys || this.options.keyRing || this.options.secrets || this.options.secret, options);
  }
  record(event, payload = {}, options = {}) { this.flightRecorder?.record?.(event, payload, options); return this; }

  fingerprint(id) {
    if (!id) return null;
    if (typeof this.crypto.fingerprint === 'function') return this.crypto.fingerprint(id, 'session-id', 16);
    return createHmac('sha256', this.crypto.primary.sig).update(String(id)).digest('base64url').slice(0, 16);
  }

  cookieContext(context = {}) {
    return {
      secure: context.secure === true,
      request: context.request || context.req || null,
      options: context.cookieOptions || context.options || undefined,
    };
  }
  cookieIdentity(context = {}, overrides = {}) {
    return this.cookieResolver.identity({ ...this.cookieContext(context), options: overrides });
  }
  cookieCandidates(context = {}) { return this.cookieResolver.candidateNames(this.cookieContext(context)); }

  _tokenAudience(context = {}) {
    if (this.config.token.bindCookieName === false) return this.audience;
    return `${this.audience}|cookie:${this.cookieIdentity(context).name}`;
  }
  _acceptedAudiences(context = {}) {
    const values = new Set([this.audience, this._tokenAudience(context)]);
    for (const alias of this.config.token.acceptedAudiences || []) values.add(String(alias));
    return values;
  }

  async getSession(cookieHeader, context = {}) {
    const started = monotonicNow();
    let selected = null;
    try {
      selected = this.cookieResolver.read(cookieHeader || '', this.cookieContext(context));
      if (selected.rejected === 'too_large') {
        this.metrics?.inc('cookie_rejected_total', 1, { reason: 'header_too_large' });
        return this._emptyLoad(true, { malformedCookie: true, invalidToken: true });
      }
      if (!selected.hadCookie || !selected.value) {
        this.metrics?.inc('load_total', 1, { outcome: 'none' });
        return this._emptyLoad(false);
      }
      if (Buffer.byteLength(selected.value) > Number(this.config.token.maxBytes || 64 * 1024)) {
        this.metrics?.inc('load_total', 1, { outcome: 'token_too_large' });
        return this._emptyLoad(true, { cookieNameUsed: selected.name, invalidToken: true });
      }

      const decrypted = this.crypto.decrypt(selected.value, {
        now: this.now(),
        clockSkewMs: this.config.token.clockSkewMs,
        rejectExpired: this.config.token.rejectExpired !== false,
        maxTokenBytes: this.config.token.maxBytes,
      });
      if (decrypted.data == null) {
        this.metrics?.inc('decrypt_failed_total', 1, { reason: decrypted.reason || 'invalid' });
        dispatch(this.events, 'session:decrypt_failed', {
          cookieName: selected.name,
          reason: decrypted.reason || 'invalid',
        });
        return this._emptyLoad(true, {
          cookieNameUsed: selected.name,
          invalidToken: true,
          tokenError: decrypted.reason || 'invalid',
          expired: decrypted.expired === true,
        });
      }

      const expectedPurpose = this.store ? 'stateful' : 'stateless';
      if (decrypted.version === 3) {
        if (decrypted.purpose !== expectedPurpose) {
          throw new SessionTokenPurposeError('Session token purpose does not match the configured session driver.', {
            details: { expected: expectedPurpose, actual: decrypted.purpose },
          });
        }
        if (!this._acceptedAudiences(context).has(String(decrypted.audience))) {
          throw new SessionTokenAudienceError({ details: { actual: decrypted.audience } });
        }
      }

      const parsed = this._parseTokenPayload(decrypted.data, decrypted);
      const canonical = this.cookieIdentity(context).name;
      const shouldRekey = decrypted.rekey
        || decrypted.legacy
        || Number(decrypted.version || parsed.version || 1) < Number(this.config.token.writeVersion)
        || selected.shouldMigrate
        || selected.name !== canonical
        || (decrypted.version === 3 && decrypted.audience !== this._tokenAudience(context));

      if (this.store) {
        if (parsed.type !== 'id' || !parsed.id) {
          this.metrics?.inc('load_total', 1, { outcome: 'bad_id' });
          return this._emptyLoad(true, { cookieNameUsed: selected.name, invalidToken: true });
        }
        const rawRecord = await this._withDeadline(
          () => typeof this.store.getWithMeta === 'function'
            ? this.store.getWithMeta(parsed.id)
            : Promise.resolve(this.store.get(parsed.id)).then((value) => normalizeRecord(value)),
          this.config.commit.loadDeadlineMs,
          'load',
          SessionLoadError,
        );
        const record = rawRecord ? extractLegacyInternal(rawRecord) : null;
        if (!record || this._recordExpired(record)) {
          if (record) void this.destroy(parsed.id, { broadcast: false, reason: 'expired' }).catch(() => {});
          this.metrics?.inc('load_total', 1, { outcome: 'miss' });
          return this._emptyLoad(true, { cookieNameUsed: selected.name, staleId: parsed.id });
        }
        const revocation = await this.revocation.check(record.meta || {}, {
          failClosed: this.config.revocation.failClosed,
        });
        if (!revocation.ok) {
          await this.destroy(parsed.id, { broadcast: false, reason: 'revoked' });
          this.metrics?.inc('load_total', 1, { outcome: 'revoked' });
          return this._emptyLoad(true, { cookieNameUsed: selected.name, revoked: true });
        }
        const prepared = this.serializer.prepare(record.data || Object.create(null), { hash: false });
        this.metrics?.inc('load_total', 1, { outcome: 'hit' });
        this.metrics?.observe('load_duration_ms', monotonicNow() - started, { driver: this.store.name || 'store' });
        this.record('session:loaded', { id: this.fingerprint(parsed.id), version: record.version, driver: this.store.name || 'store' });
        dispatch(this.events, 'session:loaded', {
          id: this.fingerprint(parsed.id),
          version: record.version,
          keyId: decrypted.kid,
          legacy: decrypted.legacy,
        });
        return {
          session: prepared.data,
          id: parsed.id,
          version: record.version ?? null,
          shouldRekey,
          hadCookie: true,
          meta: record.meta || Object.create(null),
          internal: record.internal || Object.create(null),
          createdAt: record.createdAt,
          absoluteExpiresAt: record.absoluteExpiresAt,
          expiresAt: record.expiresAt,
          cookieNameUsed: selected.name,
          token: parsed,
        };
      }

      if (parsed.type !== 'data' || !isPlainObject(parsed.data)) {
        this.metrics?.inc('load_total', 1, { outcome: 'bad_stateless' });
        return this._emptyLoad(true, { cookieNameUsed: selected.name, invalidToken: true });
      }
      const tokenMeta = parsed.meta || Object.create(null);
      const revocation = await this.revocation.check(tokenMeta, { failClosed: this.config.revocation.failClosed });
      if (!revocation.ok) {
        this.metrics?.inc('load_total', 1, { outcome: 'revoked' });
        return this._emptyLoad(true, { cookieNameUsed: selected.name, revoked: true });
      }
      const prepared = this.serializer.prepare(parsed.data, { hash: false });
      this.metrics?.inc('load_total', 1, { outcome: 'stateless' });
      this.metrics?.observe('load_duration_ms', monotonicNow() - started, { driver: 'stateless' });
      return {
        session: prepared.data,
        id: null,
        version: null,
        shouldRekey,
        hadCookie: true,
        meta: tokenMeta,
        internal: parsed.internal || Object.create(null),
        createdAt: parsed.issuedAt,
        absoluteExpiresAt: parsed.absoluteExpiresAt || parsed.expiresAt,
        expiresAt: parsed.expiresAt,
        cookieNameUsed: selected.name,
        token: parsed,
      };
    } catch (error) {
      this.metrics?.inc('load_total', 1, { outcome: 'error' });
      if (error instanceof SessionTokenExpiredError
        || error instanceof SessionTokenAudienceError
        || error instanceof SessionTokenPurposeError) {
        return this._emptyLoad(true, {
          cookieNameUsed: selected?.name,
          invalidToken: true,
          tokenError: error.code,
        });
      }
      throw error instanceof SessionLoadError
        ? error
        : new SessionLoadError('Session load failed.', { cause: error, store: this.store?.name });
    }
  }

  _emptyLoad(hadCookie, extra = {}) {
    return {
      session: null,
      id: null,
      version: null,
      shouldRekey: false,
      hadCookie,
      meta: Object.create(null),
      internal: Object.create(null),
      ...extra,
    };
  }

  _parseTokenPayload(data, decrypted = {}) {
    const envelope = decrypted.envelope || {};
    if (isPlainObject(data) && Number(data.v) === 3) {
      if (data.t === 'id') {
        return {
          version: 3,
          type: 'id',
          id: String(data.i || ''),
          meta: data.m || {},
          internal: data.x || {},
          issuedAt: Number(envelope.iat) || 0,
          expiresAt: Number(envelope.exp) || 0,
          absoluteExpiresAt: Number(data.ae) || 0,
        };
      }
      if (data.t === 'data') {
        return {
          version: 3,
          type: 'data',
          data: data.d,
          meta: data.m || {},
          internal: data.x || {},
          issuedAt: Number(envelope.iat) || 0,
          expiresAt: Number(envelope.exp) || 0,
          absoluteExpiresAt: Number(data.ae) || 0,
        };
      }
      throw new SessionTokenPurposeError('Session token type is invalid.');
    }
    if (isPlainObject(data) && (Number(data.v) === 1 || Number(data.v) === 2) && (data.t === 'id' || data.t === 'data')) {
      return data.t === 'id'
        ? { version: Number(data.v), type: 'id', id: String(data.i || ''), meta: data.m || {}, internal: data.x || {} }
        : { version: Number(data.v), type: 'data', data: data.d, meta: data.m || {}, internal: data.x || {} };
    }
    if (typeof data === 'string') return { version: 1, type: 'id', id: data, meta: {}, internal: {} };
    if (isPlainObject(data)) return { version: 1, type: 'data', data, meta: {}, internal: {} };
    throw new SessionTokenPurposeError('Session token payload is invalid.');
  }

  _recordExpired(record) {
    const now = this.now();
    return !!(
      (record.expiresAt && Number(record.expiresAt) <= now)
      || (record.absoluteExpiresAt && Number(record.absoluteExpiresAt) <= now)
    );
  }

  tokenForStateful(id, meta = {}, context = {}) {
    const now = this.now();
    const absoluteExpiresAt = Number(meta.absoluteExpiresAt) || 0;
    const expiresAt = this._tokenExpiry(now, absoluteExpiresAt);
    const version = Number(this.config.token.writeVersion) || 2;
    const payload = {
      v: version,
      t: 'id',
      i: String(id),
      m: this._tokenMeta(meta),
    };
    if (version >= 3 && absoluteExpiresAt) payload.ae = absoluteExpiresAt;
    const token = this.crypto.encrypt(payload, version >= 3 ? {
      version: 3,
      purpose: 'stateful',
      audience: this._tokenAudience(context),
      now,
      expiresAt,
    } : { version: 2 });
    return this._assertTokenSize(token);
  }

  tokenForStateless(sessionData, meta = {}, context = {}) {
    const prepared = meta.prepared || this.serializer.prepare(sessionData || Object.create(null), { hash: false });
    const now = this.now();
    const absoluteExpiresAt = Number(meta.absoluteExpiresAt) || 0;
    const expiresAt = this._tokenExpiry(now, absoluteExpiresAt);
    const version = Number(this.config.token.writeVersion) || 2;
    const payload = {
      v: version,
      t: 'data',
      d: prepared.data,
      m: this._tokenMeta(meta),
    };
    if (meta.internal && Object.keys(meta.internal).length) payload.x = meta.internal;
    if (version >= 3 && absoluteExpiresAt) payload.ae = absoluteExpiresAt;
    const token = this.crypto.encrypt(payload, version >= 3 ? {
      version: 3,
      purpose: 'stateless',
      audience: this._tokenAudience(context),
      now,
      expiresAt,
    } : { version: 2 });
    return this._assertTokenSize(token);
  }

  _tokenExpiry(now, absoluteExpiresAt) {
    const idle = this._ttlMs ? now + this._ttlMs : 0;
    const absolute = Number(absoluteExpiresAt) || (this._absoluteTtlMs ? now + this._absoluteTtlMs : 0);
    if (idle && absolute) return Math.min(idle, absolute);
    return idle || absolute || 0;
  }

  _tokenMeta(meta = {}) {
    const output = Object.create(null);
    for (const key of [
      'userId', 'tenantId', 'userEpoch', 'tenantEpoch', 'createdAt',
      'absoluteExpiresAt', 'deviceId', 'authLevel',
    ]) {
      if (meta[key] != null) output[key] = meta[key];
    }
    if (meta.revocation && typeof meta.revocation === 'object') output.revocation = { ...meta.revocation };
    return output;
  }

  _assertTokenSize(token) {
    const bytes = Buffer.byteLength(token);
    const maxBytes = Number(this.config.token.maxBytes) || 64 * 1024;
    if (bytes > maxBytes) {
      throw new SessionRecordCorruptionError(
        `Encrypted session token exceeds token.maxBytes (${bytes} > ${maxBytes}).`,
        { code: 'SESSION_TOKEN_TOO_LARGE', details: { bytes, maxBytes } },
      );
    }
    return token;
  }

  cookieHeaderForToken(token, cookieOverrides = null, context = {}) {
    const secure = cookieOverrides?.secure ?? context.secure;
    const options = { ...(cookieOverrides || {}) };
    if (options.maxAge == null && this._ttlMs) options.maxAge = Math.ceil(this._ttlMs / 1000);
    return this.cookieResolver.serialize(token, { ...this.cookieContext(context), secure: secure === true }, options);
  }

  clearCookieHeader(cookieOverrides = null, context = {}) {
    const secure = cookieOverrides?.secure ?? context.secure;
    return this.cookieResolver.clear({ ...this.cookieContext(context), secure: secure === true }, cookieOverrides || {});
  }

  clearCookieHeaders(cookieOverrides = null, context = {}) {
    const secure = cookieOverrides?.secure ?? context.secure;
    return this.cookieResolver.clearAll({ ...this.cookieContext(context), secure: secure === true }, cookieOverrides || {});
  }

  prepareSession(data) { return this.serializer.prepare(data || Object.create(null)); }

  async saveSession(id, data, ttlMs = this._ttlMs, options = {}) {
    if (!this.store || !id) return { ok: true, stateless: true };
    const prepared = options.prepared || this.serializer.prepare(data || Object.create(null));
    const now = this.now();
    const createdAt = Number(options.createdAt) || now;
    const absoluteExpiresAt = Number(options.absoluteExpiresAt)
      || (this._absoluteTtlMs ? createdAt + this._absoluteTtlMs : null);
    const meta = await this.revocation.stamp({ ...(options.meta || {}), createdAt, absoluteExpiresAt });
    const storeOptions = {
      ...options,
      meta,
      internal: options.internal || Object.create(null),
      absoluteExpiresAt,
      createdAt,
      throwOnConflict: false,
    };

    let result;
    // Conflict-aware stores must also create atomically. A missing baseline is
    // version zero, so parallel first writes cannot both report success.
    const expectedVersion = options.expectedVersion == null
      ? 0
      : Number(options.expectedVersion);
    const shouldCas = this.conflict !== 'last-write-wins';
    const timeoutMs = options.timeoutMs ?? this.config.commit.deadlineMs;

    result = await this._withDeadline(async () => {
      if (shouldCas && this.storeCapabilities.atomicCompareAndSwap && typeof this.store.compareAndSwap === 'function') {
        return this.store.compareAndSwap(id, prepared.data, ttlMs, expectedVersion, storeOptions);
      }
      if (shouldCas && this.strictCapabilities) {
        throw new SessionCommitError('Configured store cannot satisfy the selected conflict policy.', {
          code: 'SESSION_STORE_CAS_UNAVAILABLE',
          store: this.store.name,
        });
      }
      const written = await this.store.set(id, prepared.data, ttlMs, { ...storeOptions, allowDegraded: shouldCas });
      return shouldCas ? { ...written, degraded: true, atomic: false } : written;
    }, timeoutMs, 'save', SessionCommitError);

    if (result?.conflict) {
      this.metrics?.inc('conflict_total');
      dispatch(this.events, 'session:conflict', {
        id: this.fingerprint(id),
        expectedVersion,
        actualVersion: result.actualVersion,
      });
      if (this.conflict === 'merge') {
        result = await this._mergeConflict(
          id,
          prepared.data,
          ttlMs,
          storeOptions,
          result,
          options.operations || [],
        );
      } else if (this.conflict === 'reject') {
        throw new SessionConflictError(id, expectedVersion, result.actualVersion, { store: this.store.name });
      }
    }

    const expiresAt = ttlMs ? now + Number(ttlMs) : null;
    await this.registry?.touch?.(id, { ...meta, expiresAt });
    this.metrics?.inc('save_total', 1, { driver: this.store.name || 'store' });
    this.metrics?.observe('session_bytes', prepared.bytes, { mode: 'stateful' });
    this.record('session:saved', { id: this.fingerprint(id), version: result?.version ?? null, bytes: prepared.bytes });
    dispatch(this.events, 'session:saved', {
      id: this.fingerprint(id),
      version: result?.version ?? null,
      bytes: prepared.bytes,
    });
    return {
      ...(result || { ok: true }),
      meta,
      prepared,
      createdAt,
      absoluteExpiresAt,
      expiresAt,
    };
  }

  async _mergeConflict(id, incoming, ttlMs, storeOptions, conflict, operations) {
    if (!this.storeCapabilities.atomicCompareAndSwap || typeof this.store.compareAndSwap !== 'function') {
      throw new SessionCommitError('Merge conflict resolution requires atomic compare-and-swap.', {
        code: 'SESSION_STORE_CAS_UNAVAILABLE',
        store: this.store?.name,
      });
    }
    const retries = Number(this.config.concurrency.mergeRetries) || 0;
    let actualVersion = conflict.actualVersion;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const current = await this.store.getWithMeta(id);
      if (!current) {
        const created = await this.store.compareAndSwap(id, incoming, ttlMs, 0, storeOptions);
        if (!created.conflict) return created;
        actualVersion = created.actualVersion;
        continue;
      }
      const merged = applyOperations(current.data || Object.create(null), incoming, operations);
      const result = await this.store.compareAndSwap(id, merged, ttlMs, current.version, storeOptions);
      if (!result.conflict) {
        this.metrics?.inc('conflict_merged_total');
        return { ...result, merged: true };
      }
      actualVersion = result.actualVersion;
    }
    throw new SessionConflictError(id, storeOptions.expectedVersion, actualVersion, { store: this.store.name });
  }

  async touchSession(id, ttlMs = this._ttlMs, meta = {}) {
    if (!this.store || !id) return false;
    const now = this.now();
    const last = this._lastTouches.get(id) || 0;
    if (this._touchIntervalMs > 0 && now - last < this._touchIntervalMs) {
      this.metrics?.inc('touch_suppressed_total');
      return true;
    }
    const result = await this._withDeadline(
      () => this.store.touch?.(id, ttlMs),
      this.config.commit.deadlineMs,
      'touch',
      SessionCommitError,
    );
    if (result !== false) this._lastTouches.set(id, now);
    await this.registry?.touch?.(id, { ...meta, expiresAt: ttlMs ? now + ttlMs : null });
    this.metrics?.inc('touch_total', 1, { outcome: result === false ? 'miss' : 'ok' });
    return result !== false;
  }

  runCommit(callback, meta = {}) { return this.commitQueue.run(callback, meta); }
  scheduleCommit(callback, meta = {}) { return this.commitQueue.submit(callback, meta); }

  withSessionLock(id, callback, options = {}) {
    if (typeof this.store?.withLock === 'function') return this.store.withLock(id, callback, options);
    return this.lock.run(id || 'stateless', callback, options);
  }

  setInvalidationBus(bus, options = {}) {
    if (this._invalidationOff) { try { this._invalidationOff(); } catch {} }
    this._invalidationOff = null;
    this._invalidationBus = bus || null;
    this.ownsInvalidationBus = options.owned === true;
    if (!bus) return this;

    const handler = async (event) => {
      const sessionId = event?.sessionId || event?.sid || event?.id;
      const userId = event?.userId || event?.user_id;
      const tenantId = event?.tenantId || event?.tenant_id;
      try {
        if (sessionId) {
          await this.destroy(sessionId, { broadcast: false, reason: event?.reason || event?.event || 'remote' });
          return;
        }
        if (userId) {
          await this.destroyUserSessions(userId, {
            broadcast: false,
            incrementEpoch: false,
            reason: event?.reason || 'remote_user',
          });
        }
        if (tenantId) {
          await this.destroyTenantSessions(tenantId, {
            broadcast: false,
            incrementEpoch: false,
            reason: event?.reason || 'remote_tenant',
          });
        }
      } catch (error) {
        this.logger.error?.('[session] remote invalidation failed', error);
      }
    };

    if (typeof bus.on === 'function') {
      bus.on('invalidate', handler);
      this._invalidationOff = () => {
        bus.off?.('invalidate', handler);
        bus.removeListener?.('invalidate', handler);
      };
    } else if (typeof bus.onInvalidate === 'function') {
      this._invalidationOff = bus.onInvalidate(handler);
    }
    return this;
  }

  async _publishInvalidation(id, reason, meta = {}) {
    const bus = this._invalidationBus;
    if (!bus || !id) return false;
    try {
      if (typeof bus.invalidate === 'function') return await bus.invalidate(id, reason, meta);
      if (typeof bus.publishInvalidate === 'function') return await bus.publishInvalidate(id, reason, meta);
    } catch (error) {
      this.logger.error?.('[session] invalidation publish failed', error);
    }
    return false;
  }

  async destroy(id, options = {}) {
    const { broadcast = true, reason = 'destroy', meta = {} } = options;
    if (this.store && id) {
      await this._withDeadline(
        () => this.store.destroy(id),
        this.config.commit.deadlineMs,
        'destroy',
        SessionCommitError,
      );
    }
    await this.registry?.forget?.(id);
    this._lastTouches.delete(id);
    this.metrics?.inc('destroy_total', 1, { reason });
    this.record('session:destroyed', { id: this.fingerprint(id), reason });
    dispatch(this.events, 'session:destroyed', { id: this.fingerprint(id), reason });
    if (broadcast) await this._publishInvalidation(id, reason, meta);
    return true;
  }

  async regenerate(oldId, data, options = {}) {
    if (!this.store) return { id: null, stateless: true };
    const id = this.newId();
    const prepared = options.prepared || this.serializer.prepare(data || Object.create(null));
    const now = this.now();
    const createdAt = Number(options.createdAt) || now;
    const absoluteExpiresAt = Number(options.absoluteExpiresAt)
      || (this._absoluteTtlMs ? createdAt + this._absoluteTtlMs : null);
    const meta = await this.revocation.stamp({ ...(options.meta || {}), createdAt, absoluteExpiresAt });
    let result;

    if (typeof this.store.rotate === 'function' && this.storeCapabilities.atomicRotate) {
      result = await this._withDeadline(
        () => this.store.rotate(oldId, id, prepared.data, this._ttlMs, {
          ...options,
          expectedVersion: options.expectedVersion,
          meta,
          internal: options.internal,
          createdAt,
          absoluteExpiresAt,
        }),
        this.config.commit.deadlineMs,
        'rotate',
        SessionCommitError,
      );
      if (result?.conflict) {
        throw new SessionConflictError(oldId, options.expectedVersion, result.actualVersion, { store: this.store.name });
      }
      await this.registry?.forget?.(oldId);
      await this.registry?.touch?.(id, { ...meta, expiresAt: this._ttlMs ? now + this._ttlMs : null });
    } else {
      // Availability-safe rotation: persist the replacement before revoking the old ID.
      result = await this.saveSession(id, prepared.data, this._ttlMs, {
        ...options,
        expectedVersion: this.storeCapabilities.atomicCompareAndSwap ? 0 : undefined,
        prepared,
        meta,
        createdAt,
        absoluteExpiresAt,
      });
      if (oldId && oldId !== id) {
        await this.destroy(oldId, {
          broadcast: options.broadcast !== false,
          reason: 'regenerate',
          meta,
        });
      }
    }

    if (oldId && oldId !== id && options.broadcast !== false && this.storeCapabilities.atomicRotate) {
      await this._publishInvalidation(oldId, 'regenerate', meta);
    }
    this.metrics?.inc('regenerate_total');
    this.record('session:regenerated', { oldId: this.fingerprint(oldId), id: this.fingerprint(id) });
    dispatch(this.events, 'session:regenerated', {
      oldId: this.fingerprint(oldId),
      id: this.fingerprint(id),
    });
    return {
      id,
      version: result?.version ?? 1,
      meta: result?.meta || meta,
      createdAt,
      absoluteExpiresAt,
    };
  }

  async destroyUserSessions(userId, options = {}) {
    const {
      except = null,
      broadcast = true,
      reason = 'destroy_user_sessions',
      incrementEpoch = true,
    } = options;
    const epoch = incrementEpoch ? await this.revocation.revokeUser(userId) : null;
    const ids = await this.registry?.sessionsForUser?.(userId) || [];
    const targets = ids.filter((id) => !except || id !== except);
    const count = this.store?.destroyMany
      ? await this.runCommit(() => this.store.destroyMany(targets), { kind: 'destroyMany', essential: true })
      : await destroySequential(this, targets, reason, { userId });
    if (typeof this.registry?.forgetMany === 'function') await this.registry.forgetMany(targets);
    else for (const id of targets) await this.registry?.forget?.(id);
    if (broadcast && this._invalidationBus?.publishUserInvalidation) {
      await this._invalidationBus.publishUserInvalidation(userId, reason, { epoch });
    }
    return Number(count) || targets.length;
  }

  async destroyTenantSessions(tenantId, options = {}) {
    const {
      broadcast = true,
      reason = 'destroy_tenant_sessions',
      incrementEpoch = true,
    } = options;
    const epoch = incrementEpoch ? await this.revocation.revokeTenant(tenantId) : null;
    const ids = await this.registry?.sessionsForTenant?.(tenantId) || [];
    const count = this.store?.destroyMany
      ? await this.runCommit(() => this.store.destroyMany(ids), { kind: 'destroyMany', essential: true })
      : await destroySequential(this, ids, reason, { tenantId });
    if (typeof this.registry?.forgetMany === 'function') await this.registry.forgetMany(ids);
    else for (const id of ids) await this.registry?.forget?.(id);
    if (broadcast && this._invalidationBus?.publishTenantInvalidation) {
      await this._invalidationBus.publishTenantInvalidation(tenantId, reason, { epoch });
    }
    return Number(count) || ids.length;
  }

  async health() {
    const [store, registry, revocation, invalidation] = await Promise.all([
      storeHealth(this.store),
      this.registry?.health ? this.registry.health() : null,
      this.revocation?.health ? this.revocation.health() : null,
      this._invalidationBus?.health ? this._invalidationBus.health() : null,
    ]);
    const ok = !!store.ok
      && (registry?.ok !== false)
      && (revocation?.ok !== false || !this.config.revocation.failClosed)
      && (invalidation?.ok !== false || !this.config.invalidation.required);
    return {
      ok,
      ready: ok && !this._closed,
      live: !this._closed,
      cookieName: this.cookieName,
      baseCookieName: this.baseCookieName,
      stateful: !!this.store,
      profile: this.config.profile,
      store,
      registry,
      revocation,
      invalidation,
      commitQueue: this.commitQueue.stats(),
    };
  }

  stats() {
    return {
      ttlMs: this._ttlMs,
      absoluteTtlMs: this._absoluteTtlMs,
      touchIntervalMs: this._touchIntervalMs,
      cookieName: this.cookieName,
      stateful: !!this.store,
      profile: this.config.profile,
      capabilities: this.storeCapabilities,
      store: this.store?.stats?.() || null,
      registry: this.registry?.stats?.() || null,
      revocation: this.revocation?.stats?.() || null,
      invalidation: this._invalidationBus?.stats?.() || this._invalidationBus?.snapshot?.() || null,
      commitQueue: this.commitQueue.stats(),
      locks: this.lock.stats?.() || null,
      metrics: this.metrics?.snapshot?.() || null,
    };
  }

  diagnostics() {
    return {
      configuration: redactConfiguration(this.config),
      stats: this.stats(),
      secrets: this.secretDiagnostics({ production: this.config.production, strict: this.config.profile === 'strict' }),
    };
  }

  prometheus(prefix = this.config.observability?.prefix || 'rawnode_session') {
    return this.metrics?.prometheus?.(prefix) || '';
  }

  async _withDeadline(callback, timeoutMs, operation, ErrorClass = SessionCommitError) {
    const deadline = Number(timeoutMs) || 0;
    if (!deadline) return callback();
    let timer;
    try {
      return await Promise.race([
        Promise.resolve().then(callback),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new ErrorClass(
            `Session ${operation} timed out after ${deadline}ms.`,
            { code: 'SESSION_OPERATION_TIMEOUT', operation, retryable: true, store: this.store?.name },
          )), deadline);
          timer.unref?.();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async close() {
    if (this._closed) return true;
    this._closed = true;
    if (this._invalidationOff) { try { this._invalidationOff(); } catch {} }
    this._invalidationOff = null;
    const drained = this.ownsCommitQueue
      ? await this.commitQueue.close({ timeoutMs: this.config.commit.drainTimeoutMs })
      : await this.commitQueue.drain({ timeoutMs: this.config.commit.drainTimeoutMs });
    if (this.ownsInvalidationBus) await (this._invalidationBus?.close?.() || this._invalidationBus?.stop?.());
    if (this.ownsRegistry) await this.registry?.close?.();
    if (this.ownsRevocation) await this.revocation?.close?.();
    if (this.ownsStore) await this.store?.close?.();
    this._lastTouches.clear();
    if (this.ownsFlightRecorder) this.flightRecorder?.clear?.();
    return drained;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

function applyOperations(current, incoming, operations = []) {
  if (!operations.length || operations.some((operation) => operation.path === '*' || operation.type === 'manual')) {
    return { ...structuredCloneSafe(current), ...structuredCloneSafe(incoming) };
  }
  const output = structuredCloneSafe(current);
  for (const operation of operations) {
    if (operation.type === 'delete') deletePath(output, operation.path);
    else setPath(output, operation.path, structuredCloneSafe(getPath(incoming, operation.path)));
  }
  return output;
}
function pathParts(path) { return String(path || '').replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean); }
function getPath(value, path) { let cursor = value; for (const part of pathParts(path)) cursor = cursor == null ? undefined : cursor[part]; return cursor; }
function setPath(value, path, next) {
  const parts = pathParts(path);
  if (!parts.length) return;
  let cursor = value;
  for (let index = 0; index < parts.length - 1; index++) {
    const key = parts[index];
    if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = /^\d+$/.test(parts[index + 1]) ? [] : Object.create(null);
    cursor = cursor[key];
  }
  cursor[parts.at(-1)] = next;
}
function deletePath(value, path) {
  const parts = pathParts(path);
  let cursor = value;
  for (let index = 0; index < parts.length - 1; index++) {
    cursor = cursor?.[parts[index]];
    if (!cursor) return;
  }
  if (cursor) delete cursor[parts.at(-1)];
}
function structuredCloneSafe(value) {
  if (value === undefined) return undefined;
  try { return structuredClone(value); }
  catch { try { return JSON.parse(JSON.stringify(value)); } catch { return value; } }
}
async function destroySequential(manager, ids, reason, meta) {
  let count = 0;
  for (const id of ids) {
    await manager.destroy(id, { broadcast: false, reason, meta });
    count++;
  }
  return count;
}
function finitePositiveOrZero(value, fallback = 0) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) && number >= 0 ? Math.trunc(number) : Math.max(0, Number(fallback) || 0);
}
function monotonicNow() {
  return globalThis.performance && typeof globalThis.performance.now === 'function'
    ? globalThis.performance.now()
    : Date.now();
}
function redactConfiguration(config) {
  const copy = structuredCloneSafe(config) || {};
  for (const key of ['secret', 'secrets', 'keys', 'keyRing']) if (key in copy) copy[key] = '[redacted]';
  if (copy.encryption) copy.encryption = { ...copy.encryption, secret: copy.encryption.secret ? '[redacted]' : undefined, keys: copy.encryption.keys ? '[redacted]' : undefined };
  return copy;
}

export default SessionManager;
