'use strict';

import { CacheConfigurationError } from '../errors.js';
import { parseDurationMs, parseDurationSeconds } from '../support/duration.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const PROFILES = new Set(['compat', 'enterprise', 'production', 'strict']);
const POLICIES = new Set(['lru', 'lfu']);
const TTL_ENGINES = new Set(['heap', 'wheel']);
const L2_MODES = new Set(['async', 'write-through', 'disabled']);
const OVERFLOW = new Set(['drop-oldest', 'drop-new', 'memory-only', 'reject']);
const CONSISTENCY = new Set(['local', 'eventual', 'read-your-writes', 'write-through', 'l2-required', 'atomic-per-key']);
const SERIALIZATION_FAILURE = new Set(['throw', 'skip', 'l1-only', 'legacy']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepMerge(base, overlay) {
  const output = { ...(isPlainObject(base) ? base : {}) };
  for (const [key, value] of Object.entries(isPlainObject(overlay) ? overlay : {})) {
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? deepMerge(output[key], value)
      : value;
  }
  return output;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function bool(value, fallback) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function number(value, fallback, { min = -Infinity, max = Infinity, integer = false, allowInfinity = false } = {}) {
  if (allowInfinity && value === Infinity) return Infinity;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const out = integer ? Math.trunc(parsed) : parsed;
  return out >= min && out <= max ? out : fallback;
}

function enumValue(value, allowed, fallback, path, strict) {
  const normalized = String(value ?? fallback).trim().toLowerCase();
  if (allowed.has(normalized)) return normalized;
  if (strict) {
    throw new CacheConfigurationError(`Unsupported ${path} value [${normalized}].`, {
      code: 'CACHE_CONFIGURATION_ENUM',
      details: { path, value: normalized, allowed: Array.from(allowed) },
    });
  }
  return fallback;
}

function normalizeProfile(value) {
  const profile = String(value || 'compat').trim().toLowerCase();
  if (!PROFILES.has(profile)) {
    throw new CacheConfigurationError(`Unsupported cache profile [${profile}].`, {
      code: 'CACHE_PROFILE_INVALID',
      details: { profile, allowed: Array.from(PROFILES) },
    });
  }
  return profile;
}

const BASE_DEFAULTS = Object.freeze({
  profile: 'compat',
  stdTTL: 0,
  checkperiod: 600,
  useBuffer: false,
  policy: 'lru',
  maxItems: Infinity,
  maxSize: Infinity,
  sizeCalculation: 'none',
  maxKeyBytes: 512,
  maxValueBytes: 0,
  cloneOnSet: false,
  cloneOnGet: false,
  freezeOnGet: false,
  ttlEngine: 'heap',
  ttlBudgetMs: 4,
  ttlMaxPerTick: 1_000,
  ttlCompactFactor: 3,
  ttlJitter: 0,
  ttlWheel: Object.freeze({
    tickMs: 100,
    wheelSize: 1_024,
    overflowSize: 4_096,
    poolMax: 16_384,
    poolPrealloc: 0,
    cascadeBurst: 64,
    expireBurst: 32,
    catchUpMaxTicks: 256,
  }),
  swr: null,
  consistency: 'eventual',
  serialization: Object.freeze({
    envelopeVersion: 2,
    writeVersion: 2,
    readLegacy: true,
    readRepair: false,
    onUnsupported: 'l1-only',
    checksum: false,
    maxPayloadBytes: 0,
  }),
  inflight: Object.freeze({
    maxPending: 10_000,
    maxWaitersPerKey: 10_000,
    timeoutMs: 30_000,
    cancelOnClose: true,
  }),
  l2: Object.freeze({
    writeMode: 'async',
    maxPendingWrites: 10_000,
    maxPendingBytes: 64 * 1024 * 1024,
    overflow: 'drop-oldest',
    batchSize: 256,
    circuitBreaker: true,
    circuitFailureThreshold: 3,
    circuitOpenMs: 2_000,
    circuitHalfOpenMax: 1,
    retryMax: 2,
    retryBaseMs: 25,
    retryMaxMs: 1_000,
    coalesce: true,
    shutdownTimeoutMs: 5_000,
    priorityDeletes: true,
  }),
  lifecycle: Object.freeze({
    autoUnref: true,
    closeTimeoutMs: 10_000,
    failWhenClosed: true,
  }),
  metrics: Object.freeze({ enabled: true, prefix: 'rawnode_cache', historyLimit: 512 }),
  flightRecorder: Object.freeze({ enabled: false, limit: 512, maxKeyBytes: 96 }),
  codecWorkers: Object.freeze({
    enabled: false,
    size: 1,
    thresholdBytes: 64 * 1024,
    maxQueued: 64,
    maxQueuedBytes: 64 * 1024 * 1024,
    timeoutMs: 30_000,
    closeTimeoutMs: 5_000,
    overflow: 'sync',
    respawn: true,
  }),
  encryption: Object.freeze({
    enabled: false,
    key: null,
    keys: Object.freeze([]),
    primaryId: 'primary',
    deriveKey: false,
    allowPlaintextRead: true,
    readRepair: true,
    deleteCorrupt: true,
    deleteUnreadable: false,
    aad: '',
  }),
  memoryPressure: Object.freeze({
    enabled: false,
    rssHighBytes: 0,
    heapUsedHighBytes: 0,
    heapUsedRatio: 0.85,
    targetRatio: 0.75,
    budgetMs: 4,
    maxPerSlice: 256,
    cooldownMs: 1_000,
    minEntries: 128,
    sampleEveryWrites: 1_024,
  }),
});

const PROFILE_OVERRIDES = Object.freeze({
  compat: Object.freeze({}),
  enterprise: Object.freeze({
    ttlEngine: 'wheel',
    sizeCalculation: 'estimate',
    serialization: { onUnsupported: 'throw' },
  }),
  production: Object.freeze({
    ttlEngine: 'wheel',
    sizeCalculation: 'estimate',
    consistency: 'read-your-writes',
    serialization: { onUnsupported: 'throw', checksum: true },
    lifecycle: { failWhenClosed: true, autoUnref: true },
  }),
  strict: Object.freeze({
    ttlEngine: 'wheel',
    sizeCalculation: 'estimate',
    consistency: 'write-through',
    serialization: { onUnsupported: 'throw', checksum: true },
    lifecycle: { failWhenClosed: true, autoUnref: true },
  }),
});

export class CacheConfiguration {
  constructor(options = {}) {
    const profile = normalizeProfile(options.profile || options.compatibility || 'compat');
    const strict = profile === 'strict';
    const supplied = isPlainObject(options) ? options : {};
    const merged = deepMerge(deepMerge(BASE_DEFAULTS, PROFILE_OVERRIDES[profile]), supplied);

    const hasRedis = !!merged.redis;
    const useBuffer = Object.prototype.hasOwnProperty.call(supplied, 'useBuffer')
      ? bool(supplied.useBuffer, hasRedis)
      : hasRedis || bool(merged.useBuffer, false);

    const maxItems = merged.maxItems === Infinity
      ? Infinity
      : number(merged.maxItems, Infinity, { min: 1, integer: true, allowInfinity: true });
    const maxSize = merged.maxSize === Infinity || merged.maxSize === 0
      ? (merged.maxSize === 0 ? Infinity : Infinity)
      : number(merged.maxSize, Infinity, { min: 1, integer: true, allowInfinity: true });

    const normalized = {
      ...merged,
      profile,
      stdTTL: parseDurationSeconds(merged.stdTTL ?? merged.ttl ?? 0, 0),
      checkperiod: parseDurationSeconds(merged.checkperiod ?? 600, 600),
      useBuffer,
      policy: enumValue(merged.policy, POLICIES, 'lru', 'policy', strict),
      maxItems,
      maxSize,
      sizeCalculation: normalizeSizeMode(merged.sizeCalculation, maxSize),
      maxKeyBytes: number(merged.maxKeyBytes, 512, { min: 16, max: 1024 * 1024, integer: true }),
      maxValueBytes: number(merged.maxValueBytes, 0, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
      cloneOnSet: bool(merged.cloneOnSet, false),
      cloneOnGet: bool(merged.cloneOnGet, false),
      freezeOnGet: bool(merged.freezeOnGet, false),
      ttlEngine: enumValue(merged.ttlEngine || (merged.ttlWheel ? 'wheel' : 'heap'), TTL_ENGINES, 'heap', 'ttlEngine', strict),
      ttlBudgetMs: number(merged.ttlBudgetMs, 4, { min: 1, max: 100, integer: true }),
      ttlMaxPerTick: number(merged.ttlMaxPerTick, 1_000, { min: 1, max: 10_000_000, integer: true }),
      ttlCompactFactor: number(merged.ttlCompactFactor, 3, { min: 2, max: 100, integer: true }),
      ttlJitter: merged.ttlJitter ?? merged.jitter ?? 0,
      swr: normalizeSwr(merged.swr),
      consistency: enumValue(merged.consistency, CONSISTENCY, 'eventual', 'consistency', strict),
      ttlWheel: normalizeWheel(merged.ttlWheel, strict),
      serialization: normalizeSerialization(merged.serialization, strict),
      inflight: normalizeInflight(merged.inflight, strict),
      l2: normalizeL2(merged.l2, strict),
      lifecycle: normalizeLifecycle(merged.lifecycle),
      metrics: normalizeMetrics(merged.metrics),
      flightRecorder: normalizeFlightRecorder(merged.flightRecorder),
      codecWorkers: normalizeCodecWorkers(merged.codecWorkers),
      encryption: normalizeEncryption(merged.encryption),
      memoryPressure: normalizeMemoryPressure(merged.memoryPressure),
    };

    // Preserve a direct clock/random/client and custom hooks without attempting
    // to freeze host objects. The public value remains shallowly immutable.
    for (const name of ['clock', 'random', 'redis', 'sizeOf', 'logger', 'events']) {
      if (Object.prototype.hasOwnProperty.call(supplied, name)) normalized[name] = supplied[name];
    }

    this.value = freezeConfiguration(normalized);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const part of String(path).split('.')) {
      if (cursor == null) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  toJSON() {
    return redactConfiguration(this.value);
  }

  explain() {
    return Object.freeze({
      profile: this.value.profile,
      ttlEngine: this.value.ttlEngine,
      consistency: this.value.consistency,
      l2WriteMode: this.value.l2.writeMode,
      serializationEnvelope: this.value.serialization.writeVersion,
      encryption: this.value.encryption.enabled,
      codecWorkers: this.value.codecWorkers.enabled,
      memoryPressure: this.value.memoryPressure.enabled,
      bounded: Object.freeze({
        maxItems: Number.isFinite(this.value.maxItems) ? this.value.maxItems : null,
        maxSize: Number.isFinite(this.value.maxSize) ? this.value.maxSize : null,
        maxPendingFetches: this.value.inflight.maxPending,
        maxPendingWrites: this.value.l2.maxPendingWrites,
        maxPendingWriteBytes: this.value.l2.maxPendingBytes,
        maxCodecWorkerQueue: this.value.codecWorkers.maxQueued,
        maxCodecWorkerQueueBytes: this.value.codecWorkers.maxQueuedBytes,
      }),
    });
  }

  static normalize(options = {}) { return new CacheConfiguration(options).value; }
}

function normalizeSizeMode(value, maxSize) {
  if (value === true || value === 'precise') return 'precise';
  if (value === false || value === 'none') return Number.isFinite(maxSize) ? 'estimate' : 'none';
  if (value === 'estimate') return 'estimate';
  return Number.isFinite(maxSize) ? 'estimate' : 'none';
}

function normalizeSwr(value) {
  if (!value) return null;
  if (!isPlainObject(value)) return Object.freeze({ staleFor: value });
  return Object.freeze({
    ...value,
    staleFor: value.staleFor ?? value.stale ?? 0,
    staleIfError: value.staleIfError ?? false,
  });
}

function normalizeWheel(value, strict) {
  const source = isPlainObject(value) ? value : {};
  const normalized = {
    ...BASE_DEFAULTS.ttlWheel,
    ...source,
    tickMs: number(source.tickMs, 100, { min: 1, max: 60_000, integer: true }),
    wheelSize: number(source.wheelSize ?? source.slots ?? source.nearSlots, 1_024, { min: 32, max: 262_144, integer: true }),
    overflowSize: number(source.overflowSize ?? source.farSlots ?? source.overflowSlots, 4_096, { min: 32, max: 262_144, integer: true }),
    poolMax: number(source.poolMax, 16_384, { min: 0, max: 1_000_000, integer: true }),
    poolPrealloc: number(source.poolPrealloc ?? source.prealloc, 0, { min: 0, max: 1_000_000, integer: true }),
    cascadeBurst: number(source.cascadeBurst, 64, { min: 1, max: 1_000_000, integer: true }),
    expireBurst: number(source.expireBurst, 32, { min: 1, max: 1_000_000, integer: true }),
    catchUpMaxTicks: number(source.catchUpMaxTicks, 256, { min: 1, max: 1_000_000, integer: true }),
  };
  if (normalized.poolPrealloc > normalized.poolMax) {
    if (strict) throw new CacheConfigurationError('ttlWheel.poolPrealloc cannot exceed ttlWheel.poolMax.');
    normalized.poolPrealloc = normalized.poolMax;
  }
  return Object.freeze(normalized);
}

function normalizeSerialization(value, strict) {
  const source = isPlainObject(value) ? value : {};
  return Object.freeze({
    ...BASE_DEFAULTS.serialization,
    ...source,
    envelopeVersion: number(source.envelopeVersion, 2, { min: 1, max: 255, integer: true }),
    writeVersion: number(source.writeVersion ?? source.envelopeVersion, 2, { min: 1, max: 255, integer: true }),
    readLegacy: bool(source.readLegacy, true),
    readRepair: bool(source.readRepair, false),
    onUnsupported: enumValue(source.onUnsupported, SERIALIZATION_FAILURE, strict ? 'throw' : 'l1-only', 'serialization.onUnsupported', strict),
    checksum: bool(source.checksum, false),
    maxPayloadBytes: number(source.maxPayloadBytes, 0, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
  });
}

function normalizeInflight(value, strict) {
  const source = isPlainObject(value) ? value : {};
  const timeoutMs = source.timeoutMs == null
    ? 30_000
    : parseDurationMs(source.timeoutMs, 30_000, { numberUnit: 'ms' });
  const result = {
    ...BASE_DEFAULTS.inflight,
    ...source,
    maxPending: number(source.maxPending, 10_000, { min: 1, max: 10_000_000, integer: true }),
    maxWaitersPerKey: number(source.maxWaitersPerKey, 10_000, { min: 1, max: 10_000_000, integer: true }),
    timeoutMs,
    cancelOnClose: bool(source.cancelOnClose, true),
  };
  if (strict && timeoutMs <= 0) throw new CacheConfigurationError('inflight.timeoutMs must be positive in strict mode.');
  return Object.freeze(result);
}

function normalizeL2(value, strict) {
  const source = isPlainObject(value) ? value : {};
  return Object.freeze({
    ...BASE_DEFAULTS.l2,
    ...source,
    writeMode: enumValue(source.writeMode, L2_MODES, 'async', 'l2.writeMode', strict),
    maxPendingWrites: number(source.maxPendingWrites, 10_000, { min: 0, max: 10_000_000, integer: true }),
    maxPendingBytes: number(source.maxPendingBytes, 64 * 1024 * 1024, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
    overflow: enumValue(source.overflow, OVERFLOW, 'drop-oldest', 'l2.overflow', strict),
    batchSize: number(source.batchSize, 256, { min: 1, max: 100_000, integer: true }),
    circuitBreaker: bool(source.circuitBreaker, true),
    circuitFailureThreshold: number(source.circuitFailureThreshold, 3, { min: 1, max: 1_000, integer: true }),
    circuitOpenMs: parseDurationMs(source.circuitOpenMs, 2_000, { numberUnit: 'ms' }),
    circuitHalfOpenMax: number(source.circuitHalfOpenMax, 1, { min: 1, max: 1_000, integer: true }),
    retryMax: number(source.retryMax, 2, { min: 0, max: 100, integer: true }),
    retryBaseMs: parseDurationMs(source.retryBaseMs, 25, { numberUnit: 'ms' }),
    retryMaxMs: parseDurationMs(source.retryMaxMs, 1_000, { numberUnit: 'ms' }),
    coalesce: bool(source.coalesce, true),
    shutdownTimeoutMs: parseDurationMs(source.shutdownTimeoutMs, 5_000, { numberUnit: 'ms' }),
    priorityDeletes: bool(source.priorityDeletes, true),
  });
}

function normalizeLifecycle(value) {
  const source = isPlainObject(value) ? value : {};
  return Object.freeze({
    ...BASE_DEFAULTS.lifecycle,
    ...source,
    autoUnref: bool(source.autoUnref, true),
    closeTimeoutMs: parseDurationMs(source.closeTimeoutMs, 10_000, { numberUnit: 'ms' }),
    failWhenClosed: bool(source.failWhenClosed, true),
  });
}

function normalizeMetrics(value) {
  const source = value === false ? { enabled: false } : (isPlainObject(value) ? value : {});
  return Object.freeze({
    ...BASE_DEFAULTS.metrics,
    ...source,
    enabled: bool(source.enabled, true),
    historyLimit: number(source.historyLimit, 512, { min: 0, max: 1_000_000, integer: true }),
  });
}

function normalizeFlightRecorder(value) {
  const source = value === true ? { enabled: true } : (value === false ? { enabled: false } : (isPlainObject(value) ? value : {}));
  return Object.freeze({
    ...BASE_DEFAULTS.flightRecorder,
    ...source,
    enabled: bool(source.enabled, false),
    limit: number(source.limit, 512, { min: 0, max: 1_000_000, integer: true }),
    maxKeyBytes: number(source.maxKeyBytes, 96, { min: 0, max: 65_536, integer: true }),
  });
}



function normalizeCodecWorkers(value) {
  const source = value === true ? { enabled: true } : (value === false ? { enabled: false } : (isPlainObject(value) ? value : {}));
  const overflow = String(source.overflow || 'sync').toLowerCase();
  return Object.freeze({
    ...BASE_DEFAULTS.codecWorkers,
    ...source,
    enabled: bool(source.enabled, false),
    size: number(source.size, 1, { min: 1, max: 64, integer: true }),
    thresholdBytes: number(source.thresholdBytes, 64 * 1024, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
    maxQueued: number(source.maxQueued, 64, { min: 0, max: 1_000_000, integer: true }),
    maxQueuedBytes: number(source.maxQueuedBytes, 64 * 1024 * 1024, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
    timeoutMs: parseDurationMs(source.timeoutMs, 30_000, { numberUnit: 'ms' }),
    closeTimeoutMs: parseDurationMs(source.closeTimeoutMs, 5_000, { numberUnit: 'ms' }),
    overflow: overflow === 'reject' ? 'reject' : 'sync',
    respawn: bool(source.respawn, true),
  });
}

function normalizeEncryption(value) {
  const source = value === true
    ? { enabled: true }
    : (value === false ? { enabled: false } : (isPlainObject(value) ? value : {}));
  const keys = Array.isArray(source.keys) ? [...source.keys] : [];
  const normalized = {
    ...BASE_DEFAULTS.encryption,
    ...source,
    enabled: bool(source.enabled, false),
    key: source.key ?? null,
    keys: Object.freeze(keys),
    primaryId: String(source.primaryId || 'primary'),
    deriveKey: bool(source.deriveKey, false),
    allowPlaintextRead: bool(source.allowPlaintextRead, true),
    readRepair: bool(source.readRepair, true),
    deleteCorrupt: bool(source.deleteCorrupt, true),
    deleteUnreadable: bool(source.deleteUnreadable, false),
    aad: source.aad == null ? '' : String(source.aad),
  };
  if (normalized.enabled && normalized.key == null && normalized.keys.length === 0) {
    throw new CacheConfigurationError('Cache encryption is enabled but no key material was configured.', {
      code: 'CACHE_ENCRYPTION_KEY_MISSING',
    });
  }
  if (Buffer.byteLength(normalized.primaryId) > 255) {
    throw new CacheConfigurationError('Cache encryption primaryId exceeds 255 bytes.', {
      code: 'CACHE_ENCRYPTION_KEY_ID_INVALID',
    });
  }
  return Object.freeze(normalized);
}

function normalizeMemoryPressure(value) {
  const source = value === true ? { enabled: true } : (value === false ? { enabled: false } : (isPlainObject(value) ? value : {}));
  return Object.freeze({
    ...BASE_DEFAULTS.memoryPressure,
    ...source,
    enabled: bool(source.enabled, false),
    rssHighBytes: number(source.rssHighBytes, 0, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
    heapUsedHighBytes: number(source.heapUsedHighBytes, 0, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
    heapUsedRatio: number(source.heapUsedRatio, 0.85, { min: 0.1, max: 0.99 }),
    targetRatio: number(source.targetRatio, 0.75, { min: 0.1, max: 0.99 }),
    budgetMs: number(source.budgetMs, 4, { min: 1, max: 100, integer: true }),
    maxPerSlice: number(source.maxPerSlice, 256, { min: 1, max: 1_000_000, integer: true }),
    cooldownMs: parseDurationMs(source.cooldownMs, 1_000, { numberUnit: 'ms' }),
    minEntries: number(source.minEntries, 128, { min: 0, max: 10_000_000, integer: true }),
    sampleEveryWrites: number(source.sampleEveryWrites, 1_024, { min: 1, max: 10_000_000, integer: true }),
    memoryUsage: typeof source.memoryUsage === 'function' ? source.memoryUsage : undefined,
    heapLimit: number(source.heapLimit, 0, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true }),
  });
}

function freezeConfiguration(value) {
  const out = { ...value };
  for (const key of ['ttlWheel', 'serialization', 'inflight', 'l2', 'lifecycle', 'metrics', 'flightRecorder', 'codecWorkers', 'memoryPressure', 'swr']) {
    if (out[key] && typeof out[key] === 'object') deepFreeze(out[key]);
  }
  // Encryption key material may be a Buffer/Uint8Array. Freezing typed-array
  // elements is invalid in Node.js, so only freeze the policy shell and key list.
  if (out.encryption && typeof out.encryption === 'object') {
    out.encryption = Object.freeze({
      ...out.encryption,
      keys: Object.freeze([...(out.encryption.keys || [])]),
    });
  }
  return Object.freeze(out);
}

function redactConfiguration(value) {
  const clone = { ...value };
  if (clone.redis && typeof clone.redis === 'object') {
    clone.redis = { ...clone.redis };
    for (const key of ['password', 'username', 'token', 'secret', 'tls']) {
      if (key in clone.redis) clone.redis[key] = '[redacted]';
    }
  }
  if (clone.encryption && typeof clone.encryption === 'object') {
    clone.encryption = {
      ...clone.encryption,
      key: clone.encryption.key == null ? null : '[redacted]',
      keys: Array.isArray(clone.encryption.keys)
        ? clone.encryption.keys.map((entry, index) => ({
            id: entry && typeof entry === 'object' && !Buffer.isBuffer(entry) && !(entry instanceof Uint8Array)
              ? String(entry.id || `key-${index + 1}`)
              : `key-${index + 1}`,
            key: '[redacted]',
            primary: entry?.primary === true,
          }))
        : [],
    };
  }
  clone.clock = clone.clock ? '[clock]' : undefined;
  clone.random = clone.random ? '[random]' : undefined;
  clone.sizeOf = clone.sizeOf ? '[function]' : undefined;
  return clone;
}

export { BASE_DEFAULTS as CACHE_DEFAULTS, PROFILE_OVERRIDES as CACHE_PROFILE_OVERRIDES, deepMerge as mergeCacheConfiguration };
export default CacheConfiguration;
