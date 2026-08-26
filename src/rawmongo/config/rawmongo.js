'use strict';

// config/rawmongo.js
// RawMongo runtime, reliability, observability, and integration policy.
// Credentials intentionally belong in config/database.js or a secret provider.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function boolean(name, fallback = undefined) {
  const value = string(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function integer(name, fallback = undefined, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = Number(process.env[name]);
  if (!Number.isSafeInteger(value) || value < min || value > max) return fallback;
  return value;
}

function number(name, fallback = undefined, { min = 0, max = Number.MAX_VALUE } = {}) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value) || value < min || value > max) return fallback;
  return value;
}

function list(name, fallback = undefined) {
  const value = string(name);
  if (value === undefined) return fallback;
  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function json(name, fallback = undefined) {
  const value = string(name);
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value);
  } catch (cause) {
    const error = new Error(`${name} must contain valid JSON.`, { cause });
    error.code = 'RAWMONGO_CONFIGURATION_ERROR';
    throw error;
  }
}

function compact(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    output[key] = compact(item);
  }
  return output;
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const item of Object.values(value)) deepFreeze(item);
  return value;
}

const environment = string('APP_ENV', string('NODE_ENV', 'development')).toLowerCase();
const production = environment === 'production';
const profile = string('MONGO_PROFILE', production ? 'production' : 'compat');

const configuration = compact({
  enabled: boolean('MONGO_ENABLED', true),
  default: string('MONGO_CONNECTION', string('DB_CONNECTION', 'mongodb')),
  profile,
  appName: string('MONGO_APP_NAME', string('APP_NAME', 'RawNode')),

  eagerConnect: boolean('MONGO_EAGER_CONNECT', true),
  eagerConnections: list('MONGO_EAGER_CONNECTIONS'),
  failFast: boolean('MONGO_FAIL_FAST', production),
  bootSummary: boolean('MONGO_BOOT_SUMMARY', true),
  bootConcurrency: integer('MONGO_BOOT_CONCURRENCY', 4, { min: 1, max: 64 }),
  shutdownConcurrency: integer('MONGO_SHUTDOWN_CONCURRENCY', 4, { min: 1, max: 64 }),
  readyTimeoutMS: integer('MONGO_READY_TIMEOUT_MS', 15_000),
  shutdownTimeoutMS: integer('MONGO_SHUTDOWN_TIMEOUT_MS', 5_000),

  pool: {
    minPoolSize: integer('MONGO_MIN_POOL_SIZE', production ? 0 : 1),
    maxPoolSize: integer('MONGO_MAX_POOL_SIZE', production ? 100 : 10, { min: 1 }),
    maxConnecting: integer('MONGO_MAX_CONNECTING', 2, { min: 1 }),
    waitQueueTimeoutMS: integer('MONGO_WAIT_QUEUE_TIMEOUT_MS', production ? 10_000 : 5_000),
    maxWaitQueueSize: integer('MONGO_MAX_WAIT_QUEUE_SIZE'),
    maxIdleTimeMS: integer('MONGO_MAX_IDLE_TIME_MS', production ? 60_000 : 0),
  },

  timeouts: {
    timeoutMS: integer('MONGO_TIMEOUT_MS', profile === 'strict' ? 30_000 : 0),
    serverSelectionTimeoutMS: integer('MONGO_SERVER_SELECTION_TIMEOUT_MS', 30_000),
    connectTimeoutMS: integer('MONGO_CONNECT_TIMEOUT_MS', 10_000),
    handshakeTimeoutMS: integer('MONGO_HANDSHAKE_TIMEOUT_MS', 10_000),
    authTimeoutMS: integer('MONGO_AUTH_TIMEOUT_MS', 15_000),
    socketTimeoutMS: integer('MONGO_SOCKET_TIMEOUT_MS', 0),
  },

  retry: {
    retryReads: boolean('MONGO_RETRY_READS', production),
    retryWrites: boolean('MONGO_RETRY_WRITES', production),
    retries: integer('MONGO_RETRY_ATTEMPTS', production ? 1 : 0),
    baseDelayMS: integer('MONGO_RETRY_BASE_DELAY_MS', 25),
    maxDelayMS: integer('MONGO_RETRY_MAX_DELAY_MS', 1_000),
    jitter: number('MONGO_RETRY_JITTER', 0.2, { min: 0, max: 1 }),
  },

  topology: {
    engine: string('MONGO_TOPOLOGY_ENGINE', profile === 'compat' ? 'auto' : 'sdam'),
    replicaSet: string('MONGO_REPLICA_SET'),
    directConnection: boolean('MONGO_DIRECT_CONNECTION'),
    loadBalanced: boolean('MONGO_LOAD_BALANCED'),
    heartbeatFrequencyMS: integer('MONGO_HEARTBEAT_FREQUENCY_MS', 10_000),
    minHeartbeatFrequencyMS: integer('MONGO_MIN_HEARTBEAT_FREQUENCY_MS', 500),
    localThresholdMS: integer('MONGO_LOCAL_THRESHOLD_MS', 15),
    streamingMonitoring: boolean('MONGO_STREAMING_MONITORING', true),
  },

  readPreference: string('MONGO_READ_PREFERENCE'),
  readConcern: json('MONGO_READ_CONCERN'),
  writeConcern: json('MONGO_WRITE_CONCERN'),

  limits: {
    maxMessageSizeBytes: integer('MONGO_MAX_MESSAGE_BYTES'),
    maxBsonObjectSize: integer('MONGO_MAX_BSON_OBJECT_BYTES'),
    maxWriteBatchSize: integer('MONGO_MAX_WRITE_BATCH_SIZE'),
    outboundHighWaterMarkBytes: integer('MONGO_OUTBOUND_HIGH_WATER_MARK_BYTES'),
    outboundMaxItems: integer('MONGO_OUTBOUND_MAX_ITEMS'),
    inboundHighWaterMark: integer('MONGO_INBOUND_HIGH_WATER_MARK'),
    inboundLowWaterMark: integer('MONGO_INBOUND_LOW_WATER_MARK'),
    maxMessagesPerTick: integer('MONGO_MAX_MESSAGES_PER_TICK'),
    maxWritesPerTick: integer('MONGO_MAX_WRITES_PER_TICK'),
    maxInFlightPerConnection: integer('MONGO_MAX_IN_FLIGHT_PER_CONNECTION'),
    maxSections: integer('MONGO_MAX_MESSAGE_SECTIONS'),
    maxSequenceDocuments: integer('MONGO_MAX_SEQUENCE_DOCUMENTS'),
    maxIdentifierDepth: integer('MONGO_MAX_IDENTIFIER_DEPTH'),
    verifyChecksum: boolean('MONGO_VERIFY_CHECKSUM', profile !== 'compat'),
    requireChecksum: boolean('MONGO_REQUIRE_CHECKSUM', false),
    strictFlags: boolean('MONGO_STRICT_WIRE_FLAGS', profile !== 'compat'),
  },

  transport: {
    segmentedWire: boolean('MONGO_SEGMENTED_WIRE', profile !== 'compat'),
    segmentedThresholdBytes: integer('MONGO_SEGMENTED_THRESHOLD_BYTES', 64 * 1024, { min: 1_024 }),
  },

  memory: {
    clientMemoryLimitBytes: integer('MONGO_CLIENT_MEMORY_LIMIT_BYTES', production ? 1024 * 1024 * 1024 : 512 * 1024 * 1024, { min: 1024 * 1024 }),
    poolMemoryLimitBytes: integer('MONGO_POOL_MEMORY_LIMIT_BYTES', production ? 256 * 1024 * 1024 : 128 * 1024 * 1024, { min: 1024 * 1024 }),
  },

  execution: {
    postCommitPolicy: string('MONGO_POST_COMMIT_POLICY', 'propagate'),
    transactionPostCommitPolicy: string('MONGO_TRANSACTION_POST_COMMIT_POLICY', 'propagate'),
    postRollbackPolicy: string('MONGO_POST_ROLLBACK_POLICY', 'isolate'),
    cacheFailurePolicy: string('MONGO_CACHE_FAILURE_POLICY', production ? 'propagate' : 'isolate'),
    codecFailurePolicy: string('MONGO_CODEC_FAILURE_POLICY', 'propagate'),
    observerFailurePolicy: string('MONGO_OBSERVER_FAILURE_POLICY', 'isolate'),
    destructiveIntentPolicy: string('MONGO_DESTRUCTIVE_INTENT_POLICY', profile === 'strict' ? 'require' : production ? 'audit' : 'allow'),
    globalModelBinding: boolean('MONGO_GLOBAL_MODEL_BINDING', profile === 'compat'),
  },

  manager: {
    defaultConnection: string('MONGO_MANAGER_DEFAULT_CONNECTION', string('MONGO_CONNECTION', 'mongodb')),
    maxConnections: integer('MONGO_MANAGER_MAX_CONNECTIONS', 128, { min: 1, max: 10_000 }),
  },

  orm: {
    relationBatch: {
      enabled: boolean('MONGO_RELATION_BATCH_ENABLED', true),
      maxGroups: integer('MONGO_RELATION_BATCH_MAX_GROUPS', 256, { min: 1 }),
      maxKeysPerGroup: integer('MONGO_RELATION_BATCH_MAX_KEYS', 10_000, { min: 1 }),
      maxPendingBytes: integer('MONGO_RELATION_BATCH_MAX_BYTES', 8 * 1024 * 1024, { min: 1_024 }),
      nPlusOneThreshold: integer('MONGO_RELATION_N_PLUS_ONE_THRESHOLD', 3, { min: 2 }),
    },
    unitOfWork: {
      maxEntities: integer('MONGO_UOW_MAX_ENTITIES', 100_000, { min: 1 }),
      maxBytes: integer('MONGO_UOW_MAX_BYTES', 256 * 1024 * 1024, { min: 1_024 }),
      maxEvents: integer('MONGO_UOW_MAX_EVENTS', 100_000, { min: 1 }),
    },
    fieldProtection: {
      enabled: boolean('MONGO_FIELD_PROTECTION_ENABLED', false),
      primaryKeyId: string('MONGO_FIELD_PROTECTION_PRIMARY_KEY_ID'),
      secret: string('MONGO_FIELD_PROTECTION_SECRET'),
      keys: json('MONGO_FIELD_PROTECTION_KEYS'),
      purpose: string('MONGO_FIELD_PROTECTION_PURPOSE', 'rawmongo-field-protection'),
      minimumKeyBytes: integer('MONGO_FIELD_PROTECTION_MINIMUM_KEY_BYTES', 32, { min: 16, max: 1024 }),
    },
    audit: {
      enabled: boolean('MONGO_AUDIT_ENABLED', false),
      required: boolean('MONGO_AUDIT_REQUIRED', false),
      database: string('MONGO_AUDIT_DATABASE'),
      collection: string('MONGO_AUDIT_COLLECTION', 'rawmongo_audit'),
      stateCollection: string('MONGO_AUDIT_STATE_COLLECTION', 'rawmongo_audit_heads'),
      stream: string('MONGO_AUDIT_STREAM', 'application'),
      keyId: string('MONGO_AUDIT_KEY_ID', 'rawmongo-audit-v1'),
      secret: string('MONGO_AUDIT_SECRET'),
      minimumKeyBytes: integer('MONGO_AUDIT_MINIMUM_KEY_BYTES', 32, { min: 16, max: 1024 }),
      requireTransaction: boolean('MONGO_AUDIT_REQUIRE_TRANSACTION', true),
      includeValues: boolean('MONGO_AUDIT_INCLUDE_VALUES', false),
      redactFields: list('MONGO_AUDIT_REDACT_FIELDS', ['password', 'secret', 'token', 'credentials']),
    },
    outbox: {
      enabled: boolean('MONGO_OUTBOX_ENABLED', true),
      database: string('MONGO_OUTBOX_DATABASE'),
      collection: string('MONGO_OUTBOX_COLLECTION', 'rawmongo_outbox'),
      leaseMS: integer('MONGO_OUTBOX_LEASE_MS', 30_000, { min: 1_000 }),
      renewEveryMS: integer('MONGO_OUTBOX_RENEW_MS', 10_000, { min: 250 }),
      maxAttempts: integer('MONGO_OUTBOX_MAX_ATTEMPTS', 10, { min: 1 }),
      maxPayloadBytes: integer('MONGO_OUTBOX_MAX_PAYLOAD_BYTES', 1024 * 1024, { min: 1_024 }),
      maxConcurrency: integer('MONGO_OUTBOX_MAX_CONCURRENCY', 8, { min: 1, max: 1_024 }),
      baseDelayMS: integer('MONGO_OUTBOX_BASE_DELAY_MS', 250, { min: 1 }),
      maxDelayMS: integer('MONGO_OUTBOX_MAX_DELAY_MS', 60_000, { min: 1 }),
    },
  },

  cursor: {
    maxDocuments: integer('MONGO_CURSOR_MAX_DOCUMENTS'),
    maxBatchBytes: integer('MONGO_CURSOR_MAX_BATCH_BYTES'),
    maxBytes: integer('MONGO_CURSOR_MAX_BYTES'),
    maxQueuedOperations: integer('MONGO_CURSOR_MAX_QUEUED_OPERATIONS'),
    idleTimeoutMS: integer('MONGO_CURSOR_IDLE_TIMEOUT_MS'),
    prefetchBatches: integer('MONGO_CURSOR_PREFETCH_BATCHES', profile === 'enterprise' || production ? 1 : 0, { min: 0, max: 4 }),
  },

  changeStream: {
    maxResumeAttempts: integer('MONGO_CHANGE_STREAM_MAX_RESUME_ATTEMPTS'),
  },

  gridfs: {
    bucketName: string('MONGO_GRIDFS_BUCKET'),
    chunkSizeBytes: integer('MONGO_GRIDFS_CHUNK_SIZE_BYTES'),
    maxBatchBytes: integer('MONGO_GRIDFS_MAX_BATCH_BYTES'),
    maxConcurrentChunks: integer('MONGO_GRIDFS_MAX_CONCURRENT_CHUNKS'),
  },

  observability: {
    enabled: boolean('MONGO_OBSERVABILITY', true),
    metrics: boolean('MONGO_METRICS', true),
    prefix: string('MONGO_METRICS_PREFIX', 'rawnode_mongo'),
    emitEvents: boolean('MONGO_EMIT_EVENTS', true),
    slowMs: integer('MONGO_SLOW_COMMAND_MS', 50),
    redact: boolean('MONGO_REDACT_COMMANDS', true),
    redactFields: list('MONGO_REDACT_FIELDS'),
    logCommands: boolean('MONGO_LOG_COMMANDS', false),
    logSlowCommands: boolean('MONGO_LOG_SLOW_COMMANDS', true),
    logCommandFailures: boolean('MONGO_LOG_COMMAND_FAILURES', true),
    includeStackInDevelopment: boolean('MONGO_INCLUDE_STACK_IN_DEVELOPMENT', true),
    tracingEnabled: boolean('MONGO_TRACING_ENABLED', profile !== 'compat'),
    tracingMaxFinished: integer('MONGO_TRACING_MAX_FINISHED', production ? 512 : 1_024, { min: 1 }),
    flightRecorderEnabled: boolean('MONGO_FLIGHT_RECORDER_ENABLED', profile !== 'compat'),
    flightRecorderMaxItems: integer('MONGO_FLIGHT_RECORDER_MAX_ITEMS', production ? 1_024 : 2_048, { min: 1 }),
    flightRecorderMaxBytes: integer('MONGO_FLIGHT_RECORDER_MAX_BYTES', production ? 8 * 1024 * 1024 : 16 * 1024 * 1024, { min: 1_024 }),
    metricsMaxInstruments: integer('MONGO_METRICS_MAX_INSTRUMENTS', 1_000, { min: 1 }),
    metricsMaxSeries: integer('MONGO_METRICS_MAX_SERIES', 20_000, { min: 1 }),
    metricsMaxSeriesPerInstrument: integer('MONGO_METRICS_MAX_SERIES_PER_INSTRUMENT', 2_000, { min: 1 }),
    metricsMaxLabels: integer('MONGO_METRICS_MAX_LABELS', 16, { min: 0, max: 256 }),
    metricsMaxLabelValueBytes: integer('MONGO_METRICS_MAX_LABEL_VALUE_BYTES', 256, { min: 1 }),
    metricsCardinalityPolicy: string('MONGO_METRICS_CARDINALITY_POLICY', profile === 'strict' ? 'error' : profile === 'compat' ? 'drop' : 'coalesce'),
  },

  health: {
    checkOnBoot: boolean('MONGO_HEALTH_CHECK_ON_BOOT', true),
    ping: boolean('MONGO_HEALTH_PING', true),
    timeoutMS: integer('MONGO_HEALTH_TIMEOUT_MS', 2_000, { min: 1 }),
    connectOnReadiness: boolean('MONGO_CONNECT_ON_READINESS', true),
    includeOptional: boolean('MONGO_HEALTH_INCLUDE_OPTIONAL', false),
  },

  cache: {
    enabled: boolean('MONGO_CACHE_ENABLED', true),
    required: boolean('MONGO_CACHE_REQUIRED', false),
    binding: string('MONGO_CACHE_BINDING', 'cache'),
    store: string('MONGO_CACHE_STORE'),
    prefix: string('MONGO_CACHE_PREFIX', 'rawmongo:qcache'),
    staleSeconds: integer('MONGO_CACHE_STALE_SECONDS', 30),
    negativeTTLSeconds: integer('MONGO_CACHE_NEGATIVE_TTL_SECONDS', 15),
    cloneOnRead: boolean('MONGO_CACHE_CLONE_ON_READ', true),
    cloneOnWrite: boolean('MONGO_CACHE_CLONE_ON_WRITE', true),
  },

  validation: {
    enabled: boolean('MONGO_VALIDATOR_ENABLED', boolean('VALIDATOR_DATABASE', true)),
    required: boolean('MONGO_VALIDATOR_REQUIRED', false),
    binding: string('MONGO_VALIDATOR_BINDING', 'validator.manager'),
    extensionName: string('MONGO_VALIDATOR_EXTENSION', 'rawnode'),
    default: boolean('MONGO_VALIDATOR_DEFAULT', true),
  },

  context: {
    attachToRequest: boolean('MONGO_CONTEXT_ATTACH_TO_REQUEST', true),
    trustConnectionHeader: boolean('MONGO_TRUST_CONNECTION_HEADER', false),
    trustTenantHeader: boolean('MONGO_TRUST_TENANT_HEADER', false),
    connectionHeader: string('MONGO_CONNECTION_HEADER', 'x-mongo-connection'),
    tenantHeader: string('MONGO_TENANT_HEADER', 'x-tenant-id'),
    requestIdHeaders: list('MONGO_REQUEST_ID_HEADERS', ['x-request-id']),
    correlationIdHeaders: list('MONGO_CORRELATION_ID_HEADERS', ['x-correlation-id']),
    traceIdHeaders: list('MONGO_TRACE_ID_HEADERS', ['traceparent', 'x-trace-id']),
  },

  commands: {
    enabled: boolean('MONGO_COMMANDS_ENABLED', true),
    doctor: boolean('MONGO_DOCTOR_COMMAND', true),
    lifecycle: boolean('MONGO_LIFECYCLE_COMMANDS', true),
    migrations: boolean('MONGO_MIGRATION_COMMANDS', true),
  },

  bindings: {
    replaceCanonical: true,
    replaceLegacy: false,
    bindLegacyExports: true,
    bindEnterpriseExports: true,
    bindNamespacedExports: boolean('MONGO_BIND_NAMESPACED_EXPORTS', false),
  },

  extensions: {
    freezeOnBoot: boolean('MONGO_FREEZE_EXTENSIONS', production),
  },

  migrations: {
    path: string('MONGO_MIGRATIONS_PATH', 'database/migrations'),
    profile,
    online: boolean('MONGO_ONLINE_MIGRATIONS', profile !== 'compat'),
    deploymentBarrier: boolean('MONGO_DEPLOYMENT_BARRIER', production),
    deploymentCollection: string('MONGO_DEPLOYMENT_COLLECTION', '_rawmongo_deployments'),
    deploymentHeartbeatMs: integer('MONGO_DEPLOYMENT_HEARTBEAT_MS', 10_000, { min: 1_000 }),
    deploymentStaleMs: integer('MONGO_DEPLOYMENT_STALE_MS', 60_000, { min: 5_000 }),
    onlineCollection: string('MONGO_ONLINE_MIGRATION_COLLECTION', '_rawmongo_online_migrations'),
    backfillCollection: string('MONGO_BACKFILL_COLLECTION', '_rawmongo_backfills'),
    backfillBatchSize: integer('MONGO_BACKFILL_BATCH_SIZE', 500, { min: 1 }),
    backfillLeaseMs: integer('MONGO_BACKFILL_LEASE_MS', 30_000, { min: 1_000 }),
    backfillHeartbeatMs: integer('MONGO_BACKFILL_HEARTBEAT_MS', 10_000, { min: 500 }),
  },

  schemas: {
    path: string('MONGO_SCHEMA_PATH', 'database/schemas'),
    recursive: boolean('MONGO_SCHEMA_RECURSIVE', true),
    maxFiles: integer('MONGO_SCHEMA_MAX_FILES', 5_000, { min: 1 }),
    maxDepth: integer('MONGO_SCHEMA_MAX_DEPTH', 32, { min: 0 }),
    maxFileBytes: integer('MONGO_SCHEMA_MAX_FILE_BYTES', 2 * 1024 * 1024, { min: 1_024 }),
    followSymlinks: boolean('MONGO_SCHEMA_FOLLOW_SYMLINKS', false),
  },

  generation: {
    storage: string('MONGO_GENERATION_STORAGE', 'storage/framework/rawmongo/generation'),
    fsync: boolean('MONGO_GENERATION_FSYNC', true),
    followSymlinks: boolean('MONGO_GENERATION_FOLLOW_SYMLINKS', false),
    lockTimeoutMs: integer('MONGO_GENERATION_LOCK_TIMEOUT_MS', 10_000, { min: 0 }),
    lockStaleMs: integer('MONGO_GENERATION_LOCK_STALE_MS', 60_000, { min: 1_000 }),
  },

  types: {
    output: string('MONGO_TYPES_OUTPUT', 'types/rawmongo-models.d.ts'),
    enforceRoot: boolean('MONGO_TYPES_ENFORCE_ROOT', true),
    maxDefinitions: integer('MONGO_TYPES_MAX_DEFINITIONS', 5_000, { min: 1 }),
    maxOutputBytes: integer('MONGO_TYPES_MAX_OUTPUT_BYTES', 16 * 1024 * 1024, { min: 1_024 }),
    objectIdType: string('MONGO_TYPES_OBJECT_ID_TYPE', 'unknown'),
    longType: string('MONGO_TYPES_LONG_TYPE', 'bigint'),
    decimalType: string('MONGO_TYPES_DECIMAL_TYPE', 'string'),
  },

  // Per-connection runtime overrides can be placed here. They are merged over
  // matching config/database.js connection definitions by connection name.
  connections: {},
});

export default deepFreeze(configuration);
