'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const environment = String(
  process.env.APP_ENV
  || process.env.NODE_ENV
  || 'development',
).trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value)
    && value >= minimum
    && value <= maximum
      ? value
      : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return Object.freeze([...fallback]);
  return Object.freeze([
    ...new Set(
      String(value)
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ]);
}

export default Object.freeze({
  enabled: bool('UDP_STUDIO_ENABLED', true),
  profile: process.env.UDP_STUDIO_PROFILE
    || (production ? 'production' : 'enterprise'),
  strict: bool('UDP_STUDIO_STRICT', true),
  failFast: bool('UDP_STUDIO_FAIL_FAST', production),
  bootSummary: bool('UDP_STUDIO_BOOT_SUMMARY', true),

  discovery: bool('UDP_STUDIO_DISCOVERY', !production),
  discoveryPaths: csv('UDP_STUDIO_DISCOVERY_PATHS', [
    'app/Udp',
    'resources/udp-studio/definitions',
    'resources/udp-studio/stories',
    'resources/udp-studio/scenarios',
  ]),
  sourceDirectories: csv('UDP_STUDIO_SOURCE_DIRS', [
    'app/Udp',
    'routes/udp',
    'resources/clients/udp',
    'resources/udp-studio',
  ]),
  registerDefinitions: bool('UDP_STUDIO_REGISTER_DEFINITIONS', false),

  manifest: Object.freeze({
    path: process.env.UDP_STUDIO_MANIFEST_PATH
      || 'storage/framework/udp-studio/manifests/udp-studio.json',
    clientPath: process.env.UDP_STUDIO_CLIENT_MANIFEST_PATH
      || 'resources/clients/udp/generated/routes.manifest.js',
    contractPath: process.env.UDP_STUDIO_CONTRACT_MANIFEST_PATH
      || 'storage/framework/udp-studio/manifests/contracts.json',
    required: bool('UDP_STUDIO_MANIFEST_REQUIRED', production),
    verifyOnBoot: bool('UDP_STUDIO_MANIFEST_VERIFY_ON_BOOT', production),
    requireSignature: bool('UDP_STUDIO_MANIFEST_REQUIRE_SIGNATURE', false),
  }),

  limits: Object.freeze({
    maxDefinitions: int('UDP_STUDIO_MAX_DEFINITIONS', 10_000, 1),
    maxApplications: int('UDP_STUDIO_MAX_APPLICATIONS', 1_000, 1),
    maxOperations: int('UDP_STUDIO_MAX_OPERATIONS', 50_000, 1),
    maxContractBytes: int('UDP_STUDIO_MAX_CONTRACT_BYTES', 1_048_576, 1_024),
    maxManifestBytes: int('UDP_STUDIO_MAX_MANIFEST_BYTES', 16_777_216, 1_024),
    maxGraphNodes: int('UDP_STUDIO_MAX_GRAPH_NODES', 100_000, 1),
    maxGraphEdges: int('UDP_STUDIO_MAX_GRAPH_EDGES', 500_000, 1),
    maxSourceBytes: int('UDP_STUDIO_MAX_SOURCE_BYTES', 8_388_608, 1_024),
    maxIssues: int('UDP_STUDIO_MAX_ISSUES', 2_000, 1),
  }),

  diagnostics: Object.freeze({
    maxDepth: int('UDP_STUDIO_DIAGNOSTIC_MAX_DEPTH', 12, 1, 64),
    maxEntries: int('UDP_STUDIO_DIAGNOSTIC_MAX_ENTRIES', 256, 1, 10_000),
    maxArrayItems: int('UDP_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS', 256, 1, 10_000),
    maxStringBytes: int('UDP_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES', 16_384, 64),
    maxNodes: int('UDP_STUDIO_DIAGNOSTIC_MAX_NODES', 10_000, 64),
  }),

  watch: Object.freeze({
    enabled: bool('UDP_STUDIO_WATCH', false),
    persistent: bool('UDP_STUDIO_WATCH_PERSISTENT', false),
    debounceMs: int('UDP_STUDIO_WATCH_DEBOUNCE_MS', 100, 10),
  }),

  lifecycle: Object.freeze({
    allowSocketCreate: false,
    allowBind: false,
    allowConnect: false,
    allowTransportStart: false,
    allowTransportAutoStart: false,
    allowControlPlaneListener: false,
    allowBackgroundAutoStart: false,
    explicitBackgroundOwner: 'udp:studio:watch',
    listenerOwners: Object.freeze([]),
  }),
});
