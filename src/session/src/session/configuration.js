'use strict';

// src/session/configuration.js
// Immutable, compatibility-aware session configuration with fail-fast validation.

import { SessionConfigurationError } from './errors.js';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const PROFILES = new Set(['compat', 'enterprise', 'production', 'strict', 'stateless', 'test']);
const WRITE_MODES = new Set(['afterEnd', 'beforeEnd']);
const CONFLICT_MODES = new Set(['last-write-wins', 'reject', 'merge']);
const LATE_MUTATION = new Set(['warn', 'reject', 'persist']);
const OVERFLOW = new Set(['reject', 'drop-touch', 'drop-oldest']);

function plain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function cloneConfigurationValue(value) {
  if (Array.isArray(value)) return value.map(cloneConfigurationValue);
  if (!plain(value)) return value;
  const output = {};
  for (const [key, child] of Object.entries(value)) output[key] = cloneConfigurationValue(child);
  return output;
}

function merge(base, overlay) {
  const output = plain(base) ? cloneConfigurationValue(base) : {};
  for (const [key, value] of Object.entries(plain(overlay) ? overlay : {})) {
    output[key] = plain(value) && plain(output[key])
      ? merge(output[key], value)
      : cloneConfigurationValue(value);
  }
  return output;
}

function freeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  if (!Array.isArray(value) && !plain(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) freeze(child, seen);
  return Object.freeze(value);
}

function number(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const normalized = Number(value);
  return Number.isFinite(normalized) && normalized >= min && normalized <= max ? Math.trunc(normalized) : fallback;
}

function boolean(value, fallback) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function list(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  return (Array.isArray(value) ? value : String(value).split(','))
    .map((entry) => String(entry).trim())
    .filter(Boolean);
}

const BASE = Object.freeze({
  profile: 'compat',
  production: false,
  failFast: false,
  driver: 'native',
  ttlMs: 7 * 24 * 60 * 60 * 1_000,
  idleTtlMs: null,
  absoluteTtlMs: null,
  touchIntervalMs: 60_000,
  cookieName: 'sid',
  cookieAliases: Object.freeze([]),
  cookieOptions: Object.freeze({
    profile: 'spa',
    path: '/',
    httpOnly: true,
    secure: 'auto',
    sameSite: 'Lax',
    priority: 'High',
    prefixPolicy: 'none',
  }),
  cookieParser: Object.freeze({ maxBytes: 16 * 1024, maxPairs: 256, duplicate: 'last' }),
  rolling: false,
  resave: false,
  saveUninitialized: false,
  destroyEmpty: true,
  keepCsrfWhenEmpty: true,
  writeMode: 'afterEnd',
  commitOnClose: true,
  trustProxy: false,
  conflict: 'last-write-wins',
  token: Object.freeze({
    writeVersion: 2,
    audience: 'rawnode',
    namespace: 'default',
    acceptedAudiences: Object.freeze([]),
    maxBytes: 64 * 1024,
    clockSkewMs: 30_000,
    bindCookieName: true,
    rejectExpired: true,
  }),
  record: Object.freeze({ formatVersion: 3, internalStorage: 'inline' }),
  serializer: Object.freeze({
    maxDepth: 24,
    maxKeys: 4096,
    maxArrayItems: 100_000,
    maxNodes: 200_000,
    maxWorkUnits: 500_000,
    maxKeyBytes: 1024,
    maxValueBytes: 64 * 1024,
    maxSessionBytes: 256 * 1024,
    mode: 'strip',
    getterPolicy: 'skip',
    toJSONPolicy: 'allow',
  }),
  maxCookieSize: 3800,
  strictCookieSize: false,
  commit: Object.freeze({
    deadlineMs: 10_000,
    loadDeadlineMs: 5_000,
    maxPasses: 3,
    maxInFlight: 1024,
    maxQueued: 10_000,
    maxQueuedBytes: 64 * 1024 * 1024,
    overflow: 'drop-touch',
    lateMutation: 'warn',
    securitySensitiveBeforeEnd: true,
    drainTimeoutMs: 15_000,
  }),
  concurrency: Object.freeze({
    lock: false,
    lockTimeoutMs: 5_000,
    lockTtlMs: 15_000,
    mergeRetries: 2,
    maxLockKeys: 100_000,
  }),
  csrf: Object.freeze({
    field: '_token',
    headers: Object.freeze(['x-csrf-token', 'x-xsrf-token']),
    status: 419,
    masked: false,
    allowQuery: true,
    validateOrigin: false,
    validateFetchMetadata: false,
    trustedOrigins: Object.freeze([]),
  }),
  registry: Object.freeze({ driver: 'memory', name: 'memory-registry', pruneBudgetMs: 4, pruneMaxPerTick: 2000 }),
  revocation: Object.freeze({ enabled: false, driver: 'memory', cacheTtlMs: 5_000 }),
  invalidation: Object.freeze({
    enabled: false,
    channel: 'rawnode:sessions:invalidate',
    maxBytes: 64 * 1024,
    replayWindowMs: 5 * 60_000,
    dedupeEntries: 10_000,
    durable: false,
    required: false,
  }),
  observability: Object.freeze({ enabled: true, prefix: 'rawnode_session', historyLimit: 256, maxSeries: 1024, slowMs: 25 }),
  ownership: Object.freeze({ store: true, registry: true, invalidation: true, revocation: true }),
});

export const SESSION_PROFILES = Object.freeze({
  compat: BASE,
  enterprise: freeze(merge(BASE, {
    profile: 'enterprise',
    token: { writeVersion: 3 },
    record: { internalStorage: 'sidecar' },
    conflict: 'reject',
    csrf: { masked: true, allowQuery: false, validateOrigin: true, validateFetchMetadata: true },
    invalidation: { enabled: false },
    revocation: { enabled: true },
    commit: { lateMutation: 'reject' },
  })),
  production: freeze(merge(BASE, {
    profile: 'production',
    production: true,
    failFast: true,
    token: { writeVersion: 3 },
    record: { internalStorage: 'sidecar' },
    conflict: 'reject',
    strictCookieSize: true,
    cookieOptions: { secure: 'auto', sameSite: 'Lax', prefixPolicy: 'auto' },
    serializer: { mode: 'reject', getterPolicy: 'reject', toJSONPolicy: 'reject' },
    csrf: { masked: true, allowQuery: false, validateOrigin: true, validateFetchMetadata: true },
    revocation: { enabled: true },
    commit: { lateMutation: 'reject', overflow: 'reject' },
  })),
  strict: freeze(merge(BASE, {
    profile: 'strict',
    production: true,
    failFast: true,
    token: { writeVersion: 3 },
    record: { internalStorage: 'sidecar' },
    conflict: 'reject',
    strictCookieSize: true,
    serializer: { mode: 'reject', getterPolicy: 'reject', toJSONPolicy: 'reject' },
    csrf: { masked: true, allowQuery: false, validateOrigin: true, validateFetchMetadata: true },
    revocation: { enabled: true },
    commit: { lateMutation: 'reject', overflow: 'reject' },
  })),
  stateless: freeze(merge(BASE, {
    profile: 'stateless',
    driver: 'stateless',
    token: { writeVersion: 3 },
    record: { internalStorage: 'sidecar' },
    maxCookieSize: 3800,
    strictCookieSize: true,
    csrf: { masked: true, allowQuery: false },
    commit: { lateMutation: 'reject' },
  })),
  test: freeze(merge(BASE, {
    profile: 'test',
    driver: 'memory',
    token: { writeVersion: 3, clockSkewMs: 0 },
    commit: { deadlineMs: 0, loadDeadlineMs: 0, lateMutation: 'reject' },
    registry: { driver: 'memory' },
    revocation: { enabled: false },
  })),
});

export class SessionConfiguration {
  constructor(options = {}) {
    const profile = String(options.profile || 'compat').trim().toLowerCase();
    if (!PROFILES.has(profile)) {
      throw new SessionConfigurationError(`Unsupported session profile '${profile}'.`, {
        code: 'SESSION_PROFILE_INVALID',
        details: { profile, supported: Array.from(PROFILES) },
      });
    }

    const preset = SESSION_PROFILES[profile] || SESSION_PROFILES.compat;
    const input = this._normalizeLegacy(options);
    const value = merge(preset, input);
    value.profile = profile;
    value.production = boolean(value.production, profile === 'production' || profile === 'strict');
    value.failFast = boolean(value.failFast, value.production);
    value.ttlMs = number(value.ttlMs ?? (value.ttlSeconds != null ? Number(value.ttlSeconds) * 1000 : undefined), preset.ttlMs, 0);
    value.idleTtlMs = value.idleTtlMs == null ? null : number(value.idleTtlMs, null, 1);
    value.absoluteTtlMs = value.absoluteTtlMs == null ? null : number(value.absoluteTtlMs, null, 1);
    value.touchIntervalMs = number(value.touchIntervalMs, preset.touchIntervalMs, 0);
    value.cookieAliases = list(value.cookieAliases, []);
    value.token.acceptedAudiences = list(value.token.acceptedAudiences, []);
    value.csrf.trustedOrigins = list(value.csrf.trustedOrigins, []);
    this._validate(value);
    this.value = freeze(value);
  }

  _normalizeLegacy(options) {
    const output = merge({}, options);
    if (output.cookie && !output.cookieOptions) output.cookieOptions = output.cookie;
    if (output.writeMode && !output.commit?.writeMode) output.commit = { ...(output.commit || {}), writeMode: output.writeMode };
    if (output.commitOnClose != null) output.commit = { ...(output.commit || {}), commitOnClose: output.commitOnClose };
    if (output.metrics === false) output.observability = false;
    else if (plain(output.metrics) && !output.observability) output.observability = output.metrics;
    if (output.ttlSeconds != null && output.ttlMs == null) output.ttlMs = Number(output.ttlSeconds) * 1000;
    if (output.writeMode == null && output.commit?.writeMode) output.writeMode = output.commit.writeMode;
    if (output.commitOnClose == null && output.commit?.commitOnClose != null) output.commitOnClose = output.commit.commitOnClose;
    return output;
  }

  _validate(value) {
    const writeMode = value.writeMode || value.commit?.writeMode || 'afterEnd';
    if (!WRITE_MODES.has(writeMode)) throw new SessionConfigurationError(`Invalid session writeMode '${writeMode}'.`, { code: 'SESSION_WRITE_MODE_INVALID' });
    value.writeMode = writeMode;
    value.commit.writeMode = writeMode;

    value.commitOnClose = boolean(value.commitOnClose ?? value.commit.commitOnClose, true);
    value.commit.commitOnClose = value.commitOnClose;

    if (!CONFLICT_MODES.has(value.conflict)) throw new SessionConfigurationError(`Invalid session conflict mode '${value.conflict}'.`, { code: 'SESSION_CONFLICT_MODE_INVALID' });
    if (![2, 3].includes(Number(value.token.writeVersion))) throw new SessionConfigurationError('session.token.writeVersion must be 2 or 3.', { code: 'SESSION_TOKEN_VERSION_INVALID' });
    if (!LATE_MUTATION.has(value.commit.lateMutation)) throw new SessionConfigurationError(`Invalid late-mutation policy '${value.commit.lateMutation}'.`, { code: 'SESSION_LATE_MUTATION_POLICY_INVALID' });
    if (!OVERFLOW.has(value.commit.overflow)) throw new SessionConfigurationError(`Invalid commit overflow policy '${value.commit.overflow}'.`, { code: 'SESSION_COMMIT_OVERFLOW_INVALID' });
    if (!['first', 'last', 'reject'].includes(value.cookieParser.duplicate)) throw new SessionConfigurationError('session.cookieParser.duplicate must be first, last, or reject.', { code: 'SESSION_COOKIE_DUPLICATE_POLICY_INVALID' });
    if (!['inline', 'sidecar'].includes(value.record.internalStorage)) throw new SessionConfigurationError('session.record.internalStorage must be inline or sidecar.', { code: 'SESSION_RECORD_INTERNAL_STORAGE_INVALID' });
    if (!['strip', 'reject'].includes(value.serializer.mode)) throw new SessionConfigurationError('session.serializer.mode must be strip or reject.', { code: 'SESSION_SERIALIZER_MODE_INVALID' });

    for (const [path, candidate, minimum] of [
      ['ttlMs', value.ttlMs, 0],
      ['serializer.maxDepth', value.serializer.maxDepth, 1],
      ['serializer.maxKeys', value.serializer.maxKeys, 1],
      ['serializer.maxArrayItems', value.serializer.maxArrayItems, 1],
      ['serializer.maxSessionBytes', value.serializer.maxSessionBytes, 1],
      ['token.maxBytes', value.token.maxBytes, 256],
      ['commit.maxInFlight', value.commit.maxInFlight, 1],
      ['commit.maxQueued', value.commit.maxQueued, 0],
      ['commit.maxQueuedBytes', value.commit.maxQueuedBytes, 1],
    ]) {
      if (!Number.isSafeInteger(Number(candidate)) || Number(candidate) < minimum) {
        throw new SessionConfigurationError(`${path} must be a safe integer >= ${minimum}.`, { code: 'SESSION_CONFIGURATION_RANGE', details: { path, value: candidate } });
      }
    }

    const sameSite = String(value.cookieOptions.sameSite || 'Lax').toLowerCase();
    if (!['lax', 'strict', 'none'].includes(sameSite)) throw new SessionConfigurationError('Session SameSite must be Lax, Strict, or None.', { code: 'SESSION_COOKIE_SAMESITE_INVALID' });
    if (sameSite === 'none' && value.cookieOptions.secure === false) throw new SessionConfigurationError('SameSite=None requires Secure cookies.', { code: 'SESSION_COOKIE_SAMESITE_SECURE' });
    if (value.cookieOptions.partitioned === true && value.cookieOptions.secure === false) throw new SessionConfigurationError('Partitioned cookies require Secure.', { code: 'SESSION_COOKIE_PARTITIONED_SECURE' });
  }

  get profile() { return this.value.profile; }
  get production() { return this.value.production === true; }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const part of String(path).split('.')) {
      if (cursor == null) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  has(path) {
    const marker = Symbol('session.configuration.missing');
    return this.get(path, marker) !== marker;
  }

  diagnostics() {
    return {
      profile: this.profile,
      production: this.production,
      driver: this.get('driver'),
      conflict: this.get('conflict'),
      tokenVersion: this.get('token.writeVersion'),
      recordFormatVersion: this.get('record.formatVersion'),
      writeMode: this.get('writeMode'),
      failFast: this.get('failFast') === true,
      frozen: Object.isFrozen(this.value),
    };
  }

  toJSON() { return this.value; }

  static normalize(options = {}) {
    return (options instanceof SessionConfiguration ? options : new SessionConfiguration(options)).value;
  }
}

export function normalizeSessionConfiguration(options = {}) {
  return options instanceof SessionConfiguration ? options : new SessionConfiguration(options);
}

export default SessionConfiguration;
