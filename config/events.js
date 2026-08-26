
'use strict';

// config/events.js
// RawNode Events — compatibility-first local defaults with bounded production profiles.

const EVENT_NAMES = Object.freeze({
  USER_REGISTERED: 'user:registered',
  ORDER_PAID: 'billing:order:paid',
});

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.max(minimum, Math.trunc(value)) : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return [...fallback];
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';
const testing = environment === 'test';
const requestedProfile = String(process.env.EVENTS_PROFILE || (production ? 'production' : 'compat')).toLowerCase();
const strictProfile = ['production', 'strict', 'enterprise'].includes(requestedProfile);

export default {
  enabled: bool('EVENTS_ENABLED', true),
  profile: requestedProfile,
  global: bool('EVENTS_GLOBAL', true),
  globalKey: process.env.EVENTS_GLOBAL_KEY || 'events',
  failFast: bool('EVENTS_FAIL_FAST', production),
  strictConfig: bool('EVENTS_STRICT_CONFIG', production),
  dynamicRegistration: bool('EVENTS_DYNAMIC_REGISTRATION', true),
  freezeListeners: bool('EVENTS_FREEZE_LISTENERS', false),

  provider: {
    enabled: bool('EVENTS_ENABLED', true),
    profile: requestedProfile,
    global: bool('EVENTS_GLOBAL', true),
    globalKey: process.env.EVENTS_GLOBAL_KEY || 'events',
    failFast: bool('EVENTS_FAIL_FAST', production),
    strictConfig: bool('EVENTS_STRICT_CONFIG', production),
    bootSummary: bool('EVENTS_BOOT_SUMMARY', true),
    healthCheckOnBoot: bool('EVENTS_HEALTH_CHECK_ON_BOOT', production),
    doctorOnBoot: bool('EVENTS_DOCTOR_ON_BOOT', false),
    doctorFailFast: bool('EVENTS_DOCTOR_FAIL_FAST', production),
    registerCommands: bool('EVENTS_REGISTER_COMMANDS', true),
    registerAliases: bool('EVENTS_REGISTER_ALIASES', true),
    dynamicRegistration: bool('EVENTS_DYNAMIC_REGISTRATION', true),
    freezeListeners: bool('EVENTS_FREEZE_LISTENERS', false),
    rollbackOnBootFailure: bool('EVENTS_ROLLBACK_ON_BOOT_FAILURE', true),
    duplicateListeners: process.env.EVENTS_DUPLICATE_LISTENERS || 'allow',
    readyTimeoutMs: int('EVENTS_READY_TIMEOUT_MS', 15_000, 1),
    shutdownTimeoutMs: int('EVENTS_SHUTDOWN_TIMEOUT_MS', 30_000),
    closeTimeoutMs: int('EVENTS_PROVIDER_CLOSE_TIMEOUT_MS', 35_000, 1),
    closeListenerInstances: bool('EVENTS_CLOSE_LISTENER_INSTANCES', true),
    closeExternalDispatcher: bool('EVENTS_CLOSE_EXTERNAL_DISPATCHER', false),
    closeExternalSubsystems: bool('EVENTS_CLOSE_EXTERNAL_SUBSYSTEMS', false),
  },

  bus: {
    profile: requestedProfile,

    // Keep dot-based protocol events fully compatible unless explicitly normalized.
    normalizeDot: bool('EVENTS_NORMALIZE_DOT', false),
    logEvents: bool('EVENTS_LOG', false),

    listeners: {
      // Current development behavior remains effectively unlimited. Production is bounded.
      maxPerEvent: int('EVENTS_MAX_LISTENERS_PER_EVENT', production ? 5_000 : 0),
      maxTotal: int('EVENTS_MAX_LISTENERS_TOTAL', production ? 100_000 : 0),
      maxPatterns: int('EVENTS_MAX_PATTERNS', production ? 10_000 : 5_000),
      maxPerPattern: int('EVENTS_MAX_LISTENERS_PER_PATTERN', production ? 1_000 : 5_000),
      maxAny: int('EVENTS_MAX_ANY_LISTENERS', production ? 1_000 : 5_000),
      planCacheMax: int('EVENTS_PLAN_CACHE', production ? 4_096 : 1_024),
    },

    // Preserve the existing 200-entry replay behavior while adding total, byte, and TTL ceilings.
    history: {
      maxEntriesPerEvent: int('EVENTS_HISTORY_PER_EVENT', int('EVENTS_HISTORY_LIMIT', 200)),
      maxEventNames: int('EVENTS_HISTORY_EVENT_NAMES', 1_024),
      maxEntriesTotal: int('EVENTS_HISTORY_ENTRIES', 100_000),
      maxBytes: int('EVENTS_HISTORY_BYTES', 64 * 1024 * 1024),
      maxPayloadBytes: int('EVENTS_HISTORY_PAYLOAD_BYTES', 256 * 1024),
      ttlMs: int('EVENTS_HISTORY_TTL_MS', 60 * 60 * 1_000),
      clonePolicy: process.env.EVENTS_HISTORY_MODE || (production ? 'shallow' : 'reference'),
      allow: csv('EVENTS_HISTORY_ALLOW', ['user:**', 'billing:**', 'http:**']),
      deny: csv('EVENTS_HISTORY_DENY', ['internal:**']),
    },

    deferred: {
      maxItems: int('EVENTS_DEFERRED_MAX_ITEMS', production ? 100_000 : 0),
      maxBytes: int('EVENTS_DEFERRED_MAX_BYTES', production ? 64 * 1024 * 1024 : 0),
      maxInFlight: int('EVENTS_DEFERRED_CONCURRENCY', production ? 32 : 1, 1),
      budgetMs: int('EVENTS_DEFERRED_BUDGET_MS', 4),
      maxPerSlice: int('EVENTS_DEFERRED_MAX_PER_SLICE', 256, 1),
      overflow: process.env.EVENTS_DEFERRED_OVERFLOW || (production ? 'drop-oldest' : 'reject'),
      awaitTasks: bool('EVENTS_DEFERRED_AWAIT_TASKS', false),
    },

    context: { enabled: bool('EVENTS_CONTEXT', true) },

    metrics: {
      enabled: bool('EVENTS_METRICS', true),
      prefix: process.env.EVENTS_METRICS_PREFIX || 'rawnode_events',
      maxSeries: int('EVENTS_METRICS_SERIES', 2_048, 1),
      slowMs: int('EVENTS_SLOW_MS', 25),
    },

    diagnostics: {
      enabled: bool('EVENTS_DIAGNOSTICS', false),
      historyLimit: int('EVENTS_DIAGNOSTICS_HISTORY', 256),
      maxHistoryBytes: int('EVENTS_DIAGNOSTICS_BYTES', 4 * 1024 * 1024),
      publishChannel: bool('EVENTS_DIAGNOSTICS_CHANNEL', true),
    },

    security: {
      strictNames: bool('EVENTS_STRICT_NAMES', strictProfile),
      maxEventNameBytes: int('EVENTS_MAX_NAME_BYTES', strictProfile ? 512 : 0),
      maxSegments: int('EVENTS_MAX_SEGMENTS', strictProfile ? 32 : 0),
      maxPatternBytes: int('EVENTS_MAX_PATTERN_BYTES', strictProfile ? 4_096 : 0),
      maxDispatchPayloadBytes: int('EVENTS_MAX_PAYLOAD_BYTES', strictProfile ? 16 * 1024 * 1024 : 0),
      maxContextBytes: int('EVENTS_MAX_CONTEXT_BYTES', strictProfile ? 64 * 1024 : 0),
      blockControlChars: bool('EVENTS_BLOCK_CONTROL_CHARS', strictProfile),
      namespaceAllow: csv('EVENTS_NAMESPACE_ALLOW', []),
      namespaceDeny: csv('EVENTS_NAMESPACE_DENY', []),
    },

    contracts: {
      autoValidate: bool('EVENTS_CONTRACT_AUTO_VALIDATE', production),
    },

    dispatch: {
      errorPolicy: process.env.EVENTS_ERROR_POLICY || 'isolate',
    },

    lifecycle: {
      shutdownTimeoutMs: int('EVENTS_SHUTDOWN_TIMEOUT_MS', 30_000),
      forceOnTimeout: bool('EVENTS_FORCE_SHUTDOWN_TIMEOUT', production),
    },
  },

  contracts: {
    maxEvents: int('EVENTS_CONTRACT_MAX_EVENTS', 10_000, 1),
    maxVersionsPerEvent: int('EVENTS_CONTRACT_MAX_VERSIONS', 100, 1),
    definitions: {},
  },

  codecs: {
    maxCodecs: int('EVENTS_CODEC_MAX', 1_000, 1),
    definitions: {},
  },

  // Existing application listeners are preserved unchanged.
  listeners: {
    [EVENT_NAMES.USER_REGISTERED]: [
      '@listeners/SendWelcomeEmail',
    ],

    [EVENT_NAMES.ORDER_PAID]: [
      '@listeners/AuditBillingEvents@onPaid',
    ],

    'http:*': [
      '@listeners/LogHttpLifecycle@onRequest',
    ],

    'http:response:*': [
      '@listeners/LogHttpLifecycle@onFinished',
    ],

    'user:**': [
      { listener: '@listeners/UserDomainAudit', priority: -50 },
    ],

    '*': [
      { listener: '@listeners/DebugAnyEvent', priority: -999 },
    ],
  },

  subscribers: [],

  lifecycle: {
    enabled: bool('EVENTS_CONTAINER_LIFECYCLE', true),
    includeEventBindings: bool('EVENTS_CONTAINER_INCLUDE_EVENT_BINDINGS', false),
    exclude: csv('EVENTS_CONTAINER_EXCLUDE', []),
  },

  health: {
    register: bool('EVENTS_HEALTH_REGISTER', true),
    required: bool('EVENTS_HEALTH_REQUIRED', false),
    binding: process.env.EVENTS_HEALTH_BINDING || 'health',
    name: process.env.EVENTS_HEALTH_NAME || 'events',
    critical: bool('EVENTS_HEALTH_CRITICAL', production),
    timeoutMs: int('EVENTS_HEALTH_TIMEOUT_MS', 5_000, 1),
  },

  broadcasting: {
    enabled: bool('EVENTS_BROADCASTING', false),
    required: bool('EVENTS_BROADCAST_REQUIRED', false),
    auto: bool('EVENTS_BROADCAST_AUTO', false),
    listen: bool('EVENTS_BROADCAST_LISTEN', false),
    errorPolicy: process.env.EVENTS_BROADCAST_ERROR_POLICY || 'isolate',
    defaultChannel: process.env.EVENTS_BROADCAST_CHANNEL || 'global',
    transports: {},
  },

  bridge: {
    redis: {
      enabled: bool('EVENTS_REDIS', false),
      required: bool('EVENTS_REDIS_REQUIRED', false),
      allowInTests: bool('EVENTS_REDIS_IN_TESTS', false),
      channel: process.env.EVENTS_REDIS_CHANNEL || 'rawnode:events',
      namespace: process.env.EVENTS_REDIS_NAMESPACE || 'default',
      nodeId: process.env.NODE_ID || undefined,
      allow: csv('EVENTS_REDIS_ALLOW', ['user:**', 'billing:**']),
      deny: csv('EVENTS_REDIS_DENY', ['internal:**', 'container:**', 'http:**', 'ws:**', 'tcp:**', 'udp:**']),
      connectTimeoutMs: int('EVENTS_REDIS_CONNECT_TIMEOUT_MS', 10_000, 1),
      publishTimeoutMs: int('EVENTS_REDIS_PUBLISH_TIMEOUT_MS', 5_000, 1),
      limits: {
        maxPacketBytes: int('EVENTS_REDIS_PACKET_BYTES', 1024 * 1024, 1),
        maxEventNameBytes: int('EVENTS_REDIS_NAME_BYTES', 512, 1),
        maxArgs: int('EVENTS_REDIS_MAX_ARGS', 128, 1),
      },
      queue: {
        maxItems: int('EVENTS_REDIS_QUEUE_ITEMS', 10_000, 1),
        maxBytes: int('EVENTS_REDIS_QUEUE_BYTES', 16 * 1024 * 1024, 1),
        overflow: process.env.EVENTS_REDIS_OVERFLOW || 'drop-oldest',
        maxAttempts: int('EVENTS_REDIS_QUEUE_ATTEMPTS', 3, 1),
        retryDelayMs: int('EVENTS_REDIS_RETRY_DELAY_MS', 250, 1),
      },
      seen: {
        maxItems: int('EVENTS_REDIS_SEEN_ITEMS', 50_000, 1),
        ttlMs: int('EVENTS_REDIS_SEEN_TTL_MS', 60_000, 1),
      },
      circuit: {
        failureThreshold: int('EVENTS_REDIS_CIRCUIT_THRESHOLD', 5, 1),
        openMs: int('EVENTS_REDIS_CIRCUIT_OPEN_MS', 2_000, 1),
      },
      protocol: {
        publishVersion: int('EVENTS_REDIS_PROTOCOL_VERSION', 2, 1),
        acceptedVersions: [1, 2],
        secret: process.env.EVENTS_REDIS_SECRET || undefined,
        acceptUnsignedV1: bool('EVENTS_REDIS_ACCEPT_UNSIGNED_V1', true),
        ttlMs: int('EVENTS_REDIS_TTL_MS', 60_000),
        maxHops: int('EVENTS_REDIS_MAX_HOPS', 4, 1),
        maxClockSkewMs: int('EVENTS_REDIS_CLOCK_SKEW_MS', 30_000),
      },
    },
  },

  durable: {
    driver: process.env.EVENTS_OUTBOX_DRIVER || process.env.EVENTS_PERSISTENCE_DRIVER || (production ? 'auto' : 'memory'),
    enabled: bool('EVENTS_DURABLE', false),
    required: bool('EVENTS_DURABLE_REQUIRED', false),
    autoStart: bool('EVENTS_DURABLE_AUTO_START', true),
    drainOnShutdown: bool('EVENTS_OUTBOX_DRAIN_ON_SHUTDOWN', true),
    allowMemoryInProduction: bool('EVENTS_OUTBOX_ALLOW_MEMORY_PRODUCTION', false),
    storeBinding: process.env.EVENTS_OUTBOX_STORE_BINDING || 'events.outbox.store',
    transportBinding: process.env.EVENTS_DURABLE_TRANSPORT_BINDING || 'events.durable.transport',
    maxAttempts: int('EVENTS_DURABLE_ATTEMPTS', 10, 1),
    memory: {
      maxItems: int('EVENTS_OUTBOX_ITEMS', 100_000, 1),
      maxBytes: int('EVENTS_OUTBOX_BYTES', 128 * 1024 * 1024, 1),
      overflow: process.env.EVENTS_OUTBOX_OVERFLOW || 'reject',
    },
    publisher: {
      batchSize: int('EVENTS_OUTBOX_BATCH', 100, 1),
      concurrency: int('EVENTS_OUTBOX_CONCURRENCY', 8, 1),
      leaseMs: int('EVENTS_OUTBOX_LEASE_MS', 30_000, 1),
      pollMs: int('EVENTS_OUTBOX_POLL_MS', 250, 1),
      retryBaseMs: int('EVENTS_OUTBOX_RETRY_BASE_MS', 100, 1),
      retryMaxMs: int('EVENTS_OUTBOX_RETRY_MAX_MS', 30_000, 1),
    },
  },

  queue: {
    enabled: bool('EVENTS_QUEUE', false),
    required: bool('EVENTS_QUEUE_REQUIRED', false),
    maxItems: int('EVENTS_QUEUE_ITEMS', 100_000, 1),
    maxBytes: int('EVENTS_QUEUE_BYTES', 64 * 1024 * 1024, 1),
    concurrency: int('EVENTS_QUEUE_CONCURRENCY', 8, 1),
    attempts: int('EVENTS_QUEUE_ATTEMPTS', 3, 1),
    retryBaseMs: int('EVENTS_QUEUE_RETRY_BASE_MS', 100, 1),
    retryMaxMs: int('EVENTS_QUEUE_RETRY_MAX_MS', 30_000, 1),
    overflow: process.env.EVENTS_QUEUE_OVERFLOW || 'reject',
    shutdownTimeoutMs: int('EVENTS_QUEUE_SHUTDOWN_TIMEOUT_MS', 30_000, 1),
    storeBinding: process.env.EVENTS_JOB_STORE_BINDING || 'events.jobs.store',
    worker: {
      enabled: bool('EVENTS_JOB_WORKER', false),
      required: bool('EVENTS_JOB_WORKER_REQUIRED', false),
      autoStart: bool('EVENTS_JOB_WORKER_AUTO_START', true),
      concurrency: int('EVENTS_JOB_WORKER_CONCURRENCY', 8, 1),
      pollMs: int('EVENTS_JOB_WORKER_POLL_MS', 250, 10),
      leaseMs: int('EVENTS_JOB_WORKER_LEASE_MS', 30_000, 1_000),
      renewMs: int('EVENTS_JOB_WORKER_RENEW_MS', 10_000, 250),
    },
    handlers: {},
  },

  scheduler: {
    enabled: bool('EVENTS_SCHEDULER', false),
    required: bool('EVENTS_SCHEDULER_REQUIRED', false),
    queue: bool('EVENTS_SCHEDULER_USE_QUEUE', false),
    tasks: {},
  },

  workflows: {
    driver: process.env.EVENTS_WORKFLOW_DRIVER || process.env.EVENTS_PERSISTENCE_DRIVER || (production ? 'auto' : 'memory'),
    enabled: bool('EVENTS_WORKFLOWS', false),
    required: bool('EVENTS_WORKFLOWS_REQUIRED', false),
    storeBinding: process.env.EVENTS_WORKFLOW_STORE_BINDING || 'events.workflows.store',
    maxDefinitions: int('EVENTS_WORKFLOW_DEFINITIONS', 1_000, 1),
    maxSteps: int('EVENTS_WORKFLOW_STEPS', 1_000, 1),
    memory: { maxItems: int('EVENTS_WORKFLOW_ITEMS', 100_000, 1) },
    definitions: {},
  },

  sourcing: {
    driver: process.env.EVENTS_STORE_DRIVER || process.env.EVENTS_PERSISTENCE_DRIVER || (production ? 'auto' : 'memory'),
    enabled: bool('EVENTS_SOURCING', false),
    required: bool('EVENTS_SOURCING_REQUIRED', false),
    storeBinding: process.env.EVENTS_STORE_BINDING || 'events.store',
    checkpointBinding: process.env.EVENTS_PROJECTION_CHECKPOINT_BINDING || 'events.projections.checkpoints',
    memory: {
      maxStreams: int('EVENTS_STORE_STREAMS', 100_000, 1),
      maxEvents: int('EVENTS_STORE_EVENTS', 1_000_000, 1),
      maxBytes: int('EVENTS_STORE_BYTES', 256 * 1024 * 1024, 1),
      maxEventBytes: int('EVENTS_STORE_EVENT_BYTES', 4 * 1024 * 1024, 1),
    },
    projections: {
      enabled: bool('EVENTS_PROJECTIONS', true),
      maxProjections: int('EVENTS_PROJECTION_MAX', 1_000, 1),
      batchSize: int('EVENTS_PROJECTION_BATCH', 1_000, 1),
      budgetMs: int('EVENTS_PROJECTION_BUDGET_MS', 5),
      definitions: {},
    },
  },

  /**
   * RawNode Universal Event Fabric.
   *
   * Enabling the fabric is additive: the legacy dispatcher remains the same
   * object and receives fluent publish/request/definition helpers. Remote
   * transports remain disabled until explicitly configured.
   */
  fabric: {
    enabled: bool('EVENTS_FABRIC_ENABLED', true),
    required: bool('EVENTS_FABRIC_REQUIRED', false),
    autoStart: bool('EVENTS_FABRIC_AUTO_START', true),
    profile: requestedProfile,
    application: process.env.EVENTS_APPLICATION || process.env.APP_NAME || 'rawnode',
    nodeId: process.env.EVENTS_NODE_ID || process.env.NODE_ID || undefined,
    exposeGlobal: bool('EVENTS_FABRIC_GLOBAL', true),
    globalKey: process.env.EVENTS_FABRIC_GLOBAL_KEY || 'events',
    defaultTransport: process.env.EVENTS_DEFAULT_TRANSPORT || 'local',
    compatibilityOverrides: {},
    eventDefinitions: {},
    resources: {
      resourceItems: int('EVENTS_FABRIC_ITEMS', production ? 100_000 : 0),
      resourceBytes: int('EVENTS_FABRIC_BYTES', production ? 128 * 1024 * 1024 : 0),
      tenantItems: int('EVENTS_FABRIC_TENANT_ITEMS', production ? 20_000 : 0),
      tenantBytes: int('EVENTS_FABRIC_TENANT_BYTES', production ? 24 * 1024 * 1024 : 0),
    },
    requests: {
      timeoutMs: int('EVENTS_REQUEST_TIMEOUT_MS', 30_000, 1),
      maxPending: int('EVENTS_REQUEST_MAX_PENDING', 10_000, 1),
    },
    middleware: {
      errorPolicy: process.env.EVENTS_MIDDLEWARE_ERROR_POLICY || 'propagate',
    },
    authorization: {
      defaultEffect: process.env.EVENTS_CHANNEL_DEFAULT_EFFECT || (requestedProfile === 'compat' ? 'allow' : 'deny'),
    },
  },

  transports: {
    redisBinding: process.env.EVENTS_REDIS_BINDING || 'redis',
    redisPubSub: {
      enabled: bool('EVENTS_TRANSPORT_REDIS_PUBSUB', false),
      id: 'redis-pubsub',
      channel: process.env.EVENTS_TRANSPORT_REDIS_CHANNEL || 'rawnode:events:fabric',
      namespace: process.env.EVENTS_TRANSPORT_REDIS_NAMESPACE || 'default',
      maxPacketBytes: int('EVENTS_TRANSPORT_REDIS_PACKET_BYTES', 1024 * 1024, 1),
    },
    redisStreams: {
      enabled: bool('EVENTS_TRANSPORT_REDIS_STREAMS', false),
      id: 'redis-streams',
      stream: process.env.EVENTS_TRANSPORT_REDIS_STREAM || 'rawnode:events:durable',
      group: process.env.EVENTS_TRANSPORT_REDIS_GROUP || 'rawnode-events',
      deadLetterStream: process.env.EVENTS_TRANSPORT_REDIS_DEAD || 'rawnode:events:dead',
      autoConsume: bool('EVENTS_TRANSPORT_REDIS_AUTO_CONSUME', true),
      maxAttempts: int('EVENTS_TRANSPORT_REDIS_ATTEMPTS', 5, 1),
      batchSize: int('EVENTS_TRANSPORT_REDIS_BATCH', 100, 1),
      blockMs: int('EVENTS_TRANSPORT_REDIS_BLOCK_MS', 5_000),
    },
    websocket: {
      enabled: bool('EVENTS_TRANSPORT_WS', false),
      binding: process.env.EVENTS_TRANSPORT_WS_BINDING || 'ws',
      id: 'websocket',
      event: process.env.EVENTS_TRANSPORT_WS_EVENT || 'rawnode:event',
      namespace: process.env.EVENTS_TRANSPORT_WS_NAMESPACE || '/',
      channel: process.env.EVENTS_TRANSPORT_WS_CHANNEL || null,
    },
    tcp: {
      enabled: bool('EVENTS_TRANSPORT_TCP', false),
      binding: process.env.EVENTS_TRANSPORT_TCP_BINDING || 'tcp',
      id: 'tcp',
      event: process.env.EVENTS_TRANSPORT_TCP_EVENT || 'rawnode:event',
    },
    udp: {
      enabled: bool('EVENTS_TRANSPORT_UDP', false),
      binding: process.env.EVENTS_TRANSPORT_UDP_BINDING || 'udp',
      id: 'udp',
      event: process.env.EVENTS_TRANSPORT_UDP_EVENT || 'rawnode:event',
      acknowledged: false,
      durable: false,
    },
    ipc: {
      enabled: bool('EVENTS_TRANSPORT_IPC', false),
      id: 'ipc',
    },
  },

  persistence: {
    enabled: bool('EVENTS_PERSISTENCE_ENABLED', true),
    required: bool('EVENTS_PERSISTENCE_REQUIRED', false),
    driver: process.env.EVENTS_PERSISTENCE_DRIVER || (production ? 'auto' : 'memory'),
    rawmongoBinding: process.env.EVENTS_RAWMONGO_BINDING || 'rawmongo',
    database: process.env.EVENTS_PERSISTENCE_DATABASE || undefined,
    requireTransactions: bool('EVENTS_PERSISTENCE_REQUIRE_TRANSACTIONS', production),
    outbox: { collection: process.env.EVENTS_OUTBOX_COLLECTION || 'events_outbox' },
    inbox: {
      enabled: bool('EVENTS_INBOX_ENABLED', production),
      collection: process.env.EVENTS_INBOX_COLLECTION || 'events_inbox',
      ttlMs: int('EVENTS_INBOX_TTL_MS', 24 * 60 * 60 * 1_000, 1),
      processingTtlMs: int('EVENTS_INBOX_PROCESSING_TTL_MS', 5 * 60 * 1_000, 1),
    },
    jobs: {
      enabled: bool('EVENTS_PERSISTENT_JOBS', false),
      collection: process.env.EVENTS_JOBS_COLLECTION || 'events_jobs',
    },
    workflows: { collection: process.env.EVENTS_WORKFLOWS_COLLECTION || 'events_workflows' },
    eventStore: {
      eventsCollection: process.env.EVENTS_STORE_EVENTS_COLLECTION || 'events_store',
      streamsCollection: process.env.EVENTS_STORE_STREAMS_COLLECTION || 'events_streams',
      countersCollection: process.env.EVENTS_STORE_COUNTERS_COLLECTION || 'events_counters',
      snapshotsCollection: process.env.EVENTS_STORE_SNAPSHOTS_COLLECTION || 'events_snapshots',
    },
    projections: { collection: process.env.EVENTS_PROJECTION_CHECKPOINTS_COLLECTION || 'events_projection_checkpoints' },
  },

  browser: {
    enabled: bool('EVENTS_BROWSER_ENABLED', true),
    profile: requestedProfile,
    exposeGlobal: true,
    globalKey: 'events',
    lifecycle: { enabled: bool('EVENTS_BROWSER_LIFECYCLE', true), captureErrors: bool('EVENTS_BROWSER_ERRORS', production) },
    dom: { enabled: true, bridgeCustomEvents: true },
    tabs: { enabled: bool('EVENTS_BROWSER_TABS', true), channel: process.env.EVENTS_BROWSER_TAB_CHANNEL || 'rawnode.events.v1' },
    workers: { enabled: true },
    serviceWorker: { enabled: bool('EVENTS_BROWSER_SERVICE_WORKER', false) },
    websocket: { enabled: bool('EVENTS_BROWSER_WS', false) },
    live: { enabled: bool('EVENTS_BROWSER_LIVE', true) },
    integrations: { live: true, sdspa: true, reactive: true, view: true },
  },

  studio: {
    enabled: bool('EVENTS_STUDIO_ENABLED', false),
    required: bool('EVENTS_STUDIO_REQUIRED', false),
    readOnly: bool('EVENTS_STUDIO_READ_ONLY', true),
    mutations: bool('EVENTS_STUDIO_MUTATIONS', false),
    historyLimit: int('EVENTS_STUDIO_HISTORY', 2_000, 10),
    server: {
      enabled: bool('EVENTS_STUDIO_SERVER', false),
      host: process.env.EVENTS_STUDIO_HOST || '127.0.0.1',
      port: int('EVENTS_STUDIO_PORT', 0),
      token: process.env.EVENTS_STUDIO_TOKEN || undefined,
      allowRemote: bool('EVENTS_STUDIO_ALLOW_REMOTE', false),
      maxBodyBytes: int('EVENTS_STUDIO_BODY_BYTES', 256 * 1024, 1),
    },
  },

  security: {
    secret: process.env.EVENTS_FABRIC_SECRET || undefined,
    keyId: process.env.EVENTS_FABRIC_KEY_ID || 'events-primary',
    keys: [],
    minimumBytes: int('EVENTS_FABRIC_KEY_MINIMUM_BYTES', production ? 32 : 16, 1),
  },

  // Useful to providers that want to refer to alternate container keys.
  bindings: {},

  // Exposed only for diagnostics/config dumps; provider derives these independently.
  environment,
  testing,
};