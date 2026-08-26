'use strict';

// config/bson.js
// RawNode BSON provider configuration. Profile-owned codec/security defaults are
// intentionally left untouched unless an environment variable explicitly
// overrides them. This keeps `compat`, `strict`, `production`, and `rawmongo`
// profiles semantically correct.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const UNITS = Object.freeze({
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 * 1024,
  mib: 1024 * 1024,
  gb: 1024 * 1024 * 1024,
  gib: 1024 * 1024 * 1024,
});

function present(name) {
  const value = process.env[name];
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function boolValue(value, fallback = false) {
  if (value === true || value === false) return value;
  const normalized = String(value ?? '').trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function bool(name, fallback = false) {
  return present(name) ? boolValue(process.env[name], fallback) : fallback;
}

function optionalBool(name) {
  return present(name) ? boolValue(process.env[name], false) : undefined;
}

function int(name, fallback, minimum = 0) {
  if (!present(name)) return fallback;
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(minimum, Math.trunc(value));
}

function optionalInt(name, minimum = 0) {
  return present(name) ? int(name, undefined, minimum) : undefined;
}

function parseBytes(value, fallback) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(1, Math.trunc(Number(value)));
  const match = String(value).trim().toLowerCase().match(/^([0-9]+(?:\.[0-9]+)?)\s*(b|kb|kib|mb|mib|gb|gib)$/);
  if (!match) return fallback;
  return Math.max(1, Math.trunc(Number(match[1]) * UNITS[match[2]]));
}

function optionalBytes(name) {
  return present(name) ? parseBytes(process.env[name], undefined) : undefined;
}

function optionalNumber(name, minimum = -Infinity, maximum = Infinity) {
  if (!present(name)) return undefined;
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(maximum, Math.max(minimum, value));
}

function list(name, fallback = []) {
  if (!present(name)) return fallback.slice();
  return String(process.env[name]).split(',').map((item) => item.trim()).filter(Boolean);
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';
const metricsPrefix = process.env.BSON_METRICS_PREFIX || 'rawnode_bson';

export default {
  profile: process.env.BSON_PROFILE || 'compat',

  provider: {
    enabled: bool('BSON_ENABLED', true),
    failFast: bool('BSON_FAIL_FAST', production),
    bootSummary: bool('BSON_BOOT_SUMMARY', true),
    healthCheckOnBoot: bool('BSON_HEALTH_CHECK_ON_BOOT', true),
    smokeCheckOnBoot: bool('BSON_SMOKE_CHECK_ON_BOOT', true),
    doctorOnBoot: bool('BSON_DOCTOR_ON_BOOT', false),
    doctorDepth: int('BSON_DOCTOR_DEPTH', 2_000, 1),
    freezeOnBoot: bool('BSON_FREEZE_ON_BOOT', production),
    registerCommands: bool('BSON_REGISTER_COMMANDS', true),
    registerAppHelpers: bool('BSON_REGISTER_APP_HELPERS', true),
    registerTypeBindings: bool('BSON_REGISTER_TYPE_BINDINGS', true),
    exposeGlobal: bool('BSON_EXPOSE_GLOBAL', false),
    shutdownTimeoutMs: int('BSON_SHUTDOWN_TIMEOUT_MS', 5_000, 1),
  },

  serialize: {
    checkKeys: optionalBool('BSON_CHECK_KEYS'),
    serializeFunctions: optionalBool('BSON_SERIALIZE_FUNCTIONS'),
    ignoreUndefined: optionalBool('BSON_IGNORE_UNDEFINED'),
    iterative: optionalBool('BSON_ITERATIVE_SERIALIZER'),
    shapeCache: optionalBool('BSON_SHAPE_CACHE'),
  },

  deserialize: {
    promoteValues: optionalBool('BSON_PROMOTE_VALUES'),
    promoteLongs: optionalBool('BSON_PROMOTE_LONGS'),
    promoteBuffers: optionalBool('BSON_PROMOTE_BUFFERS'),
    useBigInt64: optionalBool('BSON_USE_BIGINT64'),
    bsonRegExp: optionalBool('BSON_REGEXP_WRAPPER'),
    iterative: optionalBool('BSON_ITERATIVE_DESERIALIZER'),
    validation: {
      utf8: optionalBool('BSON_VALIDATE_UTF8'),
    },
  },

  limits: {
    enabled: optionalBool('BSON_LIMITS_ENABLED'),
    maxDocumentBytes: optionalBytes('BSON_MAX_DOCUMENT_BYTES'),
    maxMessageBytes: optionalBytes('BSON_MAX_MESSAGE_BYTES'),
    maxDepth: optionalInt('BSON_MAX_DEPTH', 1),
    maxKeys: optionalInt('BSON_MAX_KEYS', 1),
    maxArrayItems: optionalInt('BSON_MAX_ARRAY_ITEMS', 1),
    maxStringBytes: optionalBytes('BSON_MAX_STRING_BYTES'),
    maxBinaryBytes: optionalBytes('BSON_MAX_BINARY_BYTES'),
    maxWorkUnits: optionalInt('BSON_MAX_WORK_UNITS', 1),
  },

  security: {
    accessorPolicy: process.env.BSON_ACCESSOR_POLICY || undefined,
    toBSONPolicy: process.env.BSON_TO_BSON_POLICY || undefined,
    duplicateKeyPolicy: process.env.BSON_DUPLICATE_KEY_POLICY || undefined,
    objectPrototype: process.env.BSON_OBJECT_PROTOTYPE || undefined,
    canonicalArrays: optionalBool('BSON_CANONICAL_ARRAYS'),
    randomFallback: process.env.BSON_RANDOM_FALLBACK || undefined,
  },

  // Constructor names or container bindings. Constructor functions may also be
  // supplied directly from an application-specific config override.
  toBSONAllowlist: list('BSON_TO_BSON_ALLOWLIST'),

  memory: {
    initialBytes: optionalBytes('BSON_INITIAL_BUFFER_BYTES'),
    legacyMinimumBytes: optionalBytes('BSON_LEGACY_MINIMUM_BYTES'),
    maxLeaseBytes: optionalBytes('BSON_MAX_LEASE_BYTES'),
    maxRetainedBytes: optionalBytes('BSON_MAX_RETAINED_BYTES'),
    maxBuffersPerBin: optionalInt('BSON_MAX_BUFFERS_PER_BIN', 1),
    zeroOnRelease: optionalBool('BSON_ZERO_ON_RELEASE'),
  },

  workers: {
    enabled: present('BSON_WORKERS')
      ? optionalBool('BSON_WORKERS')
      : optionalBool('BSON_WORKER_ENABLED'),
    thresholdBytes: optionalBytes('BSON_WORKER_THRESHOLD_BYTES'),
    size: optionalInt('BSON_WORKER_SIZE', 0),
    maxQueued: optionalInt('BSON_WORKER_MAX_QUEUED', 1),
    timeoutMs: optionalInt('BSON_WORKER_TIMEOUT_MS', 1),
  },

  observability: {
    enabled: optionalBool('BSON_METRICS'),
    sampleRate: optionalNumber('BSON_METRICS_SAMPLE_RATE', 0, 1),
    slowMs: optionalInt('BSON_SLOW_MS', 0),
    prefix: metricsPrefix,
  },

  cache: {
    shapeEntries: optionalInt('BSON_SHAPE_CACHE_ENTRIES', 1),
    shapeBytes: optionalBytes('BSON_SHAPE_CACHE_BYTES'),
    projectionEntries: optionalInt('BSON_PROJECTION_CACHE_ENTRIES', 1),
  },

  rawmongo: {
    enabled: bool('BSON_RAWMONGO_ENABLED', true),
    profile: process.env.BSON_RAWMONGO_PROFILE || 'rawmongo',
    warmOnBoot: bool('BSON_RAWMONGO_WARM_ON_BOOT', false),
    maxBsonObjectSize: optionalBytes('BSON_RAWMONGO_MAX_DOCUMENT_BYTES'),
    maxMessageSizeBytes: optionalBytes('BSON_RAWMONGO_MAX_MESSAGE_BYTES'),
    maxWriteBatchSize: optionalInt('BSON_RAWMONGO_MAX_WRITE_BATCH_SIZE', 1),
    observability: {
      enabled: optionalBool('BSON_RAWMONGO_METRICS'),
      prefix: process.env.BSON_RAWMONGO_METRICS_PREFIX || `${metricsPrefix}_rawmongo`,
    },
  },
};