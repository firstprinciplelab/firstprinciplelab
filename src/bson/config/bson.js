'use strict';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
}

function int(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

module.exports = Object.freeze({
  profile: process.env.BSON_PROFILE || 'compat',
  serialize: {
    checkKeys: bool('BSON_CHECK_KEYS', false),
    serializeFunctions: bool('BSON_SERIALIZE_FUNCTIONS', false),
    ignoreUndefined: process.env.BSON_IGNORE_UNDEFINED !== 'false',
  },
  deserialize: {
    promoteValues: process.env.BSON_PROMOTE_VALUES !== 'false',
    promoteLongs: process.env.BSON_PROMOTE_LONGS !== 'false',
    promoteBuffers: bool('BSON_PROMOTE_BUFFERS', false),
    useBigInt64: bool('BSON_USE_BIGINT64', false),
    bsonRegExp: bool('BSON_REGEXP_WRAPPER', false),
    validation: { utf8: process.env.BSON_VALIDATE_UTF8 !== 'false' },
  },
  limits: {
    maxDocumentBytes: int('BSON_MAX_DOCUMENT_BYTES', 64 * 1024 * 1024),
    maxMessageBytes: int('BSON_MAX_MESSAGE_BYTES', 128 * 1024 * 1024),
    maxDepth: int('BSON_MAX_DEPTH', 256),
    maxKeys: int('BSON_MAX_KEYS', 100_000),
    maxArrayItems: int('BSON_MAX_ARRAY_ITEMS', 1_000_000),
    maxStringBytes: int('BSON_MAX_STRING_BYTES', 32 * 1024 * 1024),
    maxBinaryBytes: int('BSON_MAX_BINARY_BYTES', 64 * 1024 * 1024),
    maxWorkUnits: int('BSON_MAX_WORK_UNITS', 2_000_000),
  },
  memory: {
    initialBytes: int('BSON_INITIAL_BUFFER_BYTES', 64 * 1024),
    maxLeaseBytes: int('BSON_MAX_LEASE_BYTES', 256 * 1024 * 1024),
    maxRetainedBytes: int('BSON_MAX_RETAINED_BYTES', 68 * 1024 * 1024),
    maxBuffersPerBin: int('BSON_MAX_BUFFERS_PER_BIN', 4),
    zeroOnRelease: bool('BSON_ZERO_ON_RELEASE', false),
  },
  workers: {
    enabled: bool('BSON_WORKERS', false),
    size: int('BSON_WORKER_SIZE', 1),
    maxQueued: int('BSON_WORKER_MAX_QUEUED', 32),
    timeoutMs: int('BSON_WORKER_TIMEOUT_MS', 30_000),
  },
  observability: {
    enabled: process.env.BSON_METRICS !== 'false',
    slowMs: int('BSON_SLOW_MS', 25),
    prefix: process.env.BSON_METRICS_PREFIX || 'rawnode_bson',
  },
});
