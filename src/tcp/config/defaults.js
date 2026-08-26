'use strict';

const MiB = 1024 * 1024;

export const COMPAT_PROFILE = Object.freeze({
  profile: 'compat',
  server: {
    host: '0.0.0.0', port: 0, backlog: 511, pauseOnConnect: true, allowHalfOpen: false,
    noDelay: true, keepAlive: true, keepAliveInitialDelay: 30_000, socketTimeoutMs: 120_000,
    maxConnections: 0, maxConnectionsPerIP: 0, maxNewConnectionsPerIPPerWindow: 0,
    newConnectionWindowMs: 1_000, maxRateLimitEntries: 65_536, rateLimitEntryTtlMs: 60_000,
    admissionTimeoutMs: 10_000, drainTimeoutMs: 10_000, forceCloseTimeoutMs: 2_000,
    unrefTimers: false,
  },
  flow: {
    maxFrameSize: 8 * MiB,
    maxQueueBytesPerSocket: 16 * MiB,
    maxQueueItemsPerSocket: 10_000,
    maxSocketWritableBytes: 64 * MiB,
    maxIngressBytesPerSocket: 32 * MiB,
    maxIngressFramesPerSocket: 10_000,
    ingressHighWaterBytes: 16 * MiB,
    ingressLowWaterBytes: 8 * MiB,
    maxGlobalBufferedBytes: 0,
    overflow: 'disconnect',
  },
  protocol: {
    versions: [2, 1], preferredVersion: 2, wireFormat: 'object', maxEventNameLength: 128,
    reservedEventPrefixes: ['__rn:'], maxEventsPerSecond: 0, maxBytesPerSecond: 0,
    maxPendingAcks: 10_000, ackTimeoutMs: 10_000, handshakeTimeoutMs: 10_000,
    messageTimeoutMs: 30_000, onViolation: 'disconnect', handlerMode: 'serial',
    maxConcurrentHandlers: 1, maxRoomsPerSocket: 0,
  },
  compression: {
    enabled: false, advertise: true, algorithm: 'deflate', thresholdBytes: 1_024, level: 6,
    maxInputBytes: 8 * MiB, maxInflateBytes: 8 * MiB, maxRatio: 100, ratioGraceBytes: 64 * 1024,
    maxConcurrent: 8, maxQueued: 1_000, timeoutMs: 10_000,
  },
  workers: {
    json: { enabled: false, asyncThresholdBytes: 64 * 1024, poolSize: 2, maxPending: 2_000, maxPendingBytes: 64 * MiB, timeoutMs: 30_000, maxRespawns: 5, unref: true },
    stringify: { enabled: false, asyncThresholdBytes: 64 * 1024, poolSize: 2, maxPending: 2_000, maxPendingBytes: 64 * MiB, timeoutMs: 30_000, maxRespawns: 5, unref: true },
  },
  observability: { enabled: false, metricsPrefix: 'rawnode_tcp_', maxLabelsPerMetric: 1_024, maxLabelLength: 128, historyLimit: 256, logProtocolErrors: true },
  security: { trustProxy: false, proxyProtocol: false, redact: true },
});

export const ENTERPRISE_PROFILE = Object.freeze({
  ...COMPAT_PROFILE,
  profile: 'enterprise',
  server: Object.freeze({
    ...COMPAT_PROFILE.server,
    maxConnections: 100_000,
    maxConnectionsPerIP: 2_000,
    maxNewConnectionsPerIPPerWindow: 200,
    maxRateLimitEntries: 100_000,
    admissionTimeoutMs: 5_000,
  }),
  flow: Object.freeze({
    ...COMPAT_PROFILE.flow,
    maxQueueBytesPerSocket: 8 * MiB,
    maxQueueItemsPerSocket: 4_096,
    maxIngressBytesPerSocket: 16 * MiB,
    maxIngressFramesPerSocket: 4_096,
    ingressHighWaterBytes: 8 * MiB,
    ingressLowWaterBytes: 4 * MiB,
    maxGlobalBufferedBytes: 512 * MiB,
  }),
  protocol: Object.freeze({
    ...COMPAT_PROFILE.protocol,
    maxEventsPerSecond: 5_000,
    maxBytesPerSecond: 32 * MiB,
    maxPendingAcks: 2_048,
    maxRoomsPerSocket: 1_024,
  }),
  compression: Object.freeze({ ...COMPAT_PROFILE.compression, maxConcurrent: 4, maxQueued: 256 }),
  observability: Object.freeze({ ...COMPAT_PROFILE.observability, enabled: true }),
});

export const TCP_PROFILES = Object.freeze({ compat: COMPAT_PROFILE, enterprise: ENTERPRISE_PROFILE });
export default TCP_PROFILES;
