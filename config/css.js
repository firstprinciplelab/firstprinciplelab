'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';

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

function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

function num(name, fallback, min = -Infinity, max = Infinity) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

function csv(name, fallback = []) {
  const value = string(name);
  return value === undefined
    ? [...fallback]
    : value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function json(name, fallback = {}) {
  const value = string(name);
  if (value === undefined) return fallback;
  try { return JSON.parse(value); }
  catch { return fallback; }
}

export default Object.freeze({
  enabled: bool('CSS_ENABLED', true),
  profile: string('CSS_PROFILE', production ? 'production' : 'enterprise'),
  environment,
  rootSelector: string('CSS_ROOT_SELECTOR', ':root'),
  scopeAttribute: string('CSS_SCOPE_ATTRIBUTE', 'data-rn-css-scope'),
  layer: string('CSS_LAYER', 'rawnode'),

  tokens: Object.freeze({ prefix: string('CSS_TOKEN_PREFIX', 'rn') }),
  themes: Object.freeze({
    attribute: string('CSS_THEME_ATTRIBUTE', 'data-rn-theme'),
    default: string('CSS_DEFAULT_THEME', 'default'),
  }),
  compiler: Object.freeze({
    scope: bool('CSS_SCOPE', true),
    minify: bool('CSS_MINIFY', production),
    workers: Object.freeze({
      enabled: bool('CSS_WORKERS', production),
      size: int('CSS_WORKER_SIZE', 1, 1, 64),
      thresholdBytes: int('CSS_WORKER_THRESHOLD_BYTES', 64 * 1024, 0),
      maxQueued: int('CSS_WORKER_MAX_QUEUED', 1_000, 1),
    }),
  }),
  atomic: Object.freeze({
    enabled: bool('CSS_ATOMIC_ENABLED', true),
    prefix: string('CSS_ATOMIC_PREFIX', 'rn-a'),
    layer: string('CSS_ATOMIC_LAYER', 'rawnode.utilities'),
  }),
  recipes: Object.freeze({ enabled: bool('CSS_RECIPES_ENABLED', true) }),
  runtime: Object.freeze({
    structuralReactivity: bool('CSS_STRUCTURAL_REACTIVITY', !production),
    scheduler: string('CSS_SCHEDULER', 'raf'),
  }),
  ssr: Object.freeze({
    collect: bool('CSS_SSR_COLLECT', true),
    inlineCritical: bool('CSS_SSR_INLINE_CRITICAL', true),
    stream: bool('CSS_SSR_STREAM', true),
  }),
  manifest: Object.freeze({
    required: bool('CSS_MANIFEST_REQUIRED', string('CSS_PROFILE') === 'strict'),
    path: string('CSS_MANIFEST_PATH', 'storage/framework/css/css-manifest.json'),
    verifyOnBoot: bool('CSS_MANIFEST_VERIFY_ON_BOOT', string('CSS_PROFILE') === 'strict'),
  }),
  hot: Object.freeze({
    enabled: bool('CSS_HOT_RELOAD', !production),
    paths: csv('CSS_HOT_PATHS', ['resources/css', 'resources/styles']),
    debounceMs: int('CSS_HOT_DEBOUNCE_MS', 75, 0),
  }),
  distribution: Object.freeze({
    enabled: bool('CSS_THEME_DISTRIBUTION', true),
    channel: string('CSS_THEME_CHANNEL', 'rawnode:css:themes'),
    namespace: string('CSS_THEME_NAMESPACE', string('APP_NAME', 'default')),
    signingKey: string('CSS_THEME_SIGNING_KEY'),
  }),
  persistence: Object.freeze({
    enabled: bool('CSS_THEME_PERSISTENCE', true),
    prefix: string('CSS_THEME_PERSISTENCE_PREFIX', 'rawnode:css:theme:'),
    ttl: string('CSS_THEME_PERSISTENCE_TTL', '30d'),
  }),
  coverage: Object.freeze({
    enabled: bool('CSS_COVERAGE', !production),
    maxSamples: int('CSS_COVERAGE_MAX_SAMPLES', 10_000, 1),
  }),
  profiling: Object.freeze({
    enabled: bool('CSS_PROFILING', !production),
    maxSnapshots: int('CSS_PROFILE_MAX_SNAPSHOTS', 2_000, 1),
  }),
  designSystem: Object.freeze({
    enabled: bool('CSS_DESIGN_SYSTEM_AUTHORING', !production),
    path: string('CSS_DESIGN_SYSTEM_PATH', 'resources/design-system/rawnode-css.json'),
    allowWrite: bool('CSS_DESIGN_SYSTEM_WRITE', !production),
  }),
  view: Object.freeze({
    nativeScopedStyles: bool('CSS_VIEW_NATIVE_SCOPED_STYLES', true),
    directive: string('CSS_VIEW_SCOPE_DIRECTIVE', 'cssscope'),
    globalDirective: string('CSS_VIEW_GLOBAL_DIRECTIVE', 'cssglobal'),
  }),
  transitions: Object.freeze({
    enabled: bool('CSS_TRANSITIONS', true),
    autoStart: bool('CSS_TRANSITIONS_AUTO_START', false),
    sdspa: bool('CSS_TRANSITIONS_SDSPA', true),
    live: bool('CSS_TRANSITIONS_LIVE', true),
    default: string('CSS_TRANSITION_DEFAULT', 'fade'),
  }),
  build: Object.freeze({
    enabled: bool('CSS_BUILD_OPTIMIZATION', true),
    outDir: string('CSS_BUILD_OUT_DIR', 'public/build/rawnode-css'),
    minify: bool('CSS_BUILD_MINIFY', true),
    pruneUnused: bool('CSS_BUILD_PRUNE_UNUSED', false),
    useCoverage: bool('CSS_BUILD_USE_COVERAGE', false),
    prewarmPaths: csv('CSS_BUILD_PREWARM_PATHS', ['resources/css', 'resources/styles']),
    prewarmConcurrency: int('CSS_BUILD_PREWARM_CONCURRENCY', 4, 1, 64),
    prewarmMaxFiles: int('CSS_BUILD_PREWARM_MAX_FILES', 10_000, 1),
  }),

  intelligence: Object.freeze({
    enabled: bool('CSS_INTELLIGENCE', true),
    replaceThreshold: num('CSS_INTELLIGENCE_REPLACE_THRESHOLD', 0.65, 0, 1),
    preferSheetReplace: bool('CSS_INTELLIGENCE_PREFER_SHEET_REPLACE', false),
  }),
  patches: Object.freeze({
    enabled: bool('CSS_PATCHES', true),
    application: string('CSS_PATCH_APPLICATION', string('APP_NAME', 'rawnode')),
    namespace: string('CSS_PATCH_NAMESPACE', 'default'),
    channel: string('CSS_PATCH_CHANNEL', 'rawnode:css:patches'),
    signingKey: string('CSS_PATCH_SIGNING_KEY'),
    signingKeyId: string('CSS_PATCH_SIGNING_KEY_ID', 'rawnode-css-v4'),
    requireSignature: bool('CSS_PATCH_REQUIRE_SIGNATURE', false),
    ttlMs: int('CSS_PATCH_TTL_MS', 5 * 60_000, 1),
    clockSkewMs: int('CSS_PATCH_CLOCK_SKEW_MS', 30_000, 0),
    autoStart: bool('CSS_PATCH_AUTO_START', false),
  }),
  designOps: Object.freeze({
    enabled: bool('CSS_DESIGNOPS', true),
    approval: Object.freeze({ minimumApprovals: int('CSS_DESIGNOPS_APPROVALS', 1, 0) }),
    policy: Object.freeze({
      requireCompatibility: bool('CSS_DESIGNOPS_REQUIRE_COMPATIBILITY', true),
      requireMigrationPlan: bool('CSS_DESIGNOPS_REQUIRE_MIGRATION', false),
    }),
    rollout: Object.freeze({
      defaultPercentage: num('CSS_DESIGNOPS_CANARY_PERCENT', 5, 0, 100),
      maxConcurrent: int('CSS_DESIGNOPS_MAX_CONCURRENT', 100, 1),
    }),
  }),
  federation: Object.freeze({
    enabled: bool('CSS_FEDERATION', true),
    strict: bool('CSS_FEDERATION_STRICT', production),
  }),
  delivery: Object.freeze({
    enabled: bool('CSS_DIFFERENTIAL_DELIVERY', true),
    earlyHints: bool('CSS_DELIVERY_EARLY_HINTS', true),
    prefetch: bool('CSS_DELIVERY_PREFETCH', true),
    cache: Object.freeze({
      maxEntries: int('CSS_EDGE_CACHE_ENTRIES', 10_000, 1),
      maxBytes: int('CSS_EDGE_CACHE_BYTES', 128 * 1024 * 1024, 1),
      ttlMs: int('CSS_EDGE_CACHE_TTL_MS', 60 * 60_000, 1),
    }),
  }),
  continuity: Object.freeze({
    enabled: bool('CSS_VISUAL_CONTINUITY', true),
    reducedMotion: string('CSS_CONTINUITY_REDUCED_MOTION', 'respect'),
    interruption: string('CSS_CONTINUITY_INTERRUPTION', 'replace'),
  }),
  adaptive: Object.freeze({
    enabled: bool('CSS_ADAPTIVE_DESIGN', true),
    initial: Object.freeze(json('CSS_ADAPTIVE_INITIAL', {})),
  }),
  quality: Object.freeze({
    enabled: bool('CSS_VISUAL_CONTRACTS', true),
    failOnError: bool('CSS_VISUAL_CONTRACTS_FAIL', production),
    budget: Object.freeze(json('CSS_VISUAL_BUDGET', {})),
  }),
  collaboration: Object.freeze({
    enabled: bool('CSS_COLLABORATION', !production),
    presenceTtlMs: int('CSS_COLLABORATION_PRESENCE_TTL_MS', 30_000, 1_000),
  }),
  optimization: Object.freeze({
    enabled: bool('CSS_CONTINUOUS_OPTIMIZATION', true),
    topology: Object.freeze(json('CSS_OPTIMIZATION_TOPOLOGY', {})),
    validation: Object.freeze(json('CSS_OPTIMIZATION_VALIDATION', {})),
  }),

  observability: Object.freeze({
    enabled: bool('CSS_METRICS', true),
    prefix: string('CSS_METRICS_PREFIX', 'rawnode_css'),
    historyLimit: int('CSS_METRICS_HISTORY', 256, 0),
  }),
  studio: Object.freeze({
    enabled: bool('CSS_STUDIO', !production),
    visual: bool('CSS_STUDIO_VISUAL', !production),
    intelligence: bool('CSS_STUDIO_INTELLIGENCE', !production),
  }),
  security: Object.freeze({
    rejectUnsafeSelectors: bool('CSS_REJECT_UNSAFE_SELECTORS', production),
    rejectDangerousUrls: bool('CSS_REJECT_DANGEROUS_URLS', production),
    allowGlobalEscape: bool('CSS_ALLOW_GLOBAL_ESCAPE', !production),
  }),
  limits: Object.freeze({
    maxSourceBytes: int('CSS_MAX_SOURCE_BYTES', production ? 1024 * 1024 : 2 * 1024 * 1024, 1),
    maxSheets: int('CSS_MAX_SHEETS', production ? 5_000 : 10_000, 1),
    maxRulesPerSheet: int('CSS_MAX_RULES_PER_SHEET', 100_000, 1),
    maxTokens: int('CSS_MAX_TOKENS', 100_000, 1),
    maxThemes: int('CSS_MAX_THEMES', 1_000, 1),
    maxRecipes: int('CSS_MAX_RECIPES', 10_000, 1),
    maxAtomicRules: int('CSS_MAX_ATOMIC_RULES', 100_000, 1),
    maxGraphNodes: int('CSS_MAX_GRAPH_NODES', 100_000, 1),
    maxGraphEdges: int('CSS_MAX_GRAPH_EDGES', 500_000, 1),
    maxSelectorBytes: int('CSS_MAX_SELECTOR_BYTES', 8_192, 1),
    maxVariableBytes: int('CSS_MAX_VARIABLE_BYTES', 65_536, 1),
    maxManifestBytes: int('CSS_MAX_MANIFEST_BYTES', 32 * 1024 * 1024, 1_024),
    maxCoverageSamples: int('CSS_MAX_COVERAGE_SAMPLES', 10_000, 1),
    maxProfileSnapshots: int('CSS_MAX_PROFILE_SNAPSHOTS', 2_000, 1),
    maxDesignSystemBytes: int('CSS_MAX_DESIGN_SYSTEM_BYTES', 8 * 1024 * 1024, 1_024),
    maxBuildBytes: int('CSS_MAX_BUILD_BYTES', 64 * 1024 * 1024, 1_024),
    maxIrSheets: int('CSS_MAX_IR_SHEETS', production ? 5_000 : 10_000, 1),
    maxIrNodes: int('CSS_MAX_IR_NODES', production ? 250_000 : 500_000, 1),
    maxStyleDiffChanges: int('CSS_MAX_STYLE_DIFF_CHANGES', 100_000, 1),
    maxPatchOperations: int('CSS_MAX_PATCH_OPERATIONS', production ? 10_000 : 25_000, 1),
    maxPatchBytes: int('CSS_MAX_PATCH_BYTES', production ? 2 * 1024 * 1024 : 8 * 1024 * 1024, 1_024),
    maxPatchJournalEntries: int('CSS_MAX_PATCH_JOURNAL', 50_000, 1),
    maxStyleQueryResults: int('CSS_MAX_STYLE_QUERY_RESULTS', 10_000, 1),
    maxInvalidations: int('CSS_MAX_INVALIDATIONS', 100_000, 1),
    maxDesignVersions: int('CSS_MAX_DESIGN_VERSIONS', 100_000, 1),
    maxDesignBranches: int('CSS_MAX_DESIGN_BRANCHES', 10_000, 1),
    maxDesignReleases: int('CSS_MAX_DESIGN_RELEASES', 100_000, 1),
    maxTenantRollouts: int('CSS_MAX_TENANT_ROLLOUTS', 1_000_000, 1),
    maxFederationApplications: int('CSS_MAX_FEDERATION_APPLICATIONS', 10_000, 1),
    maxFederationNamespaces: int('CSS_MAX_FEDERATION_NAMESPACES', 10_000, 1),
    maxPrefetchEdges: int('CSS_MAX_PREFETCH_EDGES', 100_000, 1),
    maxVisualTransitions: int('CSS_MAX_VISUAL_TRANSITIONS', 10_000, 1),
    maxSharedElements: int('CSS_MAX_SHARED_ELEMENTS', 10_000, 1),
    maxNavigationStates: int('CSS_MAX_NAVIGATION_STATES', 10_000, 1),
    maxAdaptiveRecipes: int('CSS_MAX_ADAPTIVE_RECIPES', 10_000, 1),
    maxVisualContracts: int('CSS_MAX_VISUAL_CONTRACTS', 10_000, 1),
    maxVisualAssertions: int('CSS_MAX_VISUAL_ASSERTIONS', 10_000, 1),
    maxVisualMatrixCases: int('CSS_MAX_VISUAL_MATRIX_CASES', 10_000, 1),
    maxCollaborationSessions: int('CSS_MAX_COLLABORATION_SESSIONS', 1_000, 1),
    maxCollaborationActors: int('CSS_MAX_COLLABORATION_ACTORS', 10_000, 1),
    maxDesignComments: int('CSS_MAX_DESIGN_COMMENTS', 100_000, 1),
    maxTelemetrySeries: int('CSS_MAX_TELEMETRY_SERIES', 100_000, 1),
  }),
});
