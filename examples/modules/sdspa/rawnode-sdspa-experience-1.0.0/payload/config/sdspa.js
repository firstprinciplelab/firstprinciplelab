'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};
const int = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) ? value : fallback;
};
const csv = (name, fallback = []) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return [...new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean))];
};

export default {
  enabled: bool('SDSPA_ENABLED', true),
  profile: process.env.SDSPA_PROFILE || (process.env.NODE_ENV === 'production' ? 'production' : 'enterprise'),
  layout: process.env.SDSPA_LAYOUT || 'layouts.app',
  target: process.env.SDSPA_TARGET || '#app',
  layoutTarget: process.env.SDSPA_LAYOUT_TARGET || '#rn-layout',
  layoutOnSpa: bool('SDSPA_LAYOUT_ON_SPA', true),
  morph: bool('SDSPA_MORPH', true),
  preserveScroll: bool('SDSPA_PRESERVE_SCROLL', true),
  titleStrategy: process.env.SDSPA_TITLE_STRATEGY || 'server',
  regions: csv('SDSPA_REGIONS', []),
  middleware: csv('SDSPA_MIDDLEWARE', []),

  protocol: {
    version: int('SDSPA_PROTOCOL_VERSION', 3),
    acceptedVersions: [3, 2],
    requestHeaders: ['X-RawNode-SDSPA', 'X-RawNode-SPA', 'X-RawPress-SPA', 'X-RN-SDSPA'],
    queryKeys: ['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode'],
    html: true,
    json: true,
    maxManifestBytes: int('SDSPA_MAX_MANIFEST_BYTES', 512 * 1024),
    maxHeaderBytes: int('SDSPA_MAX_HEADER_BYTES', 16 * 1024),
  },

  head: {
    enabled: true,
    managedAttribute: 'data-rn-head-key',
    shellAttribute: 'data-rn-head-shell',
    allowInlineScripts: bool('SDSPA_ALLOW_INLINE_SCRIPTS', false),
    allowJsonLd: true,
  },

  navigation: {
    enabled: true,
    sameOrigin: bool('SDSPA_SAME_ORIGIN', true),
    interceptLinks: bool('SDSPA_LINKS', true),
    interceptForms: bool('SDSPA_FORMS', true),
    interceptMultipart: bool('SDSPA_MULTIPART', false),
    interceptUnsafeForms: bool('SDSPA_UNSAFE_FORMS', false),
    timeoutMs: int('SDSPA_TIMEOUT_MS', 30_000),
    allowedPrefixes: csv('SDSPA_ALLOWED_PREFIXES', ['/']),
    deny: csv('SDSPA_DENY', []),
    allowedModulePathPrefixes: csv('SDSPA_MODULE_PATH_PREFIXES', ['/assets/js/']),
    allowedAssetPathPrefixes: csv('SDSPA_ASSET_PATH_PREFIXES', ['/assets/']),
    redirectLimit: int('SDSPA_REDIRECT_LIMIT', 10),
    fallback: 'reload',
  },

  history: {
    enabled: bool('SDSPA_HISTORY', true),
    restoreOnPop: bool('SDSPA_HISTORY_RESTORE', true),
    stateBytes: int('SDSPA_HISTORY_STATE_BYTES', 64 * 1024),
  },
  scroll: {
    restore: bool('SDSPA_SCROLL_RESTORE', true),
    topOnNavigate: bool('SDSPA_SCROLL_TOP', true),
    preserveContainers: true,
  },
  focus: {
    restore: true,
    target: null,
    announce: bool('SDSPA_ANNOUNCE', true),
  },

  client: {
    enabled: bool('SDSPA_CLIENT', true),
    scriptPath: process.env.SDSPA_CLIENT_SCRIPT || '/assets/js/rawnode-sdspa.js',
    autoStart: bool('SDSPA_CLIENT_AUTOSTART', true),
    exposeGlobal: true,
  },

  lifecycle: {
    modulesRequired: bool('SDSPA_MODULES_REQUIRED', true),
    unmountTimeoutMs: int('SDSPA_UNMOUNT_TIMEOUT_MS', 5_000),
    mountTimeoutMs: int('SDSPA_MOUNT_TIMEOUT_MS', 15_000),
    hydrationTimeoutMs: int('SDSPA_HYDRATION_TIMEOUT_MS', 15_000),
    liveTimeoutMs: int('SDSPA_LIVE_TIMEOUT_MS', 10_000),
    editorTimeoutMs: int('SDSPA_EDITOR_TIMEOUT_MS', 15_000),
  },

  assets: {
    waitForStyles: bool('SDSPA_WAIT_FOR_STYLES', true),
    waitForCriticalImages: bool('SDSPA_WAIT_FOR_CRITICAL_IMAGES', true),
    styleTimeoutMs: int('SDSPA_STYLE_TIMEOUT_MS', 10_000),
    scriptTimeoutMs: int('SDSPA_SCRIPT_TIMEOUT_MS', 15_000),
    imageTimeoutMs: int('SDSPA_IMAGE_TIMEOUT_MS', 10_000),
    failFast: bool('SDSPA_ASSET_FAIL_FAST', true),
    allowInlineScripts: bool('SDSPA_ALLOW_INLINE_SCRIPTS', false),
    allowClassicScripts: bool('SDSPA_ALLOW_CLASSIC_SCRIPTS', false),
    allowInlineStyles: bool('SDSPA_ALLOW_INLINE_STYLES', false),
    maxRecords: int('SDSPA_ASSET_MAX_RECORDS', 10_000),
    maxPerPage: int('SDSPA_ASSET_MAX_PER_PAGE', 512),
    allowedModulePrefixes: csv('SDSPA_MODULE_PREFIXES', ['#', '/assets/js/', './', '../']),
    allowedOrigins: csv('SDSPA_ASSET_ALLOWED_ORIGINS', []),
  },

  prefetch: {
    enabled: bool('SDSPA_PREFETCH', true),
    mode: process.env.SDSPA_PREFETCH_MODE || 'intent',
    intent: bool('SDSPA_PREFETCH_INTENT', true),
    maxConcurrent: int('SDSPA_PREFETCH_CONCURRENCY', 2),
    maxEntries: int('SDSPA_PREFETCH_MAX_ENTRIES', 64),
    maxBytes: int('SDSPA_PREFETCH_MAX_BYTES', 8 * 1024 * 1024),
    ttlMs: int('SDSPA_PREFETCH_TTL_MS', 30_000),
    hoverDelayMs: int('SDSPA_PREFETCH_HOVER_MS', 75),
  },
  cache: {
    enabled: bool('SDSPA_CACHE', true),
    maxEntries: int('SDSPA_CACHE_MAX_ENTRIES', 64),
    maxBytes: int('SDSPA_CACHE_MAX_BYTES', 16 * 1024 * 1024),
    ttlMs: int('SDSPA_CACHE_TTL_MS', 30_000),
    offline: process.env.SDSPA_OFFLINE || 'last-success',
  },

  security: {
    sameOrigin: bool('SDSPA_SECURITY_SAME_ORIGIN', true),
    allowedOrigins: csv('SDSPA_ALLOWED_ORIGINS', []),
    allowedRedirectOrigins: csv('SDSPA_REDIRECT_ORIGINS', []),
    requireNonceForScripts: bool('SDSPA_REQUIRE_SCRIPT_NONCE', false),
    failOnCrossOrigin: bool('SDSPA_FAIL_ON_CROSS_ORIGIN', process.env.NODE_ENV === 'production'),
    rejectInlineScripts: bool('SDSPA_REJECT_INLINE_SCRIPTS', true),
    redact: true,
  },

  diagnostics: {
    enabled: bool('SDSPA_DIAGNOSTICS', true),
    internalRoutes: bool('SDSPA_INTERNAL_ROUTES', false),
    authorize: null,
    basePath: process.env.SDSPA_INTERNAL_BASE || '/__rawnode/sdspa',
  },
  metrics: {
    enabled: process.env.SDSPA_METRICS !== 'false',
    prefix: process.env.SDSPA_METRICS_PREFIX || 'rawnode_sdspa',
    historyLimit: int('SDSPA_METRICS_HISTORY', 256),
  },
  trace: {
    enabled: bool('SDSPA_TRACE', false),
    console: bool('SDSPA_TRACE_CONSOLE', false),
    historyLimit: int('SDSPA_TRACE_HISTORY', 100),
    redact: true,
  },

  middlewareLayer: {
    enabled: true,
    global: bool('SDSPA_GLOBAL_MIDDLEWARE', true),
    allowedMethods: csv('SDSPA_ALLOWED_METHODS', ['GET', 'HEAD']),
    markAccepted: true,
  },
  manifest: {
    maxRoutes: int('SDSPA_MANIFEST_MAX_ROUTES', 10_000),
    maxAssets: int('SDSPA_MANIFEST_MAX_ASSETS', 10_000),
  },
  limits: {
    maxHtmlBytes: int('SDSPA_MAX_HTML_BYTES', 4 * 1024 * 1024),
    maxAssets: int('SDSPA_MAX_PAGE_ASSETS', 512),
    maxRegions: int('SDSPA_MAX_REGIONS', 128),
    maxStateBytes: int('SDSPA_MAX_STATE_BYTES', 512 * 1024),
    maxTitleBytes: int('SDSPA_MAX_TITLE_BYTES', 8 * 1024),
  },

  /*
   * Application-facing authoring layer.
   * Production uses the compiled manifest; development may discover definitions
   * once during boot. No request performs filesystem discovery.
   */
  authoring: {
    enabled: bool('SDSPA_AUTHORING', true),
    defaultApplication: process.env.SDSPA_DEFAULT_APPLICATION || 'default',
    defaultShell: process.env.SDSPA_DEFAULT_SHELL || 'default',
    defaultShellKey: process.env.SDSPA_DEFAULT_SHELL_KEY || null,
    viewRoot: process.env.SDSPA_VIEW_ROOT || 'sdspa.pages',
    exposeOrigins: bool('SDSPA_EXPOSE_ORIGINS', false),
    freezeOnBoot: bool('SDSPA_FREEZE_APPLICATIONS', process.env.NODE_ENV === 'production'),
    applications: [],
    shells: [],
    pages: [],
    discovery: {
      enabled: bool('SDSPA_DISCOVERY', process.env.NODE_ENV !== 'production'),
      maxFiles: int('SDSPA_DISCOVERY_MAX_FILES', 10_000),
      paths: {
        applications: process.env.SDSPA_APPLICATIONS_PATH || 'app/Sdspa/Applications',
        shells: process.env.SDSPA_SHELLS_PATH || process.env.SDSPA_LAYOUTS_PATH || 'app/Sdspa/Layouts',
        pages: process.env.SDSPA_PAGES_PATH || 'app/Sdspa/Pages',
      },
    },
    manifest: {
      enabled: bool('SDSPA_APPLICATION_MANIFEST', true),
      required: bool('SDSPA_APPLICATION_MANIFEST_REQUIRED', process.env.NODE_ENV === 'production'),
      path: process.env.SDSPA_APPLICATION_MANIFEST_PATH || 'storage/framework/sdspa/application-manifest.json',
    },
    limits: {
      maxApplications: int('SDSPA_MAX_APPLICATIONS', 256),
      maxShells: int('SDSPA_MAX_SHELLS', 1_024),
      maxPages: int('SDSPA_MAX_PAGES', 50_000),
    },
  },

  /* End-user navigation defaults; the browser runtime consumes this object. */
  experience: {
    feedback: {
      enabled: bool('SDSPA_FEEDBACK', true),
      delayMs: int('SDSPA_FEEDBACK_DELAY_MS', 120),
      minimumVisibleMs: int('SDSPA_FEEDBACK_MIN_VISIBLE_MS', 180),
      progressSelector: process.env.SDSPA_PROGRESS_SELECTOR || '#rn-sdspa-progress,[data-rn-sdspa-progress]',
      announce: bool('SDSPA_FEEDBACK_ANNOUNCE', true),
      errorUi: bool('SDSPA_ERROR_UI', true),
    },
    duplicateWindowMs: int('SDSPA_DUPLICATE_WINDOW_MS', 750),
    dirtyForms: {
      enabled: bool('SDSPA_DIRTY_FORM_GUARD', true),
      message: process.env.SDSPA_DIRTY_FORM_MESSAGE || 'You have unsaved changes. Leave this page?',
    },
  },

  compatibility: {
    profile: process.env.SDSPA_COMPATIBILITY || 'enterprise',
  },
};
