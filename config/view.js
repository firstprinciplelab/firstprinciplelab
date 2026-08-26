'use strict';

// config/view.js — RawNode View Enterprise Foundation
// Undefined policy values are intentional: ViewConfiguration applies the
// selected compatibility profile without this file silently weakening it.

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';

function optionalBool(name) {
  const value = process.env[name];
  if (value == null || value === '') return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return undefined;
}
function optionalInt(name, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = process.env[name];
  if (value == null || value === '') return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : undefined;
}
function optionalCsv(name) {
  const value = process.env[name];
  return value == null || value === ''
    ? undefined
    : String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

export default Object.freeze({
  profile: process.env.VIEW_PROFILE || (production ? 'enterprise' : 'compat'),
  environment,
  root: process.env.VIEW_ROOT || 'resources/views',
  compiler: process.env.RAWNODE_VIEW_COMPILER || 'ir',
  hydrate: optionalBool('RAWNODE_VIEW_HYDRATE'),
  watch: optionalBool('VIEW_WATCH'),

  cache: Object.freeze({
    maxItems: optionalInt('VIEW_CACHE_MAX_ITEMS', 1),
    stdTTL: optionalInt('VIEW_CACHE_TTL', 0),
    useBuffer: false,
  }),

  manifest: Object.freeze({
    enabled: optionalBool('VIEW_MANIFEST'),
    required: optionalBool('VIEW_MANIFEST_REQUIRED'),
    path: process.env.VIEW_MANIFEST_PATH || 'storage/framework/views/manifest.json',
    outDir: process.env.VIEW_CACHE_PATH || 'storage/framework/views',
    verifyIntegrity: optionalBool('VIEW_MANIFEST_VERIFY_INTEGRITY'),
    verifyBytes: optionalBool('VIEW_MANIFEST_VERIFY_BYTES'),
    strictCompatibility: optionalBool('VIEW_MANIFEST_STRICT_COMPATIBILITY'),
    allowV1: optionalBool('VIEW_MANIFEST_ALLOW_V1'),
    allowLazyFallback: optionalBool('VIEW_MANIFEST_LAZY_FALLBACK'),
    enforceRoot: optionalBool('VIEW_MANIFEST_ENFORCE_ROOT'),
    maxArtifactBytes: optionalInt('VIEW_MANIFEST_MAX_ARTIFACT_BYTES', 1),
  }),

  security: Object.freeze({
    allowedProtocols: optionalCsv('VIEW_ALLOWED_PROTOCOLS'),
    allowRelativeUrls: optionalBool('VIEW_ALLOW_RELATIVE_URLS'),
    allowFragments: optionalBool('VIEW_ALLOW_FRAGMENTS'),
    allowProtocolRelative: optionalBool('VIEW_ALLOW_PROTOCOL_RELATIVE'),
    requireTrustedHtmlForRaw: optionalBool('VIEW_REQUIRE_TRUSTED_RAW'),
    acceptLegacyTrustedHtml: optionalBool('VIEW_ACCEPT_LEGACY_TRUSTED_HTML'),
    untrustedRawPolicy: process.env.VIEW_UNTRUSTED_RAW_POLICY || undefined,
    rawAttributePolicy: process.env.VIEW_RAW_ATTRIBUTE_POLICY || undefined,
    markdownHtmlPolicy: process.env.VIEW_MARKDOWN_HTML_POLICY || 'escape',
    protectReservedHelpers: optionalBool('VIEW_PROTECT_RESERVED_HELPERS'),
  }),

  limits: Object.freeze({
    maxSourceBytes: optionalInt('VIEW_MAX_SOURCE_BYTES', 1),
    maxMarkdownBytes: optionalInt('VIEW_MAX_MARKDOWN_BYTES', 1),
    maxOutputBytes: optionalInt('VIEW_MAX_OUTPUT_BYTES', 1),
    maxIncludeDepth: optionalInt('VIEW_MAX_INCLUDE_DEPTH', 1),
    maxComponentDepth: optionalInt('VIEW_MAX_COMPONENT_DEPTH', 1),
    maxLayoutDepth: optionalInt('VIEW_MAX_LAYOUT_DEPTH', 1),
    maxSections: optionalInt('VIEW_MAX_SECTIONS', 1),
    maxStacks: optionalInt('VIEW_MAX_STACKS', 1),
    maxOnceKeys: optionalInt('VIEW_MAX_ONCE_KEYS', 1),
    maxIterations: optionalInt('VIEW_MAX_ITERATIONS', 1),
    maxCallbacks: optionalInt('VIEW_MAX_CALLBACKS', 1),
    maxProps: optionalInt('VIEW_MAX_PROPS', 1),
    deadlineMs: optionalInt('VIEW_DEADLINE_MS', 0),
  }),

  lifecycle: Object.freeze({
    closeTimeoutMs: optionalInt('VIEW_CLOSE_TIMEOUT_MS', 1, 120_000),
    watcherDebounceMs: optionalInt('VIEW_WATCH_DEBOUNCE_MS', 0, 10_000),
  }),

  observability: Object.freeze({
    enabled: process.env.VIEW_OBSERVABILITY !== 'false',
    slowMs: optionalInt('VIEW_SLOW_MS', 0),
    historyLimit: optionalInt('VIEW_HISTORY_LIMIT', 1),
    prefix: process.env.VIEW_METRICS_PREFIX || 'rawnode_view',
  }),

  universal: Object.freeze({
    enabled: optionalBool('VIEW_UNIVERSAL_ENABLED'),
    profile: process.env.VIEW_UNIVERSAL_PROFILE || undefined,
    autoBoot: optionalBool('VIEW_UNIVERSAL_AUTO_BOOT'),
    rootSelector: process.env.VIEW_UNIVERSAL_ROOT || undefined,
    wrapRoot: optionalBool('VIEW_UNIVERSAL_WRAP_ROOT'),
    rootTag: process.env.VIEW_UNIVERSAL_ROOT_TAG || 'div',
    rootClass: process.env.VIEW_UNIVERSAL_ROOT_CLASS || undefined,
    browserEntry: process.env.VIEW_UNIVERSAL_ENTRY || '#universal-view',
    browserBoot: process.env.VIEW_UNIVERSAL_BOOT || '/assets/js/view/universal/boot.js',
    moduleBase: process.env.VIEW_UNIVERSAL_MODULE_BASE || '/__rnv__/views/',
    descriptorScript: optionalBool('VIEW_UNIVERSAL_DESCRIPTOR_SCRIPT'),
    stateScript: optionalBool('VIEW_UNIVERSAL_STATE_SCRIPT'),
    allowCustomCapabilities: optionalBool('VIEW_UNIVERSAL_CUSTOM_CAPABILITIES'),
    allowDynamicModules: optionalBool('VIEW_UNIVERSAL_DYNAMIC_MODULES'),
    requireManifestModules: optionalBool('VIEW_UNIVERSAL_REQUIRE_MANIFEST_MODULES'),
    capabilities: Object.freeze(optionalCsv('VIEW_UNIVERSAL_CAPABILITIES') || []),
    state: Object.freeze({
      maxBytes: optionalInt('VIEW_UNIVERSAL_STATE_BYTES', 1),
      maxDepth: optionalInt('VIEW_UNIVERSAL_STATE_DEPTH', 1, 256),
      maxKeys: optionalInt('VIEW_UNIVERSAL_STATE_KEYS', 1),
      maxArrayItems: optionalInt('VIEW_UNIVERSAL_STATE_ARRAY_ITEMS', 1),
      maxStringBytes: optionalInt('VIEW_UNIVERSAL_STATE_STRING_BYTES', 1),
      deny: Object.freeze(optionalCsv('VIEW_UNIVERSAL_STATE_DENY') || []),
      rejectSecretLikeKeys: optionalBool('VIEW_UNIVERSAL_REJECT_SECRET_KEYS'),
      getterPolicy: process.env.VIEW_UNIVERSAL_STATE_GETTERS || 'reject',
    }),
    manifest: Object.freeze({
      enabled: optionalBool('VIEW_UNIVERSAL_MANIFEST'),
      required: optionalBool('VIEW_UNIVERSAL_MANIFEST_REQUIRED'),
      path: process.env.VIEW_UNIVERSAL_MANIFEST_PATH || 'storage/framework/views/universal-manifest.json',
      verifyIntegrity: optionalBool('VIEW_UNIVERSAL_MANIFEST_VERIFY_INTEGRITY'),
      verifyArtifacts: optionalBool('VIEW_UNIVERSAL_MANIFEST_VERIFY_ARTIFACTS'),
      enforceRoot: optionalBool('VIEW_UNIVERSAL_MANIFEST_ENFORCE_ROOT'),
    }),
    security: Object.freeze({
      sameOriginModules: optionalBool('VIEW_UNIVERSAL_SAME_ORIGIN_MODULES'),
      requireIntegrity: optionalBool('VIEW_UNIVERSAL_REQUIRE_INTEGRITY'),
      allowModuleAliases: optionalBool('VIEW_UNIVERSAL_ALLOW_ALIASES'),
      allowedModulePrefixes: Object.freeze(optionalCsv('VIEW_UNIVERSAL_MODULE_PREFIXES') || ['#', '/__rnv__/views/', '/assets/js/']),
      allowedModuleOrigins: Object.freeze(optionalCsv('VIEW_UNIVERSAL_MODULE_ORIGINS') || []),
    }),
    lifecycle: Object.freeze({
      hydrationTimeoutMs: optionalInt('VIEW_UNIVERSAL_HYDRATION_TIMEOUT', 0, 300_000),
      islandTimeoutMs: optionalInt('VIEW_UNIVERSAL_ISLAND_TIMEOUT', 0, 300_000),
      companionTimeoutMs: optionalInt('VIEW_UNIVERSAL_COMPANION_TIMEOUT', 0, 300_000),
    }),
  }),

  namespaces: Object.freeze({}),
  themes: Object.freeze({}),
  tenants: Object.freeze({}),
  markdown: Object.freeze({ extensions: Object.freeze(['admonitions', 'taskLists', 'codeTabs']) }),
});
