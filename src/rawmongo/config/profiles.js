'use strict';

const MiB = 1024 * 1024;

const COMPAT = Object.freeze({
  profile: 'compat',
  strict: false,
  topologyEngine: 'auto',
  retryReads: false,
  retryWrites: false,
  timeoutMS: 0,
  serverSelectionTimeoutMS: 30_000,
  connectTimeoutMS: 10_000,
  handshakeTimeoutMS: 10_000,
  authTimeoutMS: 15_000,
  heartbeatFrequencyMS: 10_000,
  minHeartbeatFrequencyMS: 500,
  localThresholdMS: 15,
  minPoolSize: 1,
  maxPoolSize: 10,
  maxConnecting: 2,
  waitQueueTimeoutMS: 5_000,
  maxWaitQueueSize: 100_000,
  maxIdleTimeMS: 0,
  gracefulCloseTimeoutMS: 10_000,
  maxMessageSizeBytes: 64 * MiB,
  maxBsonObjectSize: 16 * MiB,
  maxWriteBatchSize: 100_000,
  maxSections: 128,
  maxSequenceDocuments: 100_000,
  maxIdentifierDepth: 64,
  verifyChecksum: false,
  requireChecksum: false,
  strictFlags: false,
  segmentedWire: false,
  segmentedThresholdBytes: 64 * 1024,
  clientMemoryLimitBytes: 512 * MiB,
  poolMemoryLimitBytes: 128 * MiB,
  outboundHighWaterMarkBytes: 8 * MiB,
  outboundMaxItems: 10_000,
  inboundHighWaterMark: 16 * MiB,
  inboundLowWaterMark: 8 * MiB,
  maxMessagesPerTick: 256,
  maxWritesPerTick: 256,
  maxInFlightPerConnection: 10_000,
  cursorMaxDocuments: 10_000,
  cursorMaxBatchBytes: 16 * MiB,
  cursorMaxBytes: 0,
  cursorMaxQueuedOperations: 1024,
  cursorIdleTimeoutMS: 0,
  cursorPrefetchBatches: 0,
  changeStreamMaxResumeAttempts: 1,
  gridFSMaxBatchBytes: 8 * MiB,
  gridFSMaxConcurrentChunks: 4,
  operationHistoryLimit: 64,
  postCommitPolicy: 'propagate',
  transactionPostCommitPolicy: 'propagate',
  postRollbackPolicy: 'isolate',
  cacheFailurePolicy: 'propagate',
  codecFailurePolicy: 'propagate',
  observerFailurePolicy: 'isolate',
  destructiveIntentPolicy: 'allow',
  metricsCardinalityPolicy: 'drop',
  tracingEnabled: false,
  tracingMaxFinished: 256,
  flightRecorderEnabled: false,
  flightRecorderMaxItems: 512,
  flightRecorderMaxBytes: 4 * MiB,
  metricsMaxInstruments: 1_000,
  metricsMaxSeries: 20_000,
  metricsMaxSeriesPerInstrument: 2_000,
  metricsMaxLabels: 16,
  metricsMaxLabelValueBytes: 256,
  redactCommands: true,
  slowCommandMS: 50,
});

const ENTERPRISE = Object.freeze({
  ...COMPAT,
  profile: 'enterprise',
  topologyEngine: 'sdam',
  retryReads: true,
  retryWrites: true,
  minPoolSize: 0,
  maxPoolSize: 100,
  waitQueueTimeoutMS: 10_000,
  maxWaitQueueSize: 50_000,
  maxIdleTimeMS: 60_000,
  gracefulCloseTimeoutMS: 15_000,
  verifyChecksum: true,
  strictFlags: true,
  segmentedWire: true,
  clientMemoryLimitBytes: 1024 * MiB,
  poolMemoryLimitBytes: 256 * MiB,
  outboundHighWaterMarkBytes: 16 * MiB,
  outboundMaxItems: 25_000,
  inboundHighWaterMark: 32 * MiB,
  inboundLowWaterMark: 16 * MiB,
  maxInFlightPerConnection: 20_000,
  cursorMaxBytes: 256 * MiB,
  cursorIdleTimeoutMS: 300_000,
  cursorPrefetchBatches: 1,
  changeStreamMaxResumeAttempts: 3,
  operationHistoryLimit: 128,
  destructiveIntentPolicy: 'audit',
  metricsCardinalityPolicy: 'coalesce',
  tracingEnabled: true,
  tracingMaxFinished: 1_024,
  flightRecorderEnabled: true,
  flightRecorderMaxItems: 2_048,
  flightRecorderMaxBytes: 16 * MiB,
});

const PRODUCTION = Object.freeze({
  ...ENTERPRISE,
  profile: 'production',
  maxWaitQueueSize: 25_000,
  postCommitPolicy: 'propagate',
  destructiveIntentPolicy: 'audit',
  tracingMaxFinished: 512,
  flightRecorderMaxItems: 1_024,
  flightRecorderMaxBytes: 8 * MiB,
});

const STRICT = Object.freeze({
  ...PRODUCTION,
  profile: 'strict',
  strict: true,
  timeoutMS: 30_000,
  serverSelectionTimeoutMS: 15_000,
  connectTimeoutMS: 8_000,
  handshakeTimeoutMS: 8_000,
  authTimeoutMS: 10_000,
  maxMessageSizeBytes: 48 * MiB,
  outboundHighWaterMarkBytes: 8 * MiB,
  outboundMaxItems: 10_000,
  inboundHighWaterMark: 16 * MiB,
  inboundLowWaterMark: 8 * MiB,
  maxMessagesPerTick: 128,
  maxWritesPerTick: 128,
  maxInFlightPerConnection: 5_000,
  maxWaitQueueSize: 10_000,
  clientMemoryLimitBytes: 512 * MiB,
  poolMemoryLimitBytes: 128 * MiB,
  cursorMaxDocuments: 5_000,
  cursorMaxBatchBytes: 8 * MiB,
  cursorMaxBytes: 64 * MiB,
  cursorMaxQueuedOperations: 256,
  cursorIdleTimeoutMS: 120_000,
  cursorPrefetchBatches: 0,
  gridFSMaxBatchBytes: 4 * MiB,
  gridFSMaxConcurrentChunks: 2,
  slowCommandMS: 25,
  destructiveIntentPolicy: 'require',
  metricsCardinalityPolicy: 'error',
});

export const RAWMONGO_PROFILES = Object.freeze({
  compat: COMPAT,
  enterprise: ENTERPRISE,
  production: PRODUCTION,
  strict: STRICT,
});

function plain(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function merge(base, override) {
  const output = { ...base };
  if (!plain(override)) return output;
  for (const [key, value] of Object.entries(override)) {
    if (plain(value) && plain(output[key])) output[key] = merge(output[key], value);
    else if (value !== undefined) output[key] = value;
  }
  return output;
}

function positiveInteger(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const integer = Math.trunc(parsed);
  if (integer < min || integer > max) return fallback;
  return integer;
}

const INTEGER_OPTIONS = Object.freeze([
  'timeoutMS','serverSelectionTimeoutMS','connectTimeoutMS','handshakeTimeoutMS','authTimeoutMS',
  'heartbeatFrequencyMS','minHeartbeatFrequencyMS','localThresholdMS','minPoolSize','maxPoolSize',
  'maxConnecting','waitQueueTimeoutMS','maxWaitQueueSize','maxIdleTimeMS','gracefulCloseTimeoutMS',
  'maxMessageSizeBytes','maxBsonObjectSize','maxWriteBatchSize','maxSections','maxSequenceDocuments',
  'maxIdentifierDepth','segmentedThresholdBytes','clientMemoryLimitBytes','poolMemoryLimitBytes',
  'outboundHighWaterMarkBytes','outboundMaxItems','inboundHighWaterMark','inboundLowWaterMark',
  'maxMessagesPerTick','maxWritesPerTick','maxInFlightPerConnection','cursorMaxDocuments',
  'cursorMaxBatchBytes','cursorMaxBytes','cursorMaxQueuedOperations','cursorIdleTimeoutMS',
  'cursorPrefetchBatches','changeStreamMaxResumeAttempts','gridFSMaxBatchBytes','gridFSMaxConcurrentChunks',
  'operationHistoryLimit','tracingMaxFinished','flightRecorderMaxItems','flightRecorderMaxBytes',
  'metricsMaxInstruments','metricsMaxSeries','metricsMaxSeriesPerInstrument','metricsMaxLabels',
  'metricsMaxLabelValueBytes','slowCommandMS',
]);

export function normalizeRawMongoOptions(options = {}) {
  const requested = String(options.profile || options.compatibility || 'compat').trim().toLowerCase();
  const profile = RAWMONGO_PROFILES[requested] ? requested : 'compat';
  const preset = RAWMONGO_PROFILES[profile];
  const merged = merge(preset, options);

  for (const key of INTEGER_OPTIONS) merged[key] = positiveInteger(merged[key], preset[key], { min: 0 });

  merged.maxPoolSize = Math.max(1, merged.maxPoolSize);
  merged.minPoolSize = Math.min(merged.maxPoolSize, merged.minPoolSize);
  merged.maxConnecting = Math.max(1, Math.min(merged.maxPoolSize, merged.maxConnecting));
  merged.inboundLowWaterMark = Math.min(merged.inboundHighWaterMark, merged.inboundLowWaterMark);
  merged.poolMemoryLimitBytes = Math.min(merged.clientMemoryLimitBytes, Math.max(1, merged.poolMemoryLimitBytes));
  merged.maxSequenceDocuments = Math.min(merged.maxSequenceDocuments, merged.maxWriteBatchSize);
  merged.profile = profile;
  merged.strict = profile === 'strict' || merged.strict === true;
  for (const key of [
    'retryReads','retryWrites','redactCommands','verifyChecksum','requireChecksum','strictFlags',
    'segmentedWire','tracingEnabled','flightRecorderEnabled',
  ]) merged[key] = key === 'redactCommands' ? merged[key] !== false : merged[key] === true;
  for (const key of ['postCommitPolicy','transactionPostCommitPolicy','postRollbackPolicy','cacheFailurePolicy','codecFailurePolicy','observerFailurePolicy']) {
    if (!['isolate','collect','propagate'].includes(String(merged[key]))) merged[key] = preset[key];
  }
  if (!['allow','warn','audit','require'].includes(String(merged.destructiveIntentPolicy))) merged.destructiveIntentPolicy = preset.destructiveIntentPolicy;
  if (!['drop','coalesce','error'].includes(String(merged.metricsCardinalityPolicy))) merged.metricsCardinalityPolicy = preset.metricsCardinalityPolicy;
  return merged;
}

export function rawMongoProfile(name = 'compat') {
  const profile = RAWMONGO_PROFILES[String(name).toLowerCase()] || RAWMONGO_PROFILES.compat;
  return { ...profile };
}
