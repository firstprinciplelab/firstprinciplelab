'use strict';
// config/udp.js
// RawNode UDP enterprise configuration.
//
// Compatibility policy:
// - existing v1 packet/message behavior remains enabled by default;
// - production hardening is selected through UDP_PROFILE and explicit security flags;
// - named servers inherit `defaults` and may be overridden by
//   UDP_<SERVER>_<KEY> / RAWNODE_UDP_<SERVER>_<KEY>.

const TRUE = new Set(['1', 'true', 't', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'f', 'no', 'n', 'off', 'disable', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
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

function number(name, fallback, { min = -Infinity, max = Infinity } = {}) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function bytes(name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return Math.max(min, Math.min(max, Math.trunc(value)));

  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i.exec(String(value).trim());
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const multiplier = unit === 'gb' || unit === 'gib'
    ? 1024 ** 3
    : unit === 'mb' || unit === 'mib'
      ? 1024 ** 2
      : unit === 'kb' || unit === 'kib'
        ? 1024
        : 1;

  const result = Math.trunc(amount * multiplier);
  return Number.isSafeInteger(result) && result >= min && result <= max ? result : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return Array.from(new Set(String(value).split(',').map((item) => item.trim()).filter(Boolean)));
}

function json(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  try { return JSON.parse(value); }
  catch { return fallback; }
}

function enumValue(name, allowed, fallback) {
  const value = String(process.env[name] || fallback).trim().toLowerCase();
  return allowed.has(value) ? value : fallback;
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'production').toLowerCase();
const production = environment === 'production';
const profile = enumValue('UDP_PROFILE', new Set(['compat', 'production', 'strict']), production ? 'production' : 'compat');
const autoListen = bool('UDP_AUTO_LISTEN', false);
const clusterEnabled = bool('UDP_CLUSTER_ENABLED', false);
const clusterMode = enumValue(
  'UDP_CLUSTER_MODE',
  new Set(['none', 'reuse-port', 'redis-lease']),
  clusterEnabled ? 'reuse-port' : 'none',
);
const handshakeMode = enumValue(
  'UDP_HANDSHAKE_MODE',
  new Set(['off', 'compat', 'required']),
  profile === 'compat' ? 'compat' : 'required',
);
const codecMode = enumValue('UDP_CODEC_MODE', new Set(['json', 'frame', 'auto']), 'auto');
const encryptionEnabled = bool('UDP_ENCRYPTION_ENABLED', false);
const encryptionRequired = bool('UDP_ENCRYPTION_REQUIRED', false);
const encryptionSecrets = json(
  'UDP_ENCRYPTION_SECRETS_JSON',
  csv('UDP_ENCRYPTION_SECRETS', []).length ? csv('UDP_ENCRYPTION_SECRETS', []) : undefined,
);

export default {
  enabled: bool('UDP_ENABLED', true),
  default: process.env.UDP_DEFAULT_SERVER || 'default',
  profile,

  // Provider registration is eager so boot hooks are reliable; sockets remain
  // lazy until udp.listen()/udp.start() unless this flag is enabled.
  eager: bool('UDP_EAGER', autoListen),
  autoListen,
  failFast: bool('UDP_FAIL_FAST', production && profile !== 'compat'),
  bootSummary: bool('UDP_BOOT_SUMMARY', true),
  strictConfig: bool('UDP_STRICT_CONFIG', profile === 'strict'),
  healthCheckOnBoot: bool('UDP_HEALTH_CHECK_ON_BOOT', autoListen),
  healthTimeoutMs: int('UDP_HEALTH_TIMEOUT_MS', 2_000, { min: 1 }),
  required: bool('UDP_REQUIRED', production),

  client: {
    timeout: int('UDP_CLIENT_TIMEOUT_MS', 5_000, { min: 1 }),
    keepAlive: int('UDP_CLIENT_KEEP_ALIVE_MS', 2_000, { min: 0 }),
    reconnect: bool('UDP_CLIENT_RECONNECT', true),
    maxRetries: int('UDP_CLIENT_MAX_RETRIES', 5, { min: 0 }),
    tickIntervalMs: int('UDP_CLIENT_TICK_INTERVAL_MS', 25, { min: 1 }),
    handshakeRetryMs: int('UDP_CLIENT_HANDSHAKE_RETRY_MS', 300, { min: 10 }),
    autoConnect: bool('UDP_CLIENT_AUTO_CONNECT', false),
    outbox: {
      maxItems: int('UDP_CLIENT_OUTBOX_MAX_ITEMS', 2_048, { min: 0 }),
      maxBytes: bytes('UDP_CLIENT_OUTBOX_MAX_BYTES', 8 * 1024 * 1024),
    },
  },

  observability: {
    enabled: bool('UDP_OBSERVABILITY', true),
    metrics: bool('UDP_METRICS', true),
    health: bool('UDP_HEALTH', true),
    logErrors: bool('UDP_LOG_ERRORS', true),
    logValidated: bool('UDP_LOG_VALIDATED', false),
    metricsPrefix: process.env.UDP_METRICS_PREFIX || 'rawnode_udp_provider',
    maxSeriesPerMetric: int('UDP_METRICS_MAX_SERIES', 256, { min: 1 }),
    capturePayloads: bool('UDP_CAPTURE_PAYLOADS', false),
  },

  events: {
    enabled: bool('UDP_EVENTS', true),
    lifecycle: bool('UDP_LIFECYCLE_EVENTS', true),
    peers: bool('UDP_PEER_EVENTS', true),
    errors: bool('UDP_ERROR_EVENTS', true),
    inbound: bool('UDP_INBOUND_EVENTS', profile === 'compat'),
    legacy: bool('UDP_LEGACY_EVENTS', true),
    includePeerObject: bool('UDP_EVENT_INCLUDE_PEER', false),
    includePayloads: bool('UDP_EVENT_INCLUDE_PAYLOADS', false),
  },

  cluster: {
    enabled: clusterEnabled,
    mode: clusterMode,
    required: bool('UDP_CLUSTER_REQUIRED', production && clusterEnabled),
    redisBinding: process.env.UDP_CLUSTER_REDIS_BINDING || 'redis',
    leasePrefix: process.env.UDP_CLUSTER_LEASE_PREFIX || 'rawnode:udp:lease:',
    leaseTtlMs: int('UDP_CLUSTER_LEASE_TTL_MS', 15_000, { min: 100 }),
    renewIntervalMs: int('UDP_CLUSTER_RENEW_INTERVAL_MS', 5_000, { min: 25 }),
    reacquireMs: int('UDP_CLUSTER_REACQUIRE_MS', 2_000, { min: 100 }),
    failOpen: bool('UDP_CLUSTER_FAIL_OPEN', false),
  },

  lifecycle: {
    listenTimeoutMs: int('UDP_LISTEN_TIMEOUT_MS', 15_000, { min: 1 }),
    shutdownTimeoutMs: int('UDP_SHUTDOWN_TIMEOUT_MS', 10_000, { min: 1 }),
    closeClients: bool('UDP_CLOSE_CLIENTS', true),
  },

  diagnostics: {
    enabled: bool('UDP_DIAGNOSTICS', true),
    registerCommands: bool('UDP_REGISTER_COMMANDS', true),
    redact: bool('UDP_REDACT_DIAGNOSTICS', true),
  },

  defaults: {
    enabled: true,
    host: process.env.UDP_HOST || process.env.HOST || '0.0.0.0',
    port: int('UDP_PORT', int('PORT', 3000, { min: 0, max: 65_535 }), { min: 0, max: 65_535 }),
    type: enumValue('UDP_TYPE', new Set(['udp4', 'udp6']), 'udp4'),
    reuseAddr: bool('UDP_REUSE_ADDR', true),
    ipv6Only: bool('UDP_IPV6_ONLY', false),
    maxPacketSize: bytes('UDP_MAX_PACKET_BYTES', 8 * 1024, { min: 5, max: 65_507 }),
    recvBufferSize: bytes('UDP_RECV_BUFFER_SIZE', undefined, { min: 1024 }),
    sendBufferSize: bytes('UDP_SEND_BUFFER_SIZE', undefined, { min: 1024 }),

    session: {
      tickIntervalMs: int('UDP_SESSION_TICK_INTERVAL_MS', 25, { min: 1 }),
      cleanupIntervalMs: int('UDP_SESSION_CLEANUP_INTERVAL_MS', 5_000, { min: 10 }),
      idleTimeoutMs: int('UDP_SESSION_IDLE_TIMEOUT_MS', 60_000, { min: 100 }),
      maxSessions: int('UDP_MAX_SESSIONS', production ? 100_000 : 10_000, { min: 1 }),
      maxCleanupPerRun: int('UDP_SESSION_MAX_CLEANUP_PER_RUN', 2_000, { min: 1 }),
    },

    peer: {
      maxChunkSize: bytes('UDP_PEER_MAX_CHUNK_SIZE', 1_024, { min: 64 }),
      maxMessageSize: bytes('UDP_PEER_MAX_MESSAGE_SIZE', 256 * 1024, { min: 1 }),
      maxPending: int('UDP_PEER_MAX_PENDING', 256, { min: 1 }),
      maxQueue: int('UDP_PEER_MAX_QUEUE', 2_048, { min: 0 }),
      maxRetries: int('UDP_PEER_MAX_RETRIES', 8, { min: 0 }),
      initialRto: int('UDP_PEER_INITIAL_RTO_MS', 200, { min: 1 }),
      minRto: int('UDP_PEER_MIN_RTO_MS', 60, { min: 1 }),
      maxRto: int('UDP_PEER_MAX_RTO_MS', 2_000, { min: 1 }),
      ackDelay: int('UDP_PEER_ACK_DELAY_MS', 15, { min: 0 }),
      reorderWindow: int('UDP_PEER_REORDER_WINDOW', 64, { min: 1, max: 65_535 }),
      reassemblyTimeout: int('UDP_REASSEMBLY_TIMEOUT_MS', 5_000, { min: 10 }),
      maxReassemblyBuckets: int('UDP_MAX_REASSEMBLY_BUCKETS', 128, { min: 1 }),
      maxReassemblyParts: int('UDP_MAX_REASSEMBLY_PARTS', 256, { min: 1, max: 65_535 }),
      maxReassemblyBytes: bytes('UDP_MAX_REASSEMBLY_BYTES', 256 * 1024, { min: 1 }),
    },

    limits: {
      maxJsonBytes: bytes('UDP_MAX_JSON_BYTES', 64 * 1024, { min: 1 }),
      maxPayloadBytes: bytes('UDP_MAX_PAYLOAD_BYTES', 256 * 1024, { min: 1 }),
      memoryBudgetBytes: bytes('UDP_MEMORY_BUDGET_BYTES', 64 * 1024 * 1024, { min: 1024 }),
    },

    handshake: {
      mode: handshakeMode,
      secret: process.env.UDP_HANDSHAKE_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY || null,
      bindPort: bool('UDP_HANDSHAKE_BIND_PORT', true),
      rateLimit: {
        windowMs: int('UDP_HANDSHAKE_RATE_WINDOW_MS', 1_000, { min: 1 }),
        maxAttempts: int('UDP_HANDSHAKE_RATE_MAX', 20, { min: 0 }),
        maxEntries: int('UDP_HANDSHAKE_RATE_MAX_ENTRIES', 65_536, { min: 1 }),
      },
      amp: {
        maxFactor: number('UDP_AMPLIFICATION_MAX_FACTOR', 3, { min: 1, max: 100 }),
        maxBytes: bytes('UDP_AMPLIFICATION_MAX_BYTES', 65_536, { min: 5 }),
      },
    },

    codec: {
      mode: codecMode,
      allowLegacyJson: bool('UDP_ALLOW_LEGACY_JSON', true),

      encryption: {
        enabled: encryptionEnabled,
        required: encryptionRequired,
        algorithm: process.env.UDP_ENCRYPTION_ALGORITHM || 'aes-256-gcm',
        secrets: encryptionSecrets,
        activeKeyId: int('UDP_ENCRYPTION_ACTIVE_KEY_ID', 0, { min: 0, max: 15 }),
        bindHandshake: process.env.UDP_ENCRYPTION_BIND_HANDSHAKE || (handshakeMode === 'off' ? false : 'prefer'),
        requireValidated: bool('UDP_ENCRYPTION_REQUIRE_VALIDATED', handshakeMode !== 'off'),
        replayWindow: int('UDP_ENCRYPTION_REPLAY_WINDOW', 64, { min: 32, max: 65_536 }),
        maxKeyAttempts: int('UDP_ENCRYPTION_MAX_KEY_ATTEMPTS', 4, { min: 1, max: 16 }),
      },

      compression: {
        enabled: bool('UDP_COMPRESSION_ENABLED', false),
        algorithm: process.env.UDP_COMPRESSION_ALGORITHM || 'deflateRaw',
        allowBrotli: bool('UDP_COMPRESSION_ALLOW_BROTLI', true),
        level: int('UDP_COMPRESSION_LEVEL', 1, { min: 0, max: 9 }),
        minBytes: bytes('UDP_COMPRESSION_MIN_BYTES', 1_024),
        maxSyncBytes: bytes('UDP_COMPRESSION_MAX_SYNC_BYTES', 32 * 1024),
        minSavings: bytes('UDP_COMPRESSION_MIN_SAVINGS', 32),
        maxInflateBytes: bytes('UDP_COMPRESSION_MAX_INFLATE_BYTES', 64 * 1024),
        requireEncryption: bool('UDP_COMPRESSION_REQUIRE_ENCRYPTION', production),
        brotliQuality: int('UDP_COMPRESSION_BROTLI_QUALITY', 4, { min: 0, max: 11 }),
        brotliLgwin: int('UDP_COMPRESSION_BROTLI_LGWIN', 22, { min: 10, max: 24 }),
        brotliMinBytes: bytes('UDP_COMPRESSION_BROTLI_MIN_BYTES', 4 * 1024),
        brotliMaxSyncBytes: bytes('UDP_COMPRESSION_BROTLI_MAX_SYNC_BYTES', 16 * 1024),
      },
    },

    routes: {
      ping: bool('UDP_PING_ROUTE', true),
      pingPath: process.env.UDP_PING_PATH || 'ping',
      slashPing: bool('UDP_SLASH_PING_ROUTE', true),
      messages: {},
    },

    middleware: [],
  },

  // Named servers inherit every option from `defaults`.
  // Per-server environment example:
  //   UDP_TELEMETRY_PORT=4101
  //   UDP_TELEMETRY_HANDSHAKE_MODE=required
  //   UDP_TELEMETRY_AUTO_LISTEN=true
  servers: {
    default: {},
  },
};