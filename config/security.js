'use strict';

/**
 * RawNode Security control-plane configuration.
 *
 * This file contains no secrets by default. Production deployments should
 * inject independent keys for audit chaining, fingerprints, cluster messages,
 * and deployment attestations. Never reuse JWT, session, or APP_KEY material
 * unless the application explicitly derives purpose-separated subkeys first.
 */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function bool(name, fallback = false) {
  const value = string(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function integer(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

function number(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= minimum && value <= maximum ? value : fallback;
}

function csv(name, fallback = []) {
  const value = string(name);
  return value === undefined
    ? [...fallback]
    : value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function json(name, fallback) {
  const value = string(name);
  if (value === undefined) return fallback;
  try { return JSON.parse(value); }
  catch { return fallback; }
}

const profile = string('SECURITY_PROFILE', production ? 'production' : 'enterprise');
const redisAvailable = Boolean(string('REDIS_HOST') || string('REDIS_URL'));
const rawmongoAvailable = Boolean(
  string('MONGO_URI')
  || string('MONGO_URL')
  || string('MONGODB_URI')
  || string('DB_URL')
);
const defaultAuditSinks = production
  ? (rawmongoAvailable ? ['rawmongo'] : ['jsonl'])
  : ['memory'];

export default Object.freeze({
  enabled: bool('SECURITY_ENABLED', true),
  profile,
  environment,
  failFast: bool('SECURITY_FAIL_FAST', production),
  bootSummary: bool('SECURITY_BOOT_SUMMARY', production),

  discovery: Object.freeze({
    builtIn: bool('SECURITY_DISCOVER_BUILTIN', true),
    tagged: bool('SECURITY_DISCOVER_TAGGED', true),
    tag: string('SECURITY_SERVICE_TAG', 'security'),
    adapterTag: string('SECURITY_CAPABILITY_TAG', 'security.capability'),
    freezeInProduction: bool('SECURITY_FREEZE_REGISTRIES', production),
  }),

  posture: Object.freeze({
    enabled: bool('SECURITY_POSTURE_ENABLED', true),
    cacheTtlMs: string('SECURITY_POSTURE_CACHE_TTL', '30s'),
    timeoutMs: string('SECURITY_POSTURE_TIMEOUT', '10s'),
    concurrency: integer('SECURITY_POSTURE_CONCURRENCY', 8, 1, 256),
    historyLimit: integer('SECURITY_POSTURE_HISTORY', 64, 1, 10_000),
    runOnBoot: bool('SECURITY_POSTURE_ON_BOOT', production),
    diagnosticsOnBoot: bool('SECURITY_POSTURE_DIAGNOSTICS_ON_BOOT', false),
    lightweightOnBoot: bool('SECURITY_POSTURE_LIGHTWEIGHT_ON_BOOT', true),
    exposeEvidence: bool('SECURITY_POSTURE_EXPOSE_EVIDENCE', !production),
  }),

  audit: Object.freeze({
    enabled: bool('SECURITY_AUDIT_ENABLED', true),
    required: bool('SECURITY_AUDIT_REQUIRED', production),
    failClosed: bool('SECURITY_AUDIT_FAIL_CLOSED', production),
    sinks: csv('SECURITY_AUDIT_SINKS', defaultAuditSinks),
    queueMaxItems: integer('SECURITY_AUDIT_QUEUE_ITEMS', 10_000, 1),
    queueMaxBytes: string('SECURITY_AUDIT_QUEUE_BYTES', '16mb'),
    batchSize: integer('SECURITY_AUDIT_BATCH_SIZE', 100, 1, 10_000),
    flushIntervalMs: string('SECURITY_AUDIT_FLUSH_INTERVAL', production ? '250ms' : '1s'),
    flushTimeoutMs: string('SECURITY_AUDIT_FLUSH_TIMEOUT', '5s'),
    jsonlSyncOnFlush: bool('SECURITY_AUDIT_JSONL_SYNC', false),
    maxLineBytes: string('SECURITY_AUDIT_MAX_LINE_BYTES', '1mb'),
    verifyMaxEntries: integer('SECURITY_AUDIT_VERIFY_MAX_ENTRIES', 10_000_000, 1),
    overflow: string('SECURITY_AUDIT_OVERFLOW', production ? 'block' : 'drop-new'),
    flushOnCritical: bool('SECURITY_AUDIT_FLUSH_CRITICAL', true),
    memoryLimit: integer('SECURITY_AUDIT_MEMORY_LIMIT', 5_000, 1),
    chain: Object.freeze({
      enabled: bool('SECURITY_AUDIT_CHAIN_ENABLED', true),
      key: string('SECURITY_AUDIT_CHAIN_KEY'),
      keyId: string('SECURITY_AUDIT_CHAIN_KEY_ID', 'security-audit-v1'),
      stream: string('SECURITY_AUDIT_CHAIN_STREAM', 'application'),
      algorithm: 'hmac-sha256',
    }),
    redaction: Object.freeze({
      maxDepth: integer('SECURITY_REDACTION_MAX_DEPTH', 16, 1, 128),
      maxKeys: integer('SECURITY_REDACTION_MAX_KEYS', 2_048, 1),
      maxStringBytes: integer('SECURITY_REDACTION_MAX_STRING_BYTES', 4_096, 1),
      replacement: string('SECURITY_REDACTION_REPLACEMENT', '[redacted]'),
      extraKeys: csv('SECURITY_REDACTION_KEYS'),
    }),
    logger: Object.freeze({
      minSeverity: string('SECURITY_AUDIT_LOGGER_MIN_SEVERITY', 'high'),
      structured: bool('SECURITY_AUDIT_LOGGER_STRUCTURED', false),
      includeEvidence: bool('SECURITY_AUDIT_LOGGER_INCLUDE_EVIDENCE', false),
      level: string('SECURITY_AUDIT_LOGGER_LEVEL', 'info'),
    }),
  }),

  eventBridge: Object.freeze({
    enabled: bool('SECURITY_EVENT_BRIDGE_ENABLED', production),
    includeRoutine: bool('SECURITY_EVENT_INCLUDE_ROUTINE', false),
    minSeverity: string('SECURITY_EVENT_MIN_SEVERITY', 'medium'),
    patterns: Object.freeze(csv('SECURITY_EVENT_PATTERNS', [
      'auth:**', 'access:**', 'jwt:**', 'session:**', 'http:**', 'ws:**', 'websocket:**',
      'tcp:**', 'udp:**', 'unified:**', 'live:**', 'sdspa:**', 'editor:**', 'payment:**',
      'phone:**', 'mail:**', 'config:**', 'dotenv:**', 'fs:**', 'cache:**',
    ])),
    include: Object.freeze(csv('SECURITY_EVENT_INCLUDE')),
    exclude: Object.freeze(csv('SECURITY_EVENT_EXCLUDE', [
      'http:request:received', 'http:request:dispatching', 'http:response:sent',
      'http:response:finished', 'http:response:closed', 'http:request:completed',
      'cache:hit', 'cache:miss', 'cache:get', 'cache:set', '**:heartbeat', '**:heartbeat:**',
      '**:health', '**:health:**', '**:metrics', '**:metrics:**', '**:debug', '**:debug:**',
      '**:tick', '**:tick:**',
    ])),
    queueMaxItems: integer('SECURITY_EVENT_QUEUE_ITEMS', 2_048, 1),
    batchSize: integer('SECURITY_EVENT_BATCH_SIZE', 64, 1, 10_000),
    maxArgs: integer('SECURITY_EVENT_MAX_ARGS', 8, 1, 64),
    maxPayloadDepth: integer('SECURITY_EVENT_MAX_DEPTH', 5, 1, 32),
    maxPayloadKeys: integer('SECURITY_EVENT_MAX_KEYS', 96, 1, 4_096),
    maxArrayItems: integer('SECURITY_EVENT_MAX_ARRAY_ITEMS', 32, 1, 4_096),
    maxStringBytes: integer('SECURITY_EVENT_MAX_STRING_BYTES', 1_024, 16, 1_048_576),
    maxPayloadBytes: string('SECURITY_EVENT_MAX_PAYLOAD_BYTES', '32kb'),
    overflow: string('SECURITY_EVENT_OVERFLOW', 'drop-new'),
    drainOnClose: bool('SECURITY_EVENT_DRAIN_ON_CLOSE', true),
  }),

  admission: Object.freeze({
    enabled: bool('SECURITY_ADMISSION_ENABLED', true),
    driver: string('SECURITY_ADMISSION_DRIVER', redisAvailable && production ? 'redis' : 'memory'),
    binding: string('SECURITY_ADMISSION_BINDING'),
    prefix: string('SECURITY_ADMISSION_PREFIX', 'rawnode:security:admission:'),
    maxEntries: integer('SECURITY_ADMISSION_MAX_ENTRIES', 100_000, 1),
    pruneIntervalMs: string('SECURITY_ADMISSION_PRUNE_INTERVAL', '30s'),
    failClosed: bool('SECURITY_ADMISSION_FAIL_CLOSED', production),
    default: Object.freeze({
      capacity: number('SECURITY_ADMISSION_CAPACITY', 120, 1),
      refillPerSecond: number('SECURITY_ADMISSION_REFILL_PER_SECOND', 2, 0),
      cost: number('SECURITY_ADMISSION_COST', 1, 0.000001),
    }),
    policies: Object.freeze(json('SECURITY_ADMISSION_POLICIES', [])),
  }),

  concurrency: Object.freeze({
    maxKeys: integer('SECURITY_CONCURRENCY_MAX_KEYS', 10_000, 1),
    defaultLimit: integer('SECURITY_CONCURRENCY_LIMIT', 64, 1),
    maxQueuedPerKey: integer('SECURITY_CONCURRENCY_MAX_QUEUED', 1_000, 0),
    defaultTimeoutMs: string('SECURITY_CONCURRENCY_TIMEOUT', '10s'),
  }),

  risk: Object.freeze({
    enabled: bool('SECURITY_RISK_ENABLED', true),
    maxPrincipals: integer('SECURITY_RISK_MAX_PRINCIPALS', 100_000, 1),
    decayHalfLifeMs: string('SECURITY_RISK_DECAY_HALF_LIFE', '15m'),
    retentionMs: string('SECURITY_RISK_RETENTION', '24h'),
    challengeAt: number('SECURITY_RISK_CHALLENGE_AT', profile === 'production' ? 45 : 55, 0, 100),
    denyAt: number('SECURITY_RISK_DENY_AT', profile === 'production' ? 70 : 80, 0, 100),
    quarantineAt: number('SECURITY_RISK_QUARANTINE_AT', profile === 'production' ? 90 : 95, 0, 100),
  }),

  threat: Object.freeze({
    enabled: bool('SECURITY_THREAT_ENABLED', true),
    windowMs: string('SECURITY_THREAT_WINDOW', '10m'),
    maxSignals: integer('SECURITY_THREAT_MAX_SIGNALS', 100_000, 1),
    autoIncident: bool('SECURITY_THREAT_AUTO_INCIDENT', true),
  }),

  incidents: Object.freeze({
    enabled: bool('SECURITY_INCIDENTS_ENABLED', true),
    driver: string('SECURITY_INCIDENT_DRIVER', rawmongoAvailable && production ? 'rawmongo' : 'memory'),
    binding: string('SECURITY_INCIDENT_BINDING'),
    collection: string('SECURITY_INCIDENT_COLLECTION', 'security_incidents'),
    maxItems: integer('SECURITY_INCIDENT_MAX_ITEMS', 100_000, 1),
    autoContain: bool('SECURITY_INCIDENT_AUTO_CONTAIN', false),
    actionTimeoutMs: string('SECURITY_INCIDENT_ACTION_TIMEOUT', '15s'),
    failFastActions: bool('SECURITY_INCIDENT_FAIL_FAST_ACTIONS', false),
  }),

  quarantine: Object.freeze({
    enabled: bool('SECURITY_QUARANTINE_ENABLED', true),
    driver: string('SECURITY_QUARANTINE_DRIVER', redisAvailable && production ? 'redis' : (rawmongoAvailable && production ? 'rawmongo' : 'memory')),
    binding: string('SECURITY_QUARANTINE_BINDING'),
    prefix: string('SECURITY_QUARANTINE_PREFIX', 'rawnode:security:quarantine:'),
    collection: string('SECURITY_QUARANTINE_COLLECTION', 'security_quarantine'),
    failClosed: bool('SECURITY_QUARANTINE_FAIL_CLOSED', production),
    maxListLimit: integer('SECURITY_QUARANTINE_MAX_LIST_LIMIT', 10_000, 1, 100_000),
    defaultTtlMs: string('SECURITY_QUARANTINE_TTL', '1h'),
    maxItems: integer('SECURITY_QUARANTINE_MAX_ITEMS', 100_000, 1),
  }),

  cluster: Object.freeze({
    enabled: bool('SECURITY_CLUSTER_ENABLED', false),
    binding: string('SECURITY_CLUSTER_BINDING'),
    channel: string('SECURITY_CLUSTER_CHANNEL', 'rawnode:security:control'),
    namespace: string('SECURITY_CLUSTER_NAMESPACE', string('APP_NAME', 'default')),
    key: string('SECURITY_CLUSTER_KEY'),
    signed: bool('SECURITY_CLUSTER_SIGNED', true),
    failClosed: bool('SECURITY_CLUSTER_FAIL_CLOSED', production),
    maxBytes: string('SECURITY_CLUSTER_MAX_BYTES', '256kb'),
    clockSkewMs: string('SECURITY_CLUSTER_CLOCK_SKEW', '30s'),
    nonceTtlMs: string('SECURITY_CLUSTER_NONCE_TTL', '2m'),
    maxNonces: integer('SECURITY_CLUSTER_MAX_NONCES', 100_000, 1),
  }),

  keys: Object.freeze({
    enabled: bool('SECURITY_KEYS_ENABLED', true),
    discoverOnBoot: bool('SECURITY_KEYS_DISCOVER_ON_BOOT', production),
    fingerprintKey: string('SECURITY_FINGERPRINT_KEY'),
    references: Object.freeze(json('SECURITY_KEY_REFERENCES', [])),
    warnBeforeExpiryMs: string('SECURITY_KEYS_WARN_BEFORE_EXPIRY', '14d'),
    maxReferences: integer('SECURITY_KEYS_MAX_REFERENCES', 10_000, 1),
  }),

  context: Object.freeze({
    attachProperty: string('SECURITY_CONTEXT_PROPERTY', 'security'),
    trustForwardedHeaders: bool('SECURITY_TRUST_FORWARDED_HEADERS', false),
    trustTenantHeaders: bool('SECURITY_TRUST_TENANT_HEADERS', false),
    trustDeviceHeaders: bool('SECURITY_TRUST_DEVICE_HEADERS', false),
    tenantHeaders: Object.freeze(csv('SECURITY_TENANT_HEADERS', ['x-tenant-id'])),
    requestIdHeaders: Object.freeze(csv('SECURITY_REQUEST_ID_HEADERS', ['x-request-id', 'x-correlation-id'])),
    fingerprintKey: string('SECURITY_CONTEXT_FINGERPRINT_KEY', string('SECURITY_FINGERPRINT_KEY')),
    includeUserAgent: bool('SECURITY_CONTEXT_INCLUDE_USER_AGENT', false),
    includeIdentityNames: bool('SECURITY_CONTEXT_INCLUDE_IDENTITY_NAMES', false),
    includeIdentityIds: bool('SECURITY_CONTEXT_INCLUDE_IDENTITY_IDS', false),
  }),

  metrics: Object.freeze({
    enabled: bool('SECURITY_METRICS_ENABLED', true),
    prefix: string('SECURITY_METRICS_PREFIX', 'rawnode_security'),
    maxSeries: integer('SECURITY_METRICS_MAX_SERIES', 4_096, 64),
    historyLimit: integer('SECURITY_METRICS_HISTORY', 512, 0),
  }),

  health: Object.freeze({
    timeoutMs: string('SECURITY_HEALTH_TIMEOUT', '5s'),
    requirePosture: bool('SECURITY_HEALTH_REQUIRE_POSTURE', production),
  }),

  studio: Object.freeze({
    enabled: bool('SECURITY_STUDIO_ENABLED', false),
    mutations: bool('SECURITY_STUDIO_MUTATIONS', false),
    mutationToken: string('SECURITY_STUDIO_MUTATION_TOKEN'),
    internalRoutes: bool('SECURITY_STUDIO_INTERNAL_ROUTES', false),
    requireLocal: bool('SECURITY_STUDIO_REQUIRE_LOCAL', true),
    prefix: string('SECURITY_STUDIO_PREFIX', '/_rawnode/security'),
  }),

  attestation: Object.freeze({
    enabled: bool('SECURITY_ATTESTATION_ENABLED', true),
    key: string('SECURITY_ATTESTATION_KEY'),
    keyId: string('SECURITY_ATTESTATION_KEY_ID', 'security-attestation-v1'),
    issuer: string('SECURITY_ATTESTATION_ISSUER', string('APP_NAME', 'rawnode')),
    ttlMs: string('SECURITY_ATTESTATION_TTL', '15m'),
    maxTtlMs: string('SECURITY_ATTESTATION_MAX_TTL', '24h'),
    clockSkewMs: string('SECURITY_ATTESTATION_CLOCK_SKEW', '30s'),
  }),

  flightRecorder: Object.freeze({
    enabled: bool('SECURITY_FLIGHT_RECORDER', true),
    maxItems: integer('SECURITY_FLIGHT_MAX_ITEMS', 1_000, 1),
    maxBytes: string('SECURITY_FLIGHT_MAX_BYTES', '8mb'),
  }),

  limits: Object.freeze({
    maxContextBytes: string('SECURITY_MAX_CONTEXT_BYTES', '128kb'),
    maxEventBytes: string('SECURITY_MAX_EVENT_BYTES', '256kb'),
    maxEvidenceBytes: string('SECURITY_MAX_EVIDENCE_BYTES', '512kb'),
    maxPolicyCount: integer('SECURITY_MAX_POLICIES', 10_000, 1),
    maxCapabilityCount: integer('SECURITY_MAX_CAPABILITIES', 1_000, 1),
    maxIncidentActions: integer('SECURITY_MAX_INCIDENT_ACTIONS', 100, 1),
  }),
});
