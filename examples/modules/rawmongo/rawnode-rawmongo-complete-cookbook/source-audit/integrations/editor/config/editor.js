'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};

const int = (name, fallback, min = 0) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.max(min, Math.trunc(value)) : fallback;
};

const csv = (name, fallback) => {
  const value = process.env[name];
  return value ? String(value).split(',').map((item) => item.trim()).filter(Boolean) : fallback;
};

export default {
  enabled: process.env.EDITOR_ENABLED !== 'false',
  profile: process.env.EDITOR_PROFILE || 'compat',
  collection: process.env.EDITOR_COLLECTION || 'editor_documents',
  operationsCollection: process.env.EDITOR_OPERATIONS_COLLECTION || 'editor_operations',
  revisionsCollection: process.env.EDITOR_REVISIONS_COLLECTION || 'editor_revisions',
  outboxCollection: process.env.EDITOR_OUTBOX_COLLECTION || 'editor_outbox',
  database: process.env.EDITOR_DATABASE || undefined,

  routes: {
    enabled: process.env.EDITOR_ROUTES !== 'false',
    prefix: process.env.EDITOR_ROUTE_PREFIX || '/api/editor',
    v2: process.env.EDITOR_V2_ROUTES !== 'false',
    autoCreateOnRead: bool('EDITOR_AUTO_CREATE_ON_READ', process.env.EDITOR_PROFILE !== 'production'),
    renderMissingAsEmpty: bool('EDITOR_RENDER_MISSING_EMPTY', process.env.EDITOR_PROFILE !== 'production'),
    minimalMutationResponses: bool('EDITOR_MINIMAL_MUTATION_RESPONSE', false),
  },

  autosave: {
    enabled: process.env.EDITOR_AUTOSAVE !== 'false',
    debounceMs: int('EDITOR_AUTOSAVE_DEBOUNCE_MS', 450),
    maxPendingOperations: int('EDITOR_AUTOSAVE_MAX_PENDING', 1_000, 1),
    maxPendingBytes: int('EDITOR_AUTOSAVE_MAX_BYTES', 2 * 1024 * 1024, 1),
  },

  protocol: {
    defaultVersion: int('EDITOR_PROTOCOL_VERSION', 1, 1),
    supportedVersions: [1, 2],
  },

  persistence: {
    atomic: process.env.EDITOR_ATOMIC !== 'false',
    transactionRetries: int('EDITOR_TRANSACTION_RETRIES', 2),
    allowTransactionFallback: process.env.EDITOR_TRANSACTION_FALLBACK !== 'false',
    recentOperationIds: int('EDITOR_RECENT_OPERATION_IDS', 128, 8),
    operationLeaseMs: int('EDITOR_OPERATION_LEASE_MS', 30_000, 1_000),
    strictLegacySave: bool('EDITOR_STRICT_LEGACY_SAVE', process.env.EDITOR_PROFILE === 'production'),
  },

  cache: {
    enabled: process.env.EDITOR_CACHE !== 'false',
    prefix: process.env.EDITOR_CACHE_PREFIX || 'editor:doc:',
    ttl: int('EDITOR_CACHE_TTL_MS', 0),
    negativeTtl: int('EDITOR_NEGATIVE_CACHE_TTL_MS', 5_000),
    failOpen: process.env.EDITOR_CACHE_FAIL_OPEN !== 'false',
  },

  realtime: {
    enabled: process.env.EDITOR_REALTIME !== 'false',
    roomPrefix: process.env.EDITOR_ROOM_PREFIX || 'editor:',
    presence: process.env.EDITOR_PRESENCE !== 'false',
    joinCreatesDocument: bool('EDITOR_REALTIME_JOIN_CREATES', process.env.EDITOR_PROFILE !== 'production'),
    cursorThrottleMs: int('EDITOR_CURSOR_THROTTLE_MS', 50),
    heartbeatMs: int('EDITOR_HEARTBEAT_MS', 25_000),
    replayLimit: int('EDITOR_REPLAY_LIMIT', 500),
    maxPacketBytes: int('EDITOR_REALTIME_PACKET_BYTES', 512 * 1024, 1),
    maxQueueBytes: int('EDITOR_REALTIME_QUEUE_BYTES', 2 * 1024 * 1024, 1),
    maxQueueItems: int('EDITOR_REALTIME_QUEUE_ITEMS', 1_000, 1),
    overflow: process.env.EDITOR_REALTIME_OVERFLOW || 'drop-oldest',
    requireMembershipForMutations: process.env.EDITOR_REQUIRE_MEMBERSHIP !== 'false',
    allowGlobalBroadcastFallback: false,
  },

  security: {
    requireAuthentication: bool('EDITOR_REQUIRE_AUTH', process.env.EDITOR_PROFILE === 'production'),
    defaultAuthorization: process.env.EDITOR_AUTHORIZATION_DEFAULT || (process.env.EDITOR_PROFILE === 'production' ? 'deny' : 'allow'),
    allowRawHtml: bool('EDITOR_ALLOW_RAW_HTML', false),
    allowedLinkProtocols: csv('EDITOR_LINK_PROTOCOLS', ['http:', 'https:', 'mailto:', 'tel:']),
    allowedImageProtocols: csv('EDITOR_IMAGE_PROTOCOLS', ['http:', 'https:']),
    allowRelativeUrls: process.env.EDITOR_RELATIVE_URLS !== 'false',
    allowFragments: process.env.EDITOR_URL_FRAGMENTS !== 'false',
    allowDataImages: bool('EDITOR_DATA_IMAGES', false),
    tenancy: {
      enabled: bool('EDITOR_TENANCY', false),
      required: bool('EDITOR_TENANCY_REQUIRED', false),
      header: process.env.EDITOR_TENANT_HEADER || 'x-tenant-id',
      workspaceHeader: process.env.EDITOR_WORKSPACE_HEADER || 'x-workspace-id',
    },
    rateLimit: {
      enabled: bool('EDITOR_RATE_LIMIT', false),
      max: int('EDITOR_RATE_LIMIT_MAX', 600, 1),
      windowMs: int('EDITOR_RATE_LIMIT_WINDOW_MS', 60_000, 1_000),
    },
    limits: {
      maxRequestBytes: int('EDITOR_MAX_REQUEST_BYTES', 2 * 1024 * 1024, 1),
      maxOperationBytes: int('EDITOR_MAX_OPERATION_BYTES', 512 * 1024, 1),
      maxDocumentBytes: int('EDITOR_MAX_DOCUMENT_BYTES', 5 * 1024 * 1024, 1),
      maxBlockBytes: int('EDITOR_MAX_BLOCK_BYTES', 256 * 1024, 1),
      maxBlocks: int('EDITOR_MAX_BLOCKS', 2_000, 1),
      maxTextBytes: int('EDITOR_MAX_TEXT_BYTES', 1 * 1024 * 1024, 1),
      maxCodeBytes: int('EDITOR_MAX_CODE_BYTES', 2 * 1024 * 1024, 1),
      maxTitleBytes: int('EDITOR_MAX_TITLE_BYTES', 16 * 1024, 1),
      maxUrlBytes: int('EDITOR_MAX_URL_BYTES', 16 * 1024, 1),
      maxMetaBytes: int('EDITOR_MAX_META_BYTES', 256 * 1024, 1),
      maxMetaKeys: int('EDITOR_MAX_META_KEYS', 1_024, 1),
      maxMetaDepth: int('EDITOR_MAX_META_DEPTH', 16, 1),
      maxArrayItems: int('EDITOR_MAX_ARRAY_ITEMS', 10_000, 1),
      maxObjectKeys: int('EDITOR_MAX_OBJECT_KEYS', 10_000, 1),
      maxBatchOperations: int('EDITOR_MAX_BATCH_OPERATIONS', 256, 1),
      maxRealtimePacketBytes: int('EDITOR_REALTIME_PACKET_BYTES', 512 * 1024, 1),
      maxRealtimeQueueBytes: int('EDITOR_REALTIME_QUEUE_BYTES', 2 * 1024 * 1024, 1),
      maxRealtimeQueueItems: int('EDITOR_REALTIME_QUEUE_ITEMS', 1_000, 1),
      maxHistoryPageSize: int('EDITOR_HISTORY_PAGE_SIZE', 500, 1),
      maxReplayOperations: int('EDITOR_MAX_REPLAY_OPERATIONS', 1_000, 1),
      renderBudgetMs: int('EDITOR_RENDER_BUDGET_MS', 6, 1),
    },
  },

  schema: {
    version: int('EDITOR_SCHEMA_VERSION', 1, 1),
    unknownBlockPolicy: process.env.EDITOR_UNKNOWN_BLOCKS || 'preserve',
    duplicateRegistration: process.env.EDITOR_DUPLICATE_REGISTRATION || 'reject',
    freezeAfterBoot: process.env.EDITOR_FREEZE_SCHEMA !== 'false',
  },

  rendering: {
    codeTheme: process.env.EDITOR_CODE_THEME || 'vs-modern',
    codeLineNumbers: process.env.EDITOR_CODE_LINE_NUMBERS !== 'false',
    cacheBlocks: process.env.EDITOR_RENDER_CACHE !== 'false',
    maxCachedBlocks: int('EDITOR_RENDER_CACHE_BLOCKS', 5_000),
    streamHighWaterMark: int('EDITOR_STREAM_HIGH_WATER_MARK', 16, 1),
    maxOutputBytes: int('EDITOR_MAX_RENDER_BYTES', 10 * 1024 * 1024, 1),
  },

  revisions: {
    enabled: process.env.EDITOR_REVISIONS !== 'false',
    snapshotEvery: int('EDITOR_SNAPSHOT_EVERY', 25),
    maxPageSize: int('EDITOR_HISTORY_PAGE_SIZE', 500, 1),
    retentionDays: int('EDITOR_REVISION_RETENTION_DAYS', 365),
    integrityChain: process.env.EDITOR_INTEGRITY_CHAIN !== 'false',
  },

  outbox: {
    enabled: process.env.EDITOR_OUTBOX !== 'false',
    worker: bool('EDITOR_OUTBOX_WORKER', process.env.EDITOR_PROFILE === 'production'),
    pollIntervalMs: int('EDITOR_OUTBOX_POLL_MS', 1_000, 10),
    dispatchImmediate: process.env.EDITOR_OUTBOX_IMMEDIATE !== 'false',
    maxAttempts: int('EDITOR_OUTBOX_MAX_ATTEMPTS', 10, 1),
    batchSize: int('EDITOR_OUTBOX_BATCH_SIZE', 100, 1),
  },

  observability: {
    enabled: process.env.EDITOR_OBSERVABILITY !== 'false',
    metricsPrefix: process.env.EDITOR_METRICS_PREFIX || 'rawnode_editor',
    historyLimit: int('EDITOR_METRICS_HISTORY', 512),
    slowOperationMs: int('EDITOR_SLOW_OPERATION_MS', 100),
    audit: process.env.EDITOR_AUDIT !== 'false',
    health: process.env.EDITOR_HEALTH !== 'false',
  },

  client: {
    status: process.env.EDITOR_CLIENT_STATUS !== 'false',
    undoLimit: int('EDITOR_UNDO_LIMIT', 100, 1),
    offlineQueue: process.env.EDITOR_OFFLINE_QUEUE !== 'false',
    offlineQueueItems: int('EDITOR_OFFLINE_QUEUE_ITEMS', 1_000, 1),
    offlineQueueBytes: int('EDITOR_OFFLINE_QUEUE_BYTES', 2 * 1024 * 1024, 1),
    virtualizeAfterBlocks: int('EDITOR_VIRTUALIZE_AFTER_BLOCKS', 1_000, 1),
  },
};
