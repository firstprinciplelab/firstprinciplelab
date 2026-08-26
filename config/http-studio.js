'use strict';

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
function integer(name, fallback, minimum = 0) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}
function csv(name, fallback = []) {
  const value = process.env[name];
  return value == null || value === ''
    ? [...fallback]
    : [...new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean))];
}
const production = ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase());

export default Object.freeze({
  enabled: bool('HTTP_STUDIO_ENABLED', true),
  profile: process.env.HTTP_STUDIO_PROFILE || (production ? 'production' : 'enterprise'),
  strict: bool('HTTP_STUDIO_STRICT', true),
  failFast: bool('HTTP_STUDIO_FAIL_FAST', production),
  discovery: bool('HTTP_STUDIO_DISCOVERY', !production),
  discoveryPaths: csv('HTTP_STUDIO_DISCOVERY_PATHS', [
    'app/Http',
    'resources/http-studio/definitions',
    'resources/http-studio/stories',
    'resources/http-studio/scenarios',
  ]),
  sourceDirectories: csv('HTTP_STUDIO_SOURCE_DIRS', [
    'app/Http',
    'routes/http',
    'resources/assets/js/http',
    'resources/http-studio',
  ]),
  registerDefinitions: bool('HTTP_STUDIO_REGISTER_DEFINITIONS', false),
  manifest: Object.freeze({
    path: process.env.HTTP_STUDIO_MANIFEST_PATH || 'storage/framework/http-studio/manifests/http-studio.json',
    clientPath: process.env.HTTP_STUDIO_CLIENT_MANIFEST_PATH || 'resources/assets/js/http/generated/http.routes.manifest.js',
    contractPath: process.env.HTTP_STUDIO_CONTRACT_MANIFEST_PATH || 'storage/framework/http-studio/manifests/contracts.json',
    required: bool('HTTP_STUDIO_MANIFEST_REQUIRED', production),
    verifyOnBoot: bool('HTTP_STUDIO_MANIFEST_VERIFY_ON_BOOT', production),
    requireSignature: bool('HTTP_STUDIO_MANIFEST_REQUIRE_SIGNATURE', false),
  }),
  openapi: Object.freeze({
    enabled: bool('HTTP_STUDIO_OPENAPI_ENABLED', true),
    path: process.env.HTTP_STUDIO_OPENAPI_PATH || 'storage/framework/http-studio/openapi/openapi.json',
    title: process.env.HTTP_STUDIO_OPENAPI_TITLE || process.env.APP_NAME || 'RawNode HTTP API',
    version: process.env.HTTP_STUDIO_OPENAPI_VERSION || '1.0.0',
  }),
  limits: Object.freeze({
    maxDefinitions: integer('HTTP_STUDIO_MAX_DEFINITIONS', 20_000, 1),
    maxApplications: integer('HTTP_STUDIO_MAX_APPLICATIONS', 2_000, 1),
    maxEndpoints: integer('HTTP_STUDIO_MAX_ENDPOINTS', 50_000, 1),
    maxContractBytes: integer('HTTP_STUDIO_MAX_CONTRACT_BYTES', 1_048_576, 1_024),
    maxManifestBytes: integer('HTTP_STUDIO_MAX_MANIFEST_BYTES', 33_554_432, 1_024),
    maxIssues: integer('HTTP_STUDIO_MAX_ISSUES', 5_000, 1),
    maxSourceBytes: integer('HTTP_STUDIO_MAX_SOURCE_BYTES', 8_388_608, 1_024),
  }),
  diagnostics: Object.freeze({
    maxDepth: integer('HTTP_STUDIO_DIAGNOSTIC_MAX_DEPTH', 12, 1),
    maxEntries: integer('HTTP_STUDIO_DIAGNOSTIC_MAX_ENTRIES', 256, 1),
    maxArrayItems: integer('HTTP_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS', 256, 1),
    maxStringBytes: integer('HTTP_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES', 16_384, 64),
    maxNodes: integer('HTTP_STUDIO_DIAGNOSTIC_MAX_NODES', 10_000, 64),
    includeStack: bool('HTTP_STUDIO_DIAGNOSTIC_INCLUDE_STACK', false),
  }),
  watch: Object.freeze({
    enabled: false,
    debounceMs: integer('HTTP_STUDIO_WATCH_DEBOUNCE_MS', 100, 10),
    persistent: bool('HTTP_STUDIO_WATCH_PERSISTENT', false),
  }),
  lifecycle: Object.freeze({
    allowListen: false,
    allowServerCreate: false,
    allowTransportStart: false,
    allowTransportAutoStart: false,
    allowControlPlaneListener: false,
    allowBackgroundAutoStart: false,
  }),
});
