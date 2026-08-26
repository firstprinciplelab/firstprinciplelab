'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';
const configuredProfile = String(process.env.HELPERS_PROFILE || (production ? 'production' : 'enterprise')).trim().toLowerCase();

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
function csv(name, fallback = []) {
  const value = string(name);
  return value === undefined
    ? [...fallback]
    : [...new Set(value.split(',').map((entry) => entry.trim()).filter(Boolean))];
}

export default Object.freeze({
  enabled: bool('HELPERS_ENABLED', true),
  profile: configuredProfile,
  environment,
  required: bool('HELPERS_REQUIRED', true),
  failFast: bool('HELPERS_FAIL_FAST', production),
  compileOnBoot: bool('HELPERS_COMPILE_ON_BOOT', true),

  discovery: Object.freeze({
    enabled: bool('HELPERS_DISCOVERY', true),
    tagged: bool('HELPERS_DISCOVERY_TAGGED', true),
    tag: string('HELPERS_CONTRIBUTOR_TAG', 'helper.contributor'),
    paths: Object.freeze(csv('HELPERS_DISCOVERY_PATHS', ['app/Helpers'])),
    recursive: bool('HELPERS_DISCOVERY_RECURSIVE', true),
    maxFiles: integer('HELPERS_DISCOVERY_MAX_FILES', 1_000, 1, 100_000),
    failOnError: bool('HELPERS_DISCOVERY_FAIL_ON_ERROR', production),
  }),

  registry: Object.freeze({
    maxHelpers: integer('HELPERS_MAX_HELPERS', 10_000, 1, 1_000_000),
    maxAliases: integer('HELPERS_MAX_ALIASES', 50_000, 0, 2_000_000),
    maxMetadataBytes: integer('HELPERS_MAX_METADATA_BYTES', 64 * 1024, 256, 16 * 1024 * 1024),
  }),

  view: Object.freeze({
    enabled: bool('HELPERS_VIEW_ENABLED', true),
    preserveExisting: bool('HELPERS_VIEW_PRESERVE_EXISTING', true),
    includeAliases: bool('HELPERS_VIEW_INCLUDE_ALIASES', false),
    exposeRuntime: bool('HELPERS_VIEW_EXPOSE_RUNTIME', false),
    deny: Object.freeze(csv('HELPERS_VIEW_DENY', [
      'env', 'resolve', 'optionalResolve', 'bound', 'context', 'request', 'response',
      'connection', 'message', 'job', 'signal', 'deadline', 'redact', 'safeJson',
    ])),
  }),

  universal: Object.freeze({
    enabled: bool('HELPERS_UNIVERSAL_ENABLED', true),
    module: string('HELPERS_UNIVERSAL_MODULE', '#rawnode-helpers'),
  }),

  globals: Object.freeze({
    enabled: bool('HELPERS_GLOBALS_ENABLED', false),
    prefix: string('HELPERS_GLOBALS_PREFIX', ''),
    preserveExisting: bool('HELPERS_GLOBALS_PRESERVE_EXISTING', true),
    names: Object.freeze(csv('HELPERS_GLOBAL_NAMES', [])),
  }),

  manifest: Object.freeze({
    enabled: bool('HELPERS_MANIFEST_ENABLED', true),
    path: string('HELPERS_MANIFEST_PATH', 'storage/framework/helpers/helper-manifest.json'),
    maxBytes: integer('HELPERS_MANIFEST_MAX_BYTES', 16 * 1024 * 1024, 1_024, 256 * 1024 * 1024),
    required: bool('HELPERS_MANIFEST_REQUIRED', configuredProfile === 'strict'),
    verifyOnBoot: bool('HELPERS_MANIFEST_VERIFY_ON_BOOT', production),
    compareCurrent: bool('HELPERS_MANIFEST_COMPARE_CURRENT', production),
    writeOnBoot: bool('HELPERS_MANIFEST_WRITE_ON_BOOT', false),
  }),

  metrics: Object.freeze({
    enabled: bool('HELPERS_METRICS_ENABLED', true),
    prefix: string('HELPERS_METRICS_PREFIX', 'rawnode_helpers'),
    maxSeries: integer('HELPERS_METRICS_MAX_SERIES', integer('HELPERS_METRICS_MAX_HELPERS', 20_000, 1, 1_000_000), 1, 1_000_000),
    historyLimit: integer('HELPERS_METRICS_HISTORY', 512, 0, 1_000_000),
    slowMs: integer('HELPERS_SLOW_MS', 10, 0, 60_000),
  }),

  flightRecorder: Object.freeze({
    enabled: bool('HELPERS_FLIGHT_RECORDER_ENABLED', true),
    maxItems: integer('HELPERS_FLIGHT_RECORDER_ITEMS', 1_000, 1, 1_000_000),
    maxBytes: integer('HELPERS_FLIGHT_RECORDER_BYTES', 8 * 1024 * 1024, 1_024),
    maxArgumentBytes: integer('HELPERS_FLIGHT_RECORDER_ARGUMENT_BYTES', 8 * 1024, 0, 1_048_576),
  }),

  doctor: Object.freeze({
    runOnBoot: bool('HELPERS_DOCTOR_ON_BOOT', production),
    failOnError: bool('HELPERS_DOCTOR_FAIL_ON_ERROR', production),
  }),
});
