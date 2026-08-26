'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production' || environment === 'prod';
function string(name, fallback = undefined) { const value = process.env[name]; if (value == null) return fallback; const normalized = String(value).trim(); return normalized || fallback; }
function bool(name, fallback = false) { const value = string(name); if (value == null) return fallback; const normalized = value.toLowerCase(); if (TRUE.has(normalized)) return true; if (FALSE.has(normalized)) return false; return fallback; }
function int(name, fallback, minimum = 0) { const value = Number(process.env[name]); return Number.isSafeInteger(value) && value >= minimum ? value : fallback; }
function csv(name, fallback = []) { const value = string(name); return value == null ? [...fallback] : value.split(',').map((entry) => entry.trim()).filter(Boolean); }
function json(name, fallback = {}) { const value = string(name); if (value == null) return fallback; try { return JSON.parse(value); } catch { return fallback; } }

const redisAvailable = Boolean(string('REDIS_URL') || string('REDIS_HOST'));
const mongoAvailable = Boolean(string('MONGO_URI') || string('MONGO_URL') || string('MONGODB_URI') || string('DB_URL'));
const profile = string('MICROSERVICE_PROFILE', production ? 'production' : 'enterprise');

export default Object.freeze({
  enabled: bool('MICROSERVICE_ENABLED', true),
  profile,
  application: string('MICROSERVICE_APPLICATION', string('APP_NAME', 'rawnode')),
  namespace: string('MICROSERVICE_NAMESPACE', 'default'),
  instanceId: string('MICROSERVICE_INSTANCE_ID'),
  buildId: string('RAWNODE_BUILD_ID', string('RAWNODE_RELEASE')),
  autoStart: bool('MICROSERVICE_AUTO_START', true),
  preferLocal: bool('MICROSERVICE_PREFER_LOCAL', true),
  definitionFiles: csv('MICROSERVICE_DEFINITION_FILES', ['app/Microservices/register.js']),

  discovery: Object.freeze({
    driver: string('MICROSERVICE_DISCOVERY_DRIVER', redisAvailable && production ? 'redis' : 'memory'),
    required: bool('MICROSERVICE_DISCOVERY_REQUIRED', production),
    prefix: string('MICROSERVICE_DISCOVERY_PREFIX', 'rawnode:microservice:'),
    failClosed: bool('MICROSERVICE_DISCOVERY_FAIL_CLOSED', production),
    includeDegraded: bool('MICROSERVICE_DISCOVERY_INCLUDE_DEGRADED', profile === 'compat'),
    cacheTtlMs: int('MICROSERVICE_DISCOVERY_CACHE_MS', 1_000),
    staleWhileRevalidateMs: int('MICROSERVICE_DISCOVERY_STALE_MS', 5_000),
    negativeTtlMs: int('MICROSERVICE_DISCOVERY_NEGATIVE_MS', 500),
    pruneIntervalMs: int('MICROSERVICE_DISCOVERY_PRUNE_MS', 5_000, 100),
    leaseTtlMs: int('MICROSERVICE_LEASE_TTL_MS', 30_000, 1_000),
    renewEveryMs: int('MICROSERVICE_LEASE_RENEW_MS', 10_000, 250),
    maxRenewalFailures: int('MICROSERVICE_LEASE_MAX_FAILURES', 2, 1),
    static: Object.freeze(json('MICROSERVICE_STATIC_ENDPOINTS', {})),
  }),

  registration: Object.freeze({
    enabled: bool('MICROSERVICE_REGISTRATION_ENABLED', true),
    state: 'ready',
    zone: string('RAWNODE_ZONE'),
    region: string('RAWNODE_REGION'),
    weight: int('MICROSERVICE_INSTANCE_WEIGHT', 100, 1),
    tags: Object.freeze(csv('MICROSERVICE_INSTANCE_TAGS')),
    metadata: Object.freeze(json('MICROSERVICE_INSTANCE_METADATA', {})),
    endpoints: Object.freeze(json('MICROSERVICE_ENDPOINTS', {})),
  }),

  contracts: Object.freeze({
    compatibility: string('MICROSERVICE_CONTRACT_COMPATIBILITY', 'major'),
    freeze: bool('MICROSERVICE_FREEZE_CONTRACTS', production),
    maxServices: int('MICROSERVICE_MAX_SERVICES', 10_000, 1),
    maxOperationsPerService: int('MICROSERVICE_MAX_OPERATIONS', 10_000, 1),
    maxManifestBytes: string('MICROSERVICE_MAX_MANIFEST_BYTES', '32mb'),
  }),

  operations: Object.freeze({
    timeoutMs: int('MICROSERVICE_TIMEOUT_MS', 15_000, 1),
    maxPayloadBytes: string('MICROSERVICE_MAX_PAYLOAD_BYTES', '8mb'),
    maxResponseBytes: string('MICROSERVICE_MAX_RESPONSE_BYTES', '16mb'),
    maxMetadataBytes: string('MICROSERVICE_MAX_METADATA_BYTES', '64kb'),
    maxMiddlewareDepth: int('MICROSERVICE_MAX_MIDDLEWARE', 64, 1),
  }),

  clients: Object.freeze({
    balancer: string('MICROSERVICE_BALANCER', 'ewma'),
    localFirst: bool('MICROSERVICE_LOCAL_FIRST', true),
    maxEndpoints: int('MICROSERVICE_MAX_ENDPOINTS', 10_000, 1),
    healthEjectionMs: int('MICROSERVICE_HEALTH_EJECTION_MS', 15_000),
  }),

  retry: Object.freeze({
    enabled: bool('MICROSERVICE_RETRY_ENABLED', true),
    maxAttempts: int('MICROSERVICE_RETRY_ATTEMPTS', 3, 1),
    baseDelayMs: int('MICROSERVICE_RETRY_BASE_MS', 25),
    maxDelayMs: int('MICROSERVICE_RETRY_MAX_MS', 1_000),
    jitter: Number(string('MICROSERVICE_RETRY_JITTER', '0.2')),
    budget: Object.freeze({ capacity: int('MICROSERVICE_RETRY_BUDGET', 100, 1), refillPerSecond: int('MICROSERVICE_RETRY_REFILL', 10) }),
  }),

  circuit: Object.freeze({
    enabled: bool('MICROSERVICE_CIRCUIT_ENABLED', true),
    minimumRequests: int('MICROSERVICE_CIRCUIT_MIN_REQUESTS', 20, 1),
    failureThreshold: Number(string('MICROSERVICE_CIRCUIT_FAILURE_RATIO', '0.5')),
    slowThresholdMs: int('MICROSERVICE_CIRCUIT_SLOW_MS', 2_000),
    slowThreshold: Number(string('MICROSERVICE_CIRCUIT_SLOW_RATIO', '0.5')),
    windowMs: int('MICROSERVICE_CIRCUIT_WINDOW_MS', 30_000, 1),
    openMs: int('MICROSERVICE_CIRCUIT_OPEN_MS', 10_000, 1),
    halfOpenMaxCalls: int('MICROSERVICE_CIRCUIT_HALF_OPEN', 3, 1),
  }),

  bulkhead: Object.freeze({
    enabled: bool('MICROSERVICE_BULKHEAD_ENABLED', true),
    maxConcurrent: int('MICROSERVICE_MAX_CONCURRENT', 256, 1),
    maxQueued: int('MICROSERVICE_MAX_QUEUED', 1_024),
    queueTimeoutMs: int('MICROSERVICE_QUEUE_TIMEOUT_MS', 5_000),
  }),

  idempotency: Object.freeze({
    enabled: bool('MICROSERVICE_IDEMPOTENCY_ENABLED', true),
    driver: string('MICROSERVICE_IDEMPOTENCY_DRIVER', production ? (redisAvailable ? 'redis' : mongoAvailable ? 'rawmongo' : 'memory') : 'memory'),
    collection: string('MICROSERVICE_IDEMPOTENCY_COLLECTION', 'microservice_idempotency'),
    prefix: string('MICROSERVICE_IDEMPOTENCY_PREFIX', 'rawnode:microservice:idempotency:'),
    ttlMs: int('MICROSERVICE_IDEMPOTENCY_TTL_MS', 86_400_000, 1),
    pendingTtlMs: int('MICROSERVICE_IDEMPOTENCY_PENDING_MS', 60_000, 1),
    renewPending: bool('MICROSERVICE_IDEMPOTENCY_RENEW', true),
    renewEveryMs: int('MICROSERVICE_IDEMPOTENCY_RENEW_MS', 20_000, 10),
    pollMs: int('MICROSERVICE_IDEMPOTENCY_POLL_MS', 25, 1),
    maxEntries: int('MICROSERVICE_IDEMPOTENCY_MAX', 100_000, 1),
    requiredForCommands: bool('MICROSERVICE_REQUIRE_IDEMPOTENCY', production),
  }),

  inbox: Object.freeze({
    enabled: bool('MICROSERVICE_INBOX_ENABLED', true),
    driver: string('MICROSERVICE_INBOX_DRIVER', production ? (mongoAvailable ? 'rawmongo' : redisAvailable ? 'redis' : 'memory') : 'memory'),
    collection: string('MICROSERVICE_INBOX_COLLECTION', 'microservice_inbox'),
    prefix: string('MICROSERVICE_INBOX_PREFIX', 'rawnode:microservice:inbox:'),
    ttlMs: int('MICROSERVICE_INBOX_TTL_MS', 86_400_000, 1),
    processingTtlMs: int('MICROSERVICE_INBOX_PROCESSING_MS', 60_000, 1),
    renewProcessing: bool('MICROSERVICE_INBOX_RENEW', true),
    renewEveryMs: int('MICROSERVICE_INBOX_RENEW_MS', 20_000, 10),
    pollMs: int('MICROSERVICE_INBOX_POLL_MS', 25, 1),
    maxEntries: int('MICROSERVICE_INBOX_MAX', 100_000, 1),
  }),
  workflows: Object.freeze({
    enabled: bool('MICROSERVICE_WORKFLOWS_ENABLED', true),
    driver: string('MICROSERVICE_WORKFLOW_DRIVER', production ? (mongoAvailable ? 'rawmongo' : redisAvailable ? 'redis' : 'memory') : 'memory'),
    collection: string('MICROSERVICE_WORKFLOW_COLLECTION', 'microservice_workflows'),
    prefix: string('MICROSERVICE_WORKFLOW_PREFIX', 'rawnode:microservice:workflow:'),
    maxSteps: int('MICROSERVICE_WORKFLOW_MAX_STEPS', 1_000, 1),
    maxConcurrent: int('MICROSERVICE_WORKFLOW_CONCURRENCY', 128, 1),
    retentionMs: int('MICROSERVICE_WORKFLOW_RETENTION_MS', 2_592_000_000, 1),
    leaseTtlMs: int('MICROSERVICE_WORKFLOW_LEASE_TTL_MS', 30_000, 1_000),
    renewEveryMs: int('MICROSERVICE_WORKFLOW_RENEW_MS', 10_000, 250),
    closeTimeoutMs: int('MICROSERVICE_WORKFLOW_CLOSE_MS', 10_000),
    recovery: Object.freeze({
      enabled: bool('MICROSERVICE_WORKFLOW_RECOVERY', production),
      scanEveryMs: int('MICROSERVICE_WORKFLOW_RECOVERY_SCAN_MS', 5_000, 250),
      batchSize: int('MICROSERVICE_WORKFLOW_RECOVERY_BATCH', 50, 1),
    }),
  }),
  deadLetters: Object.freeze({ enabled: bool('MICROSERVICE_DEAD_LETTERS_ENABLED', true), driver: string('MICROSERVICE_DEAD_LETTER_DRIVER', production ? (mongoAvailable ? 'rawmongo' : redisAvailable ? 'redis' : 'memory') : 'memory'), collection: string('MICROSERVICE_DEAD_LETTER_COLLECTION', 'microservice_dead_letters'), prefix: string('MICROSERVICE_DEAD_LETTER_PREFIX', 'rawnode:microservice:dead-letter:'), maxEntries: int('MICROSERVICE_DEAD_LETTER_MAX', 100_000, 1), retentionMs: int('MICROSERVICE_DEAD_LETTER_RETENTION_MS', 2_592_000_000, 1) }),

  security: Object.freeze({
    enabled: bool('MICROSERVICE_SECURITY_ENABLED', production),
    requireSignatures: bool('MICROSERVICE_REQUIRE_SIGNATURES', production),
    keyId: string('MICROSERVICE_KEY_ID', 'microservice-v1'),
    key: string('MICROSERVICE_KEY'),
    trust: Object.freeze(json('MICROSERVICE_TRUST_KEYS', {})),
    clockSkewMs: int('MICROSERVICE_CLOCK_SKEW_MS', 30_000),
    maxAgeMs: int('MICROSERVICE_SIGNATURE_MAX_AGE_MS', 300_000, 1),
    replayTtlMs: int('MICROSERVICE_REPLAY_TTL_MS', 600_000, 1),
    minimumKeyBytes: int('MICROSERVICE_MINIMUM_KEY_BYTES', profile === 'compat' ? 16 : 32, 16),
    failClosedAuthorization: bool('MICROSERVICE_AUTHORIZATION_FAIL_CLOSED', production),
  }),

  observability: Object.freeze({ enabled: bool('MICROSERVICE_METRICS_ENABLED', true), prefix: string('MICROSERVICE_METRICS_PREFIX', 'rawnode_microservice'), historyLimit: int('MICROSERVICE_HISTORY_LIMIT', 1_024), maxSeries: int('MICROSERVICE_MAX_SERIES', 16_384, 1), slowMs: int('MICROSERVICE_SLOW_MS', 250), recordPayloads: bool('MICROSERVICE_RECORD_PAYLOADS', false) }),
  http: Object.freeze({ enabled: bool('MICROSERVICE_HTTP_ENABLED', true), path: string('MICROSERVICE_HTTP_PATH', '/_rawnode/microservice/:service/:operation'), healthPath: string('MICROSERVICE_HEALTH_PATH', '/_rawnode/microservice/health'), manifestPath: string('MICROSERVICE_MANIFEST_PATH', '/_rawnode/microservice/manifest'), exposeInternalRoutes: bool('MICROSERVICE_EXPOSE_INTERNAL_ROUTES', !production), maxSockets: int('MICROSERVICE_HTTP_MAX_SOCKETS', 1_024, 1), keepAlive: bool('MICROSERVICE_HTTP_KEEP_ALIVE', true) }),
  events: Object.freeze({
    enabled: bool('MICROSERVICE_EVENTS_ENABLED', true),
    durable: bool('MICROSERVICE_EVENTS_DURABLE', false),
    prefix: string('MICROSERVICE_EVENT_PREFIX', 'microservice'),
    outboxBinding: string('MICROSERVICE_EVENT_OUTBOX_BINDING'),
  }),
  studio: Object.freeze({ enabled: bool('MICROSERVICE_STUDIO_ENABLED', !production), mutations: bool('MICROSERVICE_STUDIO_MUTATIONS', false) }),
  shutdown: Object.freeze({ drainTimeoutMs: int('MICROSERVICE_DRAIN_TIMEOUT_MS', 15_000), closeTimeoutMs: int('MICROSERVICE_CLOSE_TIMEOUT_MS', 10_000) }),
});
