'use strict';
// config/ws.js

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const result = Math.trunc(parsed);
  return result >= min && result <= max ? result : fallback;
}

function bytes(name, fallback) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;

  const raw = String(value).trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)(b|kb|kib|mb|mib|gb|gib)?$/.exec(raw);
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = match[2] || 'b';
  const multiplier = unit === 'gb' || unit === 'gib'
    ? 1024 ** 3
    : unit === 'mb' || unit === 'mib'
      ? 1024 ** 2
      : unit === 'kb' || unit === 'kib'
        ? 1024
        : 1;

  return Math.max(0, Math.trunc(amount * multiplier));
}

function csv(name, fallback = null) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const list = Array.from(new Set(
    String(value)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  ));
  return list.length ? list : fallback;
}

function origin(value) {
  if (!value) return null;
  try { return new URL(String(value)).origin; }
  catch { return null; }
}

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'production').toLowerCase();
const production = environment === 'production';
const profile = String(process.env.WS_PROFILE || (production ? 'production' : 'compat')).toLowerCase();

const inferredOrigins = production
  ? unique([
      origin(process.env.APP_URL),
      origin(process.env.RAWNODE_APP_URL),
      origin(process.env.PUBLIC_SITE_URL),
      origin(process.env.POS_APP_URL),
    ])
  : null;

const allowedOrigins = csv('WS_ALLOWED_ORIGINS', inferredOrigins);
const clusterEnabled = bool('WS_CLUSTER_ENABLED', false);
const presenceEnabled = bool('WS_PRESENCE_ENABLED', false);
const rtcDirectoryEnabled = bool('WS_RTC_DIRECTORY_ENABLED', false);

const redis = {
  url: process.env.WS_REDIS_URL || process.env.REDIS_URL || undefined,
  host: process.env.WS_REDIS_HOST || process.env.REDIS_HOST || process.env.CACHE_REDIS_HOST || '127.0.0.1',
  port: int('WS_REDIS_PORT', int('REDIS_PORT', int('CACHE_REDIS_PORT', 6379, { min: 1, max: 65_535 }), { min: 1, max: 65_535 }), { min: 1, max: 65_535 }),
  username: process.env.WS_REDIS_USERNAME || process.env.REDIS_USERNAME || undefined,
  password: process.env.WS_REDIS_PASSWORD || process.env.REDIS_PASSWORD || process.env.CACHE_REDIS_PASSWORD || undefined,
  db: int('WS_REDIS_DB', int('REDIS_DB', int('CACHE_REDIS_DB', 0, { min: 0 }), { min: 0 }), { min: 0 }),
  tls: bool('WS_REDIS_TLS', false) ? {} : undefined,
  keepAlive: true,
  keepAliveDelay: int('WS_REDIS_KEEP_ALIVE_DELAY_MS', 1_000, { min: 0 }),
  noDelay: true,
  maxOfflineQueue: int('WS_REDIS_MAX_OFFLINE_QUEUE', 4_096, { min: 0 }),
};

export default {
  enabled: bool('WS_ENABLED', true),
  profile,
  eager: bool('WS_EAGER', clusterEnabled || presenceEnabled || rtcDirectoryEnabled),
  failFast: bool('WS_FAIL_FAST', production && profile !== 'compat'),
  nodeId: process.env.WS_NODE_ID || process.env.RAWNODE_NODE_ID || process.env.NODE_ID || undefined,

  path:  process.env.WS_PATH || '/',
  allowedOrigins,
  deniedOrigins: csv('WS_DENIED_ORIGINS', null),
  allowMissingOrigin: bool('WS_ALLOW_MISSING_ORIGIN', !production),
  sameOriginOnly: bool('WS_SAME_ORIGIN_ONLY', production && !allowedOrigins),
  trustProxy: bool('WS_TRUST_PROXY', false),
  compress: bool('WS_COMPRESS', false),

  dynamicNamespaces: bool('WS_DYNAMIC_NAMESPACES', !production),
  allowNamespaceFromPath: bool('WS_ALLOW_NAMESPACE_FROM_PATH', !production),
  namespaceQueryKey: process.env.WS_NAMESPACE_QUERY_KEY || 'nsp',
  allowedNamespaces: csv('WS_ALLOWED_NAMESPACES', null),
  deniedNamespaces: csv('WS_DENIED_NAMESPACES', null),

  maxConnections: int('WS_MAX_CONNECTIONS', production ? 100_000 : 0, { min: 0 }),
  maxNamespaces: int('WS_MAX_NAMESPACES', production ? 256 : 0, { min: 0 }),
  middlewareTimeoutMs: int('WS_MIDDLEWARE_TIMEOUT_MS', production ? 10_000 : 15_000, { min: 1 }),
  closeCode: int('WS_CLOSE_CODE', 1001, { min: 1000, max: 4999 }),
  closeReason: process.env.WS_CLOSE_REASON || 'Server shutting down',
  observable: bool('WS_OBSERVABLE', true),
  debug: bool('WS_DEBUG', false),

  upgradeRateLimit: {
    limit: int('WS_UPGRADE_RATE_LIMIT', production ? 500 : 0, { min: 0 }),
    windowMs: int('WS_UPGRADE_RATE_WINDOW_MS', 1_000, { min: 1 }),
    maxKeys: int('WS_UPGRADE_RATE_MAX_KEYS', 50_000, { min: 1 }),
  },

  protocolOptions: {
    maxPacketBytes: bytes('WS_MAX_PACKET_BYTES', 10 * 1024 * 1024),
    maxEventNameBytes: bytes('WS_MAX_EVENT_NAME_BYTES', 256),
    maxAckIdBytes: bytes('WS_MAX_ACK_ID_BYTES', 64),
    allowReservedEvents: bool('WS_ALLOW_RESERVED_EVENTS', true),
  },

  roomManager: {
    observable: bool('WS_ROOMS_OBSERVABLE', true),
    skipClosedSockets: bool('WS_ROOMS_SKIP_CLOSED', true),
    emitErrors: bool('WS_ROOMS_EMIT_ERRORS', true),
    detailedBroadcastResult: bool('WS_ROOMS_DETAILED_BROADCAST', false),
    maxRooms: int('WS_MAX_ROOMS', production ? 50_000 : 0, { min: 0 }),
    maxSocketsPerRoom: int('WS_MAX_SOCKETS_PER_ROOM', production ? 25_000 : 0, { min: 0 }),
  },

  eventSocket: {
    ackTimeoutMs: int('WS_ACK_TIMEOUT_MS', 30_000, { min: 1 }),
    maxAckCallbacks: int('WS_MAX_ACK_CALLBACKS', production ? 2_048 : 10_000, { min: 1 }),
    maxPacketBytes: bytes('WS_SOCKET_MAX_PACKET_BYTES', 10 * 1024 * 1024),
    maxBufferBytes: bytes('WS_SOCKET_MAX_BUFFER_BYTES', 2 * 1024 * 1024),
    maxBufferMessages: int('WS_SOCKET_MAX_BUFFER_MESSAGES', production ? 2_048 : 4_096, { min: 1 }),
    maxPausedBuffer: int('WS_SOCKET_MAX_PAUSED_MESSAGES', production ? 128 : 256, { min: 1 }),
    maxPausedBytes: bytes('WS_SOCKET_MAX_PAUSED_BYTES', production ? 1024 * 1024 : 2 * 1024 * 1024),
    maxInboundPerWindow: int('WS_SOCKET_MAX_INBOUND_PER_WINDOW', production ? 500 : 0, { min: 0 }),
    inboundWindowMs: int('WS_SOCKET_INBOUND_WINDOW_MS', 1_000, { min: 1 }),
    closeOnProtocolError: bool('WS_CLOSE_ON_PROTOCOL_ERROR', production),
    closeOnBackpressureOverflow: bool('WS_CLOSE_ON_BACKPRESSURE_OVERFLOW', true),
    ackNoListener: bool('WS_ACK_NO_LISTENER', profile === 'strict'),
  },

  recovery: {
    enabled: bool('WS_RECOVERY_ENABLED', false),
  },

  cluster: {
    enabled: clusterEnabled,
    required: bool('WS_CLUSTER_REQUIRED', production && clusterEnabled),
    prefix: process.env.WS_CLUSTER_PREFIX || 'rawnode:',
    channelBase: process.env.WS_CLUSTER_CHANNEL || 'ws:rooms',
    channelPerNamespace: bool('WS_CLUSTER_CHANNEL_PER_NAMESPACE', false),
    redis,

    queueWhenNotReady: bool('WS_CLUSTER_QUEUE_WHEN_NOT_READY', production),
    maxQueueMessages: int('WS_CLUSTER_MAX_QUEUE_MESSAGES', 4_096, { min: 0 }),
    maxQueueBytes: bytes('WS_CLUSTER_MAX_QUEUE_BYTES', 8 * 1024 * 1024),
    maxClusterPacketBytes: bytes('WS_CLUSTER_MAX_PACKET_BYTES', 2 * 1024 * 1024),
    maxDataBytes: bytes('WS_CLUSTER_MAX_DATA_BYTES', 1024 * 1024),
    maxRoomBytes: bytes('WS_CLUSTER_MAX_ROOM_BYTES', 512),

    clusterSecret: process.env.WS_CLUSTER_SECRET || null,
    signPackets: bool('WS_CLUSTER_SIGN_PACKETS', true),
    requireSignedPackets: bool('WS_CLUSTER_REQUIRE_SIGNED_PACKETS', production && clusterEnabled),
    acceptLegacyPackets: bool('WS_CLUSTER_ACCEPT_LEGACY_PACKETS', !production),
    dedupe: bool('WS_CLUSTER_DEDUPE', true),
    dedupeTtlMs: int('WS_CLUSTER_DEDUPE_TTL_MS', 30_000, { min: 1 }),
    dedupeMax: int('WS_CLUSTER_DEDUPE_MAX', 20_000, { min: 1 }),
    readyTimeoutMs: int('WS_CLUSTER_READY_TIMEOUT_MS', 15_000, { min: 1 }),

    allowRemotePacket({ packet }) {
      return packet?.room !== 'internal:admin-only';
    },
  },

  presence: {
    enabled: presenceEnabled,
    required: bool('WS_PRESENCE_REQUIRED', production && presenceEnabled),
    prefix: process.env.WS_PRESENCE_PREFIX || process.env.WS_CLUSTER_PREFIX || 'rawnode:',
    redis,
    heartbeatMs: int('WS_PRESENCE_HEARTBEAT_MS', 10_000, { min: 1 }),
    nodeTtlMs: int('WS_PRESENCE_NODE_TTL_MS', 30_000, { min: 1 }),
    cleanupIntervalMs: int('WS_PRESENCE_CLEANUP_INTERVAL_MS', 30_000, { min: 1 }),
    publishEvents: bool('WS_PRESENCE_PUBLISH_EVENTS', true),
  },

  rtcDirectory: {
    enabled: rtcDirectoryEnabled,
    required: bool('WS_RTC_DIRECTORY_REQUIRED', production && rtcDirectoryEnabled),
    prefix: process.env.WS_RTC_DIRECTORY_PREFIX || process.env.WS_CLUSTER_PREFIX || 'rawnode:',
    redis,
    heartbeatMs: int('WS_RTC_DIRECTORY_HEARTBEAT_MS', 10_000, { min: 1 }),
    nodeTtlMs: int('WS_RTC_DIRECTORY_NODE_TTL_MS', 30_000, { min: 1 }),
    peerTtlMs: int('WS_RTC_DIRECTORY_PEER_TTL_MS', 120_000, { min: 1 }),
    cleanupIntervalMs: int('WS_RTC_DIRECTORY_CLEANUP_INTERVAL_MS', 30_000, { min: 1 }),
    publishEvents: bool('WS_RTC_DIRECTORY_PUBLISH_EVENTS', true),
    emitDirectErrors: bool('WS_RTC_DIRECTORY_EMIT_DIRECT_ERRORS', false),
  },

  webrtc: {
    enabled: bool('WS_WEBRTC_ENABLED', true),
    topology: process.env.WS_WEBRTC_TOPOLOGY || 'mesh',
    observable: bool('WS_WEBRTC_OBSERVABLE', true),
    maxPeersPerRoom: int('WS_WEBRTC_MAX_PEERS_PER_ROOM', 64, { min: 1 }),
  },

  stun: {
    enabled: bool('WS_STUN_ENABLED', false),
    strict: bool('WS_STUN_STRICT', true),
    maxPacketBytes: bytes('WS_STUN_MAX_PACKET_BYTES', 2_048),
    allowPrivateAddresses: bool('WS_STUN_ALLOW_PRIVATE_ADDRESSES', !production),
    rateLimit: {
      enabled: bool('WS_STUN_RATE_LIMIT_ENABLED', true),
      windowMs: int('WS_STUN_RATE_WINDOW_MS', 1_000, { min: 1 }),
      maxPerWindow: int('WS_STUN_RATE_MAX', 240, { min: 1 }),
      maxKeys: int('WS_STUN_RATE_MAX_KEYS', 8_192, { min: 1 }),
    },
  },

  lifecycle: {
    autoAttachHttp: bool('WS_AUTO_ATTACH_HTTP', true),
    autoAttachStunUdp: bool('WS_STUN_AUTO_ATTACH_UDP', false),
    stunListen: bool('WS_STUN_LISTEN', false),
    stunHost: process.env.WS_STUN_HOST || '0.0.0.0',
    stunPort: int('WS_STUN_PORT', 3_478, { min: 1, max: 65_535 }),
    waitForDependencies: bool('WS_WAIT_FOR_DEPENDENCIES', production),
    readyTimeoutMs: int('WS_READY_TIMEOUT_MS', 15_000, { min: 1 }),
    shutdownTimeoutMs: int('WS_SHUTDOWN_TIMEOUT_MS', 20_000, { min: 1 }),
    closeCode: int('WS_SHUTDOWN_CLOSE_CODE', 1001, { min: 1000, max: 4999 }),
    closeReason: process.env.WS_SHUTDOWN_CLOSE_REASON || 'Server shutting down',
  },

  observability: {
    enabled: bool('WS_OBSERVABILITY', true),
    metrics: bool('WS_METRICS', true),
    health: bool('WS_HEALTH', true),
    redact: bool('WS_REDACT_DIAGNOSTICS', true),
    bootSummary: bool('WS_BOOT_SUMMARY', true),
    captureInboundEvents: bool('WS_CAPTURE_INBOUND_EVENTS', false),
    capturePayloads: bool('WS_CAPTURE_PAYLOADS', false),
    metricsPrefix: process.env.WS_METRICS_PREFIX || 'rawnode_ws_provider',
  },

  events: {
    enabled: bool('WS_EVENTS', true),
    lifecycle: bool('WS_EVENTS_LIFECYCLE', true),
    connections: bool('WS_EVENTS_CONNECTIONS', true),
    inbound: bool('WS_EVENTS_INBOUND', false),
    errors: bool('WS_EVENTS_ERRORS', true),
  },

  health: {
    critical: bool('WS_HEALTH_CRITICAL', false),
    dependencyCritical: bool('WS_DEPENDENCY_HEALTH_CRITICAL', production && (clusterEnabled || presenceEnabled || rtcDirectoryEnabled)),
  },

  diagnostics: {
    enabled: bool('WS_DIAGNOSTICS', true),
    registerCommands: bool('WS_REGISTER_COMMANDS', true),
    autoRegisterRoutes: bool('WS_DIAGNOSTIC_ROUTES', false),
    healthPath: process.env.WS_HEALTH_PATH || '/internal/ws/health',
    metricsPath: process.env.WS_METRICS_PATH || '/internal/ws/metrics',
    middleware: null,
  },
};