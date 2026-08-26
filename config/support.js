'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function integer(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

export default Object.freeze({
  enabled: bool('SUPPORT_ENABLED', true),
  profile: process.env.SUPPORT_PROFILE || (production ? 'production' : 'compat'),
  environment,
  failFast: bool('SUPPORT_FAIL_FAST', production),
  bootSummary: bool('SUPPORT_BOOT_SUMMARY', false),

  facade: Object.freeze({
    maxFacades: integer('SUPPORT_FACADE_MAX', 1_024, 1, 100_000),
    diagnostics: bool('SUPPORT_FACADE_DIAGNOSTICS', true),
    methodCache: bool('SUPPORT_FACADE_METHOD_CACHE', true),
  }),

  pipeline: Object.freeze({
    maxDepth: integer('SUPPORT_PIPELINE_MAX_DEPTH', 128, 1, 10_000),
    timeoutMs: integer('SUPPORT_PIPELINE_TIMEOUT_MS', production ? 30_000 : 0, 0, 24 * 60 * 60_000),
    maxPipelines: integer('SUPPORT_PIPELINE_MAX_PLANS', 2_048, 1, 100_000),
    unrefTimers: process.env.SUPPORT_PIPELINE_UNREF_TIMERS !== 'false',
  }),

  legacy: Object.freeze({
    hash: Object.freeze({
      enabled: process.env.SUPPORT_LEGACY_HASH !== 'false',
      generate: process.env.SUPPORT_LEGACY_HASH_GENERATE || 'legacy',
    }),
    jwt: Object.freeze({
      enabled: process.env.SUPPORT_LEGACY_JWT !== 'false',
      maxTokenBytes: integer('SUPPORT_LEGACY_JWT_MAX_TOKEN_BYTES', production ? 64 * 1024 : 128 * 1024, 256, 16 * 1024 * 1024),
      maxHeaderBytes: integer('SUPPORT_LEGACY_JWT_MAX_HEADER_BYTES', 16 * 1024, 64, 1024 * 1024),
      maxPayloadBytes: integer('SUPPORT_LEGACY_JWT_MAX_PAYLOAD_BYTES', production ? 48 * 1024 : 96 * 1024, 64, 16 * 1024 * 1024),
      maxSignatureBytes: integer('SUPPORT_LEGACY_JWT_MAX_SIGNATURE_BYTES', 16 * 1024, 32, 1024 * 1024),
    }),
  }),

  observability: Object.freeze({
    enabled: process.env.SUPPORT_METRICS !== 'false',
    prefix: process.env.SUPPORT_METRICS_PREFIX || 'rawnode_support',
    maxSeries: integer('SUPPORT_METRICS_MAX_SERIES', 4_096, 32, 1_000_000),
    historyLimit: integer('SUPPORT_METRICS_HISTORY', 512, 0, 100_000),
    recorderItems: integer('SUPPORT_RECORDER_MAX_ITEMS', 1_000, 0, 100_000),
    recorderBytes: integer('SUPPORT_RECORDER_MAX_BYTES', 8 * 1024 * 1024, 0, 1024 * 1024 * 1024),
  }),
});
