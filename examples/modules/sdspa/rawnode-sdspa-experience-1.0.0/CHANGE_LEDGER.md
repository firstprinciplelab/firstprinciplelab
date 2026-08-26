# Exact Anchor / Action / Payload Change Ledger

This ledger intentionally uses complete-file anchors for every authoritative update. That makes each anchor exact, source-version-specific, and independently reviewable without line numbers. The portable unified patches are also available under `patches/`.

## config/sdspa.js

**File**: `config/sdspa.js`

**Anchor**: Locate this exact line or block:

``````js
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
  compatibility: {
    profile: process.env.SDSPA_COMPATIBILITY || 'enterprise',
  },
};
``````

**Action**: Replace it with:

**Payload**:

``````js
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
``````

## resources/assets/js/sdspa/client/SdspaClient.js

**File**: `resources/assets/js/sdspa/client/SdspaClient.js`

**Anchor**: Locate this exact line or block:

``````js
import { AssetRuntime } from '../assets/AssetRuntime.js';
import { DomCommitter } from '../dom/DomCommitter.js';
import { FocusScrollManager } from '../dom/FocusScrollManager.js';
import { HeadManager } from '../dom/HeadManager.js';
import { IntegrationManager } from '../integrations/IntegrationManager.js';
import { ResponseParser } from '../protocol/ResponseParser.js';
import { EventBus } from '../support/EventBus.js';
import { SdspaNavigationCancelled, SdspaProtocolError } from '../support/errors.js';
import { shouldInterceptAnchor, shouldInterceptForm } from '../support/dom.js';
import { HistoryState } from './HistoryState.js';
import { NavigationStateMachine } from './NavigationStateMachine.js';
import { PageCache } from './PageCache.js';
import { PrefetchManager } from './PrefetchManager.js';

const VERSION = 3;
const SINGLETON_KEY = '__RAWNODE_SDSPA__';

export class SdspaClient {
  constructor(options = {}) {
    this.config = mergeConfig(defaultConfig(), globalThis.__RAWNODE_SDSPA_CONFIG__ || {}, options);
    this.document = options.document || document;
    this.window = options.window || window;
    this.fetch = options.fetch || globalThis.fetch.bind(globalThis);
    this.events = options.events || new EventBus({ namespace: 'sdspa', document: this.document });
    this.parser = options.parser || new ResponseParser(this.config.security);
    this.cache = options.cache || new PageCache(this.config.cache);
    this.history = options.historyManager || new HistoryState({ history: this.window.history });
    this.state = new NavigationStateMachine({ historyLimit: this.config.trace.historyLimit, onTransition: (phase, navigation, data) => this._onTransition(phase, navigation, data) });
    this.assetRuntime = options.assetRuntime || null;
    this.dom = options.dom || new DomCommitter({ document: this.document, target: this.config.target, layoutTarget: this.config.layoutTarget });
    this.head = options.head || new HeadManager({ document: this.document });
    this.focus = options.focus || new FocusScrollManager({ document: this.document, window: this.window });
    this.integrations = options.integrations || null;
    this.prefetchManager = null;
    this.currentPage = null;
    this.currentActivation = null;
    this.started = false;
    this.destroyed = false;
    this.listeners = [];
    this.activeNavigation = null;
    this.commitLock = Promise.resolve();
    this.traces = [];
    this.metrics = {
      initialActivations: 0, navigations: 0, ready: 0, cancelled: 0, failed: 0,
      networkRequests: 0, cacheHits: 0, prefetches: 0, hardFallbacks: 0,
    };
  }

  static async create(options = {}) {
    const client = new SdspaClient(options);
    client.assetRuntime = client.assetRuntime || await AssetRuntime.create({ document: client.document });
    client.integrations = client.integrations || new IntegrationManager({ assetRuntime: client.assetRuntime, document: client.document });
    client.prefetchManager = new PrefetchManager({ ...client.config.prefetch, prefetch: (url, prefetchOptions) => client.prefetchUrl(url, prefetchOptions) });
    return client;
  }

  static instance() { return globalThis[SINGLETON_KEY]?.client || globalThis[SINGLETON_KEY] || null; }

  async start() {
    if (this.started) return this;
    if (this.destroyed) throw new Error('Destroyed SDSPA client cannot be restarted.');
    this._claimAuthority();
    this._installListeners();
    try {
      await this._activateInitialPage();
      this.started = true;
      return this;
    } catch (error) {
      for (const remove of this.listeners.splice(0)) {
        try { remove(); } catch {}
      }
      if (globalThis.__RAWNODE_NAVIGATION_OWNER__ === 'sdspa') delete globalThis.__RAWNODE_NAVIGATION_OWNER__;
      globalThis.__RAWNODE_SDSPA_ACTIVE__ = false;
      try { delete this.document.documentElement.dataset.rnNavigationOwner; } catch {}
      throw error;
    }
  }

  async destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.activeNavigation?.controller?.abort?.('destroyed');
    this.prefetchManager?.clear?.();
    for (const remove of this.listeners.splice(0)) remove();
    try { await this.integrations?.deactivate?.(this.currentActivation, { reason: 'destroyed', client: this }); } catch {}
    this.currentActivation = null;
    if (globalThis.__RAWNODE_NAVIGATION_OWNER__ === 'sdspa') delete globalThis.__RAWNODE_NAVIGATION_OWNER__;
    globalThis.__RAWNODE_SDSPA_ACTIVE__ = false;
    try { delete this.document.documentElement.dataset.rnNavigationOwner; } catch {}
    this.events.emit('sdspa:stopped', { client: this });
  }

  async navigate(url, options = {}) {
    if (!this.started) await this.start();
    const target = new URL(String(url), this.window.location.href);
    if (target.origin !== this.window.location.origin) {
      this._hardNavigate(target.href);
      return null;
    }
    if (target.href === this.window.location.href && !options.force && !options.form) return this.currentPage;
    this.activeNavigation?.controller?.abort?.(new SdspaNavigationCancelled('Superseded by a newer navigation.'));
    const controller = new AbortController();
    const navigation = this.state.begin({
      id: options.navigationId,
      url: target.href,
      method: String(options.method || 'GET').toUpperCase(),
      popstate: options.popstate === true,
      prefetch: false,
    });
    const operation = this._performNavigation(target, { ...options, controller, navigation, signal: controller.signal });
    this.activeNavigation = { controller, navigation, promise: operation };
    try { return await operation; }
    finally { if (this.activeNavigation?.navigation.id === navigation.id) this.activeNavigation = null; }
  }

  async prefetch(url, options = {}) { return await this.prefetchUrl(url, options); }

  async prefetchUrl(url, options = {}) {
    const target = new URL(String(url), this.window.location.href);
    if (target.origin !== this.window.location.origin) return null;
    const cached = this.cache.get(target.href);
    if (cached) return cached;
    const controller = new AbortController();
    try {
      const page = await this._fetchPage(target, {
        method: 'GET', signal: controller.signal, navigationId: `prefetch-${Date.now()}-${Math.random().toString(36).slice(2)}`, prefetch: true,
      });
      if (page.cache?.enabled !== false) this.cache.set(target.href, page, { ttlMs: page.cache.ttlMs });
      this.metrics.prefetches++;
      this.events.emit('sdspa:navigation:prefetched', { page, url: target.href, client: this });
      return page;
    } catch { return null; }
  }

  async prefetchPage(url, options = {}) { return await this.prefetchUrl(url, options); }
  async prefetchResource(url, options = {}) { return await this.prefetchUrl(url, options); }
  async reload(options = {}) { return await this.navigate(this.window.location.href, { ...options, force: true, replace: true }); }
  back() { this.window.history.back(); return this; }
  forward() { this.window.history.forward(); return this; }
  async stop() { return await this.destroy(); }
  clearCache() { return this.cache.clear(); }
  on(name, listener, options) { return this.events.on(name, listener, options); }
  snapshot() { return this.status(); }
  trace() { return this.traces.slice(-this.config.trace.historyLimit).map((entry) => ({ ...entry, timeline: [...(entry.timeline || [])] })); }
  get currentNavigation() { return this.activeNavigation?.navigation || null; }
  get currentLayout() { return this.currentPage?.layout || null; }
  get currentAssets() { return this.currentPage?.assets || []; }

  status() {
    return {
      version: VERSION,
      started: this.started,
      destroyed: this.destroyed,
      authority: globalThis.__RAWNODE_NAVIGATION_OWNER__,
      currentPage: this.currentPage ? summaryPage(this.currentPage) : null,
      state: this.state.snapshot(),
      cache: this.cache.snapshot(),
      assets: this.assetRuntime?.snapshot?.() || null,
      integrations: this.integrations?.snapshot?.() || null,
      metrics: { ...this.metrics },
      listeners: this.listeners.length,
      traces: this.traces.slice(-this.config.trace.historyLimit),
    };
  }

  async _activateInitialPage() {
    const page = this.parser.initial(this.document);
    this.currentPage = page;
    const transaction = this.assetRuntime.begin(page);
    await this.assetRuntime.prepare(transaction);
    const prepared = await this.integrations.prepare(page);
    this.assetRuntime.commit(transaction);
    try {
      this.currentActivation = await this.integrations.activate(page, prepared, { client: this, initial: true, navigationId: page.navigationId, events: this.events });
      await this.assetRuntime.prepareDeferred(transaction);
      this.assetRuntime.finalize(transaction);
    } catch (error) {
      this.assetRuntime.rollback(transaction);
      throw error;
    }
    const ui = this.focus.capture(page);
    this.history.replace(page, ui, { initial: true });
    this.metrics.initialActivations++;
    this._emitReady(page, { initial: true, navigation: null });
  }

  async _performNavigation(target, options) {
    const { navigation, signal } = options;
    const trace = this._trace(navigation);
    const previousPage = this.currentPage;
    const previousActivation = this.currentActivation;
    const previousUi = previousPage ? this.focus.capture(previousPage) : null;
    let page = null;
    let assetTransaction = null;
    let preparedModules = null;
    let domTransaction = null;
    let headSnapshot = null;
    let deactivated = false;
    let activated = false;

    try {
      const allowed = await this.events.emitAsync('sdspa:navigation:before', { url: target.href, options, navigation, currentPage: previousPage, client: this }, { cancelable: true });
      if (!allowed) throw new SdspaNavigationCancelled('SDSPA navigation was cancelled by a before hook.', { navigationId: navigation.id });
      this.state.assert(navigation);
      this.state.transition('fetching');
      this.history.saveCurrent(previousUi || {});

      const method = String(options.method || 'GET').toUpperCase();
      const cached = method === 'GET' && !options.force ? this.cache.get(target.href) : null;
      if (cached) { page = cached; this.metrics.cacheHits++; }
      else {
        page = await this._fetchPage(target, { ...options, method, signal, navigationId: navigation.id });
        if (method === 'GET' && page.cache?.enabled !== false) this.cache.set(target.href, page, { ttlMs: page.cache.ttlMs, tags: page.cache.tags });
      }
      this.state.assert(navigation);
      this.state.transition('validated', { pageId: page.id, componentOnly: page.componentOnly });
      this.events.emit('sdspa:navigation:validated', { page, navigation, client: this });

      this.state.transition('preparing');
      assetTransaction = this.assetRuntime.begin(page);
      [preparedModules] = await Promise.all([
        this.integrations.prepare(page, { signal, client: this, navigationId: navigation.id }),
        this.assetRuntime.prepare(assetTransaction, { signal }),
      ]);
      this.state.assert(navigation);
      this.events.emit('sdspa:assets:prepared', { page, navigation, transaction: assetTransaction, client: this });

      await this._serializeCommit(async () => {
        this.state.assert(navigation);
        this.state.transition('leaving');
        await this.events.emitAsync('sdspa:page:leaving', { page: previousPage, nextPage: page, navigation, client: this });
        if (previousActivation) {
          await this.integrations.deactivate(previousActivation, { client: this, nextPage: page, navigationId: navigation.id, reason: 'navigation' });
          deactivated = true;
        }
        this.currentActivation = null;

        this.state.assert(navigation);
        this.state.transition('committing');
        headSnapshot = this.head.commit(page);
        domTransaction = this.dom.commit(previousPage, page);
        this.assetRuntime.commit(assetTransaction);
        this.events.emit('sdspa:dom:committed', { page, previousPage, navigation, transaction: domTransaction, client: this });

        this.state.transition('activating');
        this.events.emit('sdspa:page:activating', { page, previousPage, navigation, client: this });
        this.currentActivation = await this.integrations.activate(page, preparedModules, { client: this, previousPage, navigationId: navigation.id, events: this.events });
        activated = true;
        this.currentPage = page;
        this._writeHistory(page, previousUi, options);
        await this.focus.afterCommit(page, {
          popstate: options.popstate === true,
          saved: options.historyState?.ui || null,
          preserve: page.scroll?.preserve !== false ? previousUi : null,
        });
        await this.assetRuntime.prepareDeferred(assetTransaction, { signal });
        this.assetRuntime.finalize(assetTransaction);
      });

      this.state.ready({ pageId: page.id });
      this.metrics.navigations++;
      this.metrics.ready++;
      this._emitReady(page, { initial: false, navigation, previousPage });
      trace.status = 'ready';
      return page;
    } catch (error) {
      const aborted = signal.aborted || error?.name === 'AbortError' || error instanceof SdspaNavigationCancelled;
      if (activated && this.currentActivation) {
        try { await this.integrations.deactivate(this.currentActivation, { client: this, reason: 'rollback', navigationId: navigation.id }); } catch {}
      }
      if (domTransaction) try { domTransaction.rollback(); } catch {}
      if (headSnapshot) try { this.head.rollback(headSnapshot); } catch {}
      if (assetTransaction) try { this.assetRuntime.rollback(assetTransaction); } catch {}
      this.currentPage = previousPage;
      this.currentActivation = null;
      if (deactivated && previousPage) {
        try { this.currentActivation = await this.integrations.restore(previousPage, { client: this, reason: 'rollback', navigationId: navigation.id, events: this.events }); }
        catch (restoreError) {
          this._reportError(restoreError, navigation, previousPage);
          if (this.config.fallback.hardReload) this._hardNavigate(target.href);
        }
      } else this.currentActivation = previousActivation;

      if (aborted) {
        try { this.state.cancel(error?.message || 'aborted'); } catch {}
        this.metrics.cancelled++;
        this.events.emit('sdspa:navigation:cancelled', { error, navigation, page, currentPage: previousPage, client: this });
        trace.status = 'cancelled';
        return null;
      }
      try { this.state.fail(error); } catch {}
      this.metrics.failed++;
      this._reportError(error, navigation, page);
      trace.status = 'failed';
      if (this.config.fallback.hardReload && error?.recoverable !== false && !options.popstate) this._hardNavigate(target.href);
      throw error;
    } finally {
      trace.finishedAt = performance.now();
      trace.durationMs = trace.finishedAt - trace.startedAt;
      while (this.traces.length > this.config.trace.historyLimit) this.traces.shift();
    }
  }

  async _fetchPage(target, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/vnd.rawnode.sdspa+json, text/vnd.rawnode.sdspa+html;q=0.9, text/html;q=0.5');
    headers.set('X-RawNode-SDSPA', '1');
    headers.set('X-RawNode-SDSPA-Version', String(VERSION));
    headers.set('X-RawNode-SDSPA-Navigation', String(options.navigationId || `navigation-${Date.now()}`));
    headers.set('X-Requested-With', 'RawNodeSDSPA');
    if (options.prefetch) headers.set('X-RawNode-SDSPA-Prefetch', '1');
    if (this.currentPage) {
      headers.set('X-RawNode-SDSPA-Layout', this.currentPage.layout.key === false ? 'false' : String(this.currentPage.layout.key));
      if (this.currentPage.layout.build) headers.set('X-RawNode-SDSPA-Layout-Build', String(this.currentPage.layout.build));
      if (this.currentPage.importMap) headers.set('X-RawNode-SDSPA-Import-Map', String(this.currentPage.importMap));
      if (this.currentPage.build) headers.set('X-RawNode-SDSPA-Build', String(this.currentPage.build));
    }
    const csrf = this.document.querySelector('meta[name="csrf-token"]')?.content;
    if (csrf && method !== 'GET' && method !== 'HEAD') headers.set('X-CSRF-TOKEN', csrf);
    this.metrics.networkRequests++;
    const response = await this.fetch(target.href, {
      method,
      headers,
      body: ['GET', 'HEAD'].includes(method) ? undefined : options.body,
      credentials: this.config.client.fetchCredentials,
      redirect: 'follow',
      signal: options.signal,
    });
    if (!response.ok) {
      const error = new SdspaProtocolError(`SDSPA navigation failed with HTTP ${response.status}.`, {
        code: 'SDSPA_HTTP_ERROR',
        navigationId: options.navigationId,
        details: { status: response.status, url: response.url },
      });
      error.status = response.status;
      throw error;
    }
    const accepted = response.headers.get('x-rawnode-sdspa-accepted');
    const contentType = String(response.headers.get('content-type') || '');
    if (accepted === '0' || (!contentType.includes('rawnode.sdspa') && !contentType.includes('json') && !contentType.includes('html'))) {
      throw new SdspaProtocolError('Server response did not satisfy the SDSPA protocol contract.', { code: 'SDSPA_RESPONSE_NOT_ACCEPTED', navigationId: options.navigationId });
    }
    return await this.parser.response(response, { navigationId: options.navigationId, responseUrl: response.url, status: response.status });
  }

  _writeHistory(page, previousUi, options) {
    if (options.popstate) {
      this.history.replace(page, options.historyState?.ui || {}, { popstate: true });
      return;
    }
    const state = {};
    if (options.replace) this.history.replace(page, state);
    else this.history.push(page, state);
  }

  _installListeners() {
    const listen = (target, name, listener, options) => {
      target.addEventListener(name, listener, options);
      this.listeners.push(() => target.removeEventListener(name, listener, options));
    };
    listen(this.document, 'click', (event) => {
      const anchor = event.target?.closest?.('a');
      if (!shouldInterceptAnchor(anchor, event)) return;
      event.preventDefault();
      this.navigate(anchor.href, { source: 'click' }).catch(() => {});
    }, true);
    listen(this.document, 'submit', (event) => {
      const form = event.target;
      if (!shouldInterceptForm(form)) return;
      event.preventDefault();
      const submitter = event.submitter;
      const method = String(submitter?.formMethod || form.method || 'GET').toUpperCase();
      const action = new URL(submitter?.formAction || form.action || this.window.location.href, this.window.location.href);
      const data = new FormData(form, submitter || undefined);
      if (method === 'GET') {
        action.search = new URLSearchParams([...data].map(([key, value]) => [key, String(value)])).toString();
        this.navigate(action.href, { method, form, source: 'form' }).catch(() => {});
      } else this.navigate(action.href, { method, body: data, form, source: 'form' }).catch(() => {});
    }, true);
    listen(this.window, 'popstate', (event) => {
      const state = this.history.read(event.state);
      this.navigate(this.window.location.href, { popstate: true, replace: true, force: true, historyState: state, source: 'popstate' }).catch(() => {});
    });
    listen(this.document, 'pointerover', (event) => {
      const anchor = event.target?.closest?.('a');
      if (shouldInterceptAnchor(anchor)) this.prefetchManager?.schedule?.(anchor.href, { source: 'pointerover' });
    }, { passive: true, capture: true });
    listen(this.document, 'focusin', (event) => {
      const anchor = event.target?.closest?.('a');
      if (shouldInterceptAnchor(anchor)) this.prefetchManager?.schedule?.(anchor.href, { source: 'focusin', delayMs: 0 });
    }, true);
    listen(this.window, 'beforeunload', () => {
      if (this.currentPage) this.history.saveCurrent(this.focus.capture(this.currentPage));
    });
  }

  _claimAuthority() {
    globalThis.__RAWNODE_NAVIGATION_OWNER__ = 'sdspa';
    globalThis.__RAWNODE_SDSPA_ACTIVE__ = true;
    globalThis.__RAWNODE_LIVE_SPA_OWNER__ = 'sdspa';
    globalThis.__RAWNODE_REACTIVE_SPA_OWNER__ = 'sdspa';
    const live = globalThis.RawNodeLive || globalThis.rawnodeLive;
    try { live?.disableSpaNavigation?.('sdspa'); live?.setNavigationOwner?.('sdspa'); } catch {}
    this.document.documentElement.dataset.rnNavigationOwner = 'sdspa';
  }

  _emitReady(page, context) {
    const detail = { page, ...context, client: this, url: page.url, title: page.title, navigationId: context.navigation?.id || page.navigationId || null };
    this.events.emit('sdspa:navigation:ready', detail);
    for (const name of ['rawnode:spa:navigated', 'rawpress:spa:navigated', 'rawnode:sdspa:navigated', 'live:navigated']) {
      this.document.dispatchEvent(new CustomEvent(name, { detail }));
    }
  }

  _reportError(error, navigation, page) {
    const detail = { error, navigation, page, currentPage: this.currentPage, client: this };
    this.events.emit('sdspa:navigation:error', detail);
    if (this.config.client.debug) console.error('[RawNode SDSPA]', error);
  }

  _hardNavigate(url) {
    this.metrics.hardFallbacks++;
    this.window.location.assign(String(url));
  }

  _serializeCommit(operation) {
    const next = this.commitLock.catch(() => {}).then(operation);
    this.commitLock = next.catch(() => {});
    return next;
  }

  _trace(navigation) {
    const record = { id: navigation.id, url: navigation.metadata.url, method: navigation.metadata.method, startedAt: performance.now(), finishedAt: null, durationMs: null, status: 'running', timeline: navigation.timeline };
    this.traces.push(record);
    return record;
  }

  _onTransition(phase, navigation, data) {
    if (this.config.client.debug) console.debug('[RawNode SDSPA]', navigation.id, phase, data);
    this.events.emit(`sdspa:navigation:${phase}`, { navigation, phase, data, client: this }, { document: phase !== 'ready' });
  }
}

function defaultConfig() {
  return {
    target: '#app',
    layoutTarget: '#rn-layout',
    client: { debug: false, navigationTimeoutMs: 20_000, fetchCredentials: 'same-origin' },
    cache: { enabled: true, ttlMs: 30_000, maxEntries: 32, maxBytes: 8 * 1024 * 1024 },
    prefetch: { enabled: true, intentDelayMs: 65, maxConcurrent: 2, dataSaver: true },
    security: { sameOrigin: true, allowedModulePrefixes: ['#', '/', './', '../'] },
    trace: { enabled: false, historyLimit: 100 },
    fallback: { hardReload: true },
  };
}
function mergeConfig(...values) {
  const merge = (left, right) => {
    const output = { ...(left || {}) };
    for (const [key, value] of Object.entries(right || {})) {
      if (value && typeof value === 'object' && !Array.isArray(value) && left?.[key] && typeof left[key] === 'object' && !Array.isArray(left[key])) output[key] = merge(left[key], value);
      else output[key] = value;
    }
    return output;
  };
  return values.reduce(merge, {});
}
function summaryPage(page) { return { id: page.id, url: page.url, title: page.title, layout: page.layout, componentOnly: page.componentOnly, assets: page.assets.length, modules: page.modules.length }; }

export default SdspaClient;
``````

**Action**: Replace it with:

**Payload**:

``````js
import { AssetRuntime } from '../assets/AssetRuntime.js';
import { DomCommitter } from '../dom/DomCommitter.js';
import { FocusScrollManager } from '../dom/FocusScrollManager.js';
import { HeadManager } from '../dom/HeadManager.js';
import { IntegrationManager } from '../integrations/IntegrationManager.js';
import { NavigationExperience } from '../experience/NavigationExperience.js';
import { ResponseParser } from '../protocol/ResponseParser.js';
import { EventBus } from '../support/EventBus.js';
import { SdspaNavigationCancelled, SdspaProtocolError } from '../support/errors.js';
import { shouldInterceptAnchor, shouldInterceptForm } from '../support/dom.js';
import { HistoryState } from './HistoryState.js';
import { NavigationStateMachine } from './NavigationStateMachine.js';
import { PageCache } from './PageCache.js';
import { PrefetchManager } from './PrefetchManager.js';

const VERSION = 3;
const SINGLETON_KEY = '__RAWNODE_SDSPA__';

export class SdspaClient {
  constructor(options = {}) {
    this.config = mergeConfig(defaultConfig(), globalThis.__RAWNODE_SDSPA_CONFIG__ || {}, options);
    this.document = options.document || document;
    this.window = options.window || window;
    this.fetch = options.fetch || globalThis.fetch.bind(globalThis);
    this.events = options.events || new EventBus({ namespace: 'sdspa', document: this.document });
    this.parser = options.parser || new ResponseParser(this.config.security);
    this.cache = options.cache || new PageCache(this.config.cache);
    this.history = options.historyManager || new HistoryState({ history: this.window.history });
    this.state = new NavigationStateMachine({ historyLimit: this.config.trace.historyLimit, onTransition: (phase, navigation, data) => this._onTransition(phase, navigation, data) });
    this.assetRuntime = options.assetRuntime || null;
    this.dom = options.dom || new DomCommitter({ document: this.document, target: this.config.target, layoutTarget: this.config.layoutTarget });
    this.head = options.head || new HeadManager({ document: this.document });
    this.focus = options.focus || new FocusScrollManager({ document: this.document, window: this.window });
    this.integrations = options.integrations || null;
    this.experience = options.experience || null;
    this.prefetchManager = null;
    this.currentPage = null;
    this.currentActivation = null;
    this.started = false;
    this.destroyed = false;
    this.listeners = [];
    this.activeNavigation = null;
    this.commitLock = Promise.resolve();
    this.traces = [];
    this.metrics = {
      initialActivations: 0, navigations: 0, ready: 0, cancelled: 0, failed: 0,
      networkRequests: 0, cacheHits: 0, prefetches: 0, hardFallbacks: 0,
    };
  }

  static async create(options = {}) {
    const client = new SdspaClient(options);
    client.assetRuntime = client.assetRuntime || await AssetRuntime.create({ document: client.document });
    client.integrations = client.integrations || new IntegrationManager({ assetRuntime: client.assetRuntime, document: client.document });
    client.experience = client.experience || new NavigationExperience({
      client,
      events: client.events,
      document: client.document,
      window: client.window,
      config: client.config.experience,
    });
    client.prefetchManager = new PrefetchManager({ ...client.config.prefetch, prefetch: (url, prefetchOptions) => client.prefetchUrl(url, prefetchOptions) });
    return client;
  }

  static instance() { return globalThis[SINGLETON_KEY]?.client || globalThis[SINGLETON_KEY] || null; }

  async start() {
    if (this.started) return this;
    if (this.destroyed) throw new Error('Destroyed SDSPA client cannot be restarted.');
    this._claimAuthority();
    this._installListeners();
    this.experience?.start?.();
    try {
      await this._activateInitialPage();
      this.started = true;
      return this;
    } catch (error) {
      this.experience?.destroy?.();
      for (const remove of this.listeners.splice(0)) {
        try { remove(); } catch {}
      }
      if (globalThis.__RAWNODE_NAVIGATION_OWNER__ === 'sdspa') delete globalThis.__RAWNODE_NAVIGATION_OWNER__;
      globalThis.__RAWNODE_SDSPA_ACTIVE__ = false;
      try { delete this.document.documentElement.dataset.rnNavigationOwner; } catch {}
      throw error;
    }
  }

  async destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.activeNavigation?.controller?.abort?.('destroyed');
    this.prefetchManager?.clear?.();
    this.experience?.destroy?.();
    for (const remove of this.listeners.splice(0)) remove();
    try { await this.integrations?.deactivate?.(this.currentActivation, { reason: 'destroyed', client: this }); } catch {}
    this.currentActivation = null;
    if (globalThis.__RAWNODE_NAVIGATION_OWNER__ === 'sdspa') delete globalThis.__RAWNODE_NAVIGATION_OWNER__;
    globalThis.__RAWNODE_SDSPA_ACTIVE__ = false;
    try { delete this.document.documentElement.dataset.rnNavigationOwner; } catch {}
    this.events.emit('sdspa:stopped', { client: this });
  }

  async navigate(url, options = {}) {
    if (!this.started) await this.start();
    const target = new URL(String(url), this.window.location.href);
    if (target.origin !== this.window.location.origin) {
      this._hardNavigate(target.href);
      return null;
    }
    const method = String(options.method || 'GET').toUpperCase();
    if (target.href === this.window.location.href && !options.force && !options.form) return this.currentPage;
    if (
      !options.force &&
      this.activeNavigation?.navigation?.metadata?.url === target.href &&
      this.activeNavigation?.navigation?.metadata?.method === method
    ) {
      return await this.activeNavigation.promise;
    }
    this.activeNavigation?.controller?.abort?.(new SdspaNavigationCancelled('Superseded by a newer navigation.'));
    const controller = new AbortController();
    const navigation = this.state.begin({
      id: options.navigationId,
      url: target.href,
      method,
      popstate: options.popstate === true,
      prefetch: false,
      source: options.source || null,
      sourceElement: options.sourceElement || null,
    });
    const operation = this._performNavigation(target, { ...options, controller, navigation, signal: controller.signal });
    this.activeNavigation = { controller, navigation, promise: operation };
    try { return await operation; }
    finally { if (this.activeNavigation?.navigation.id === navigation.id) this.activeNavigation = null; }
  }

  async prefetch(url, options = {}) { return await this.prefetchUrl(url, options); }

  async prefetchUrl(url, options = {}) {
    const target = new URL(String(url), this.window.location.href);
    if (target.origin !== this.window.location.origin) return null;
    const cached = this.cache.get(target.href);
    if (cached) return cached;
    const controller = new AbortController();
    try {
      const page = await this._fetchPage(target, {
        method: 'GET', signal: controller.signal, navigationId: `prefetch-${Date.now()}-${Math.random().toString(36).slice(2)}`, prefetch: true,
      });
      if (page.cache?.enabled !== false) this.cache.set(target.href, page, { ttlMs: page.cache.ttlMs });
      this.metrics.prefetches++;
      this.events.emit('sdspa:navigation:prefetched', { page, url: target.href, client: this });
      return page;
    } catch { return null; }
  }

  async prefetchPage(url, options = {}) { return await this.prefetchUrl(url, options); }
  async prefetchResource(url, options = {}) { return await this.prefetchUrl(url, options); }
  async reload(options = {}) { return await this.navigate(this.window.location.href, { ...options, force: true, replace: true }); }
  back() { this.window.history.back(); return this; }
  forward() { this.window.history.forward(); return this; }
  async stop() { return await this.destroy(); }
  clearCache() { return this.cache.clear(); }
  on(name, listener, options) { return this.events.on(name, listener, options); }
  snapshot() { return this.status(); }
  trace() { return this.traces.slice(-this.config.trace.historyLimit).map((entry) => ({ ...entry, timeline: [...(entry.timeline || [])] })); }
  get currentNavigation() { return this.activeNavigation?.navigation || null; }
  get currentLayout() { return this.currentPage?.layout || null; }
  get currentAssets() { return this.currentPage?.assets || []; }

  status() {
    return {
      version: VERSION,
      started: this.started,
      destroyed: this.destroyed,
      authority: globalThis.__RAWNODE_NAVIGATION_OWNER__,
      currentPage: this.currentPage ? summaryPage(this.currentPage) : null,
      state: this.state.snapshot(),
      cache: this.cache.snapshot(),
      assets: this.assetRuntime?.snapshot?.() || null,
      integrations: this.integrations?.snapshot?.() || null,
      experience: this.experience?.snapshot?.() || null,
      metrics: { ...this.metrics },
      listeners: this.listeners.length,
      traces: this.traces.slice(-this.config.trace.historyLimit),
    };
  }

  async _activateInitialPage() {
    const page = this.parser.initial(this.document);
    this.currentPage = page;
    const transaction = this.assetRuntime.begin(page);
    await this.assetRuntime.prepare(transaction);
    const prepared = await this.integrations.prepare(page);
    this.assetRuntime.commit(transaction);
    try {
      this.currentActivation = await this.integrations.activate(page, prepared, { client: this, initial: true, navigationId: page.navigationId, events: this.events });
      await this.assetRuntime.prepareDeferred(transaction);
      this.assetRuntime.finalize(transaction);
    } catch (error) {
      this.assetRuntime.rollback(transaction);
      throw error;
    }
    const ui = this.focus.capture(page);
    this.history.replace(page, ui, { initial: true });
    this.metrics.initialActivations++;
    this._emitReady(page, { initial: true, navigation: null });
  }

  async _performNavigation(target, options) {
    const { navigation, signal } = options;
    const trace = this._trace(navigation);
    const previousPage = this.currentPage;
    const previousActivation = this.currentActivation;
    const previousUi = previousPage ? this.focus.capture(previousPage) : null;
    let page = null;
    let assetTransaction = null;
    let preparedModules = null;
    let domTransaction = null;
    let headSnapshot = null;
    let deactivated = false;
    let activated = false;

    try {
      const allowed = await this.events.emitAsync('sdspa:navigation:before', { url: target.href, options, navigation, currentPage: previousPage, client: this }, { cancelable: true });
      if (!allowed) throw new SdspaNavigationCancelled('SDSPA navigation was cancelled by a before hook.', { navigationId: navigation.id });
      this.state.assert(navigation);
      this.state.transition('fetching');
      this.history.saveCurrent(previousUi || {});

      const method = String(options.method || 'GET').toUpperCase();
      const cached = method === 'GET' && !options.force ? this.cache.get(target.href) : null;
      if (cached) { page = cached; this.metrics.cacheHits++; }
      else {
        page = await this._fetchPage(target, { ...options, method, signal, navigationId: navigation.id });
        if (method === 'GET' && page.cache?.enabled !== false) this.cache.set(target.href, page, { ttlMs: page.cache.ttlMs, tags: page.cache.tags });
      }
      this.state.assert(navigation);
      this.state.transition('validated', { pageId: page.id, componentOnly: page.componentOnly });
      this.events.emit('sdspa:navigation:validated', { page, navigation, client: this });

      this.state.transition('preparing');
      assetTransaction = this.assetRuntime.begin(page);
      [preparedModules] = await Promise.all([
        this.integrations.prepare(page, { signal, client: this, navigationId: navigation.id }),
        this.assetRuntime.prepare(assetTransaction, { signal }),
      ]);
      this.state.assert(navigation);
      this.events.emit('sdspa:assets:prepared', { page, navigation, transaction: assetTransaction, client: this });

      await this._serializeCommit(async () => {
        this.state.assert(navigation);
        this.state.transition('leaving');
        await this.events.emitAsync('sdspa:page:leaving', { page: previousPage, nextPage: page, navigation, client: this });
        if (previousActivation) {
          await this.integrations.deactivate(previousActivation, { client: this, nextPage: page, navigationId: navigation.id, reason: 'navigation' });
          deactivated = true;
        }
        this.currentActivation = null;

        this.state.assert(navigation);
        this.state.transition('committing');
        headSnapshot = this.head.commit(page);
        domTransaction = this.dom.commit(previousPage, page);
        this.assetRuntime.commit(assetTransaction);
        this.events.emit('sdspa:dom:committed', { page, previousPage, navigation, transaction: domTransaction, client: this });

        this.state.transition('activating');
        this.events.emit('sdspa:page:activating', { page, previousPage, navigation, client: this });
        this.currentActivation = await this.integrations.activate(page, preparedModules, { client: this, previousPage, navigationId: navigation.id, events: this.events });
        activated = true;
        this.currentPage = page;
        this._writeHistory(page, previousUi, options);
        await this.focus.afterCommit(page, {
          popstate: options.popstate === true,
          saved: options.historyState?.ui || null,
          preserve: page.scroll?.preserve !== false ? previousUi : null,
        });
        await this.assetRuntime.prepareDeferred(assetTransaction, { signal });
        this.assetRuntime.finalize(assetTransaction);
      });

      this.state.ready({ pageId: page.id });
      this.metrics.navigations++;
      this.metrics.ready++;
      this._emitReady(page, { initial: false, navigation, previousPage });
      trace.status = 'ready';
      return page;
    } catch (error) {
      const aborted = signal.aborted || error?.name === 'AbortError' || error instanceof SdspaNavigationCancelled;
      if (activated && this.currentActivation) {
        try { await this.integrations.deactivate(this.currentActivation, { client: this, reason: 'rollback', navigationId: navigation.id }); } catch {}
      }
      if (domTransaction) try { domTransaction.rollback(); } catch {}
      if (headSnapshot) try { this.head.rollback(headSnapshot); } catch {}
      if (assetTransaction) try { this.assetRuntime.rollback(assetTransaction); } catch {}
      this.currentPage = previousPage;
      this.currentActivation = null;
      if (deactivated && previousPage) {
        try { this.currentActivation = await this.integrations.restore(previousPage, { client: this, reason: 'rollback', navigationId: navigation.id, events: this.events }); }
        catch (restoreError) {
          this._reportError(restoreError, navigation, previousPage);
          if (this.config.fallback.hardReload) this._hardNavigate(target.href);
        }
      } else this.currentActivation = previousActivation;

      if (aborted) {
        try { this.state.cancel(error?.message || 'aborted'); } catch {}
        this.metrics.cancelled++;
        this.events.emit('sdspa:navigation:cancelled', { error, navigation, page, currentPage: previousPage, client: this });
        trace.status = 'cancelled';
        return null;
      }
      try { this.state.fail(error); } catch {}
      this.metrics.failed++;
      this._reportError(error, navigation, page);
      trace.status = 'failed';
      if (this.config.fallback.hardReload && error?.recoverable !== false && !options.popstate) this._hardNavigate(target.href);
      throw error;
    } finally {
      trace.finishedAt = performance.now();
      trace.durationMs = trace.finishedAt - trace.startedAt;
      while (this.traces.length > this.config.trace.historyLimit) this.traces.shift();
    }
  }

  async _fetchPage(target, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/vnd.rawnode.sdspa+json, text/vnd.rawnode.sdspa+html;q=0.9, text/html;q=0.5');
    headers.set('X-RawNode-SDSPA', '1');
    headers.set('X-RawNode-SDSPA-Version', String(VERSION));
    headers.set('X-RawNode-SDSPA-Navigation', String(options.navigationId || `navigation-${Date.now()}`));
    headers.set('X-Requested-With', 'RawNodeSDSPA');
    if (options.prefetch) headers.set('X-RawNode-SDSPA-Prefetch', '1');
    if (this.currentPage) {
      headers.set('X-RawNode-SDSPA-Layout', this.currentPage.layout.key === false ? 'false' : String(this.currentPage.layout.key));
      if (this.currentPage.layout.build) headers.set('X-RawNode-SDSPA-Layout-Build', String(this.currentPage.layout.build));
      if (this.currentPage.importMap) headers.set('X-RawNode-SDSPA-Import-Map', String(this.currentPage.importMap));
      if (this.currentPage.build) headers.set('X-RawNode-SDSPA-Build', String(this.currentPage.build));
    }
    const csrf = this.document.querySelector('meta[name="csrf-token"]')?.content;
    if (csrf && method !== 'GET' && method !== 'HEAD') headers.set('X-CSRF-TOKEN', csrf);
    this.metrics.networkRequests++;
    const response = await this.fetch(target.href, {
      method,
      headers,
      body: ['GET', 'HEAD'].includes(method) ? undefined : options.body,
      credentials: this.config.client.fetchCredentials,
      redirect: 'follow',
      signal: options.signal,
    });
    if (!response.ok) {
      const error = new SdspaProtocolError(`SDSPA navigation failed with HTTP ${response.status}.`, {
        code: 'SDSPA_HTTP_ERROR',
        navigationId: options.navigationId,
        details: { status: response.status, url: response.url },
      });
      error.status = response.status;
      throw error;
    }
    const accepted = response.headers.get('x-rawnode-sdspa-accepted');
    const contentType = String(response.headers.get('content-type') || '');
    if (accepted === '0' || (!contentType.includes('rawnode.sdspa') && !contentType.includes('json') && !contentType.includes('html'))) {
      throw new SdspaProtocolError('Server response did not satisfy the SDSPA protocol contract.', { code: 'SDSPA_RESPONSE_NOT_ACCEPTED', navigationId: options.navigationId });
    }
    return await this.parser.response(response, { navigationId: options.navigationId, responseUrl: response.url, status: response.status });
  }

  _writeHistory(page, previousUi, options) {
    if (options.popstate) {
      this.history.replace(page, options.historyState?.ui || {}, { popstate: true });
      return;
    }
    const state = {};
    if (options.replace) this.history.replace(page, state);
    else this.history.push(page, state);
  }

  _installListeners() {
    const listen = (target, name, listener, options) => {
      target.addEventListener(name, listener, options);
      this.listeners.push(() => target.removeEventListener(name, listener, options));
    };
    listen(this.document, 'click', (event) => {
      const anchor = event.target?.closest?.('a');
      if (!shouldInterceptAnchor(anchor, event)) return;
      event.preventDefault();
      this.navigate(anchor.href, { source: 'click', sourceElement: anchor }).catch(() => {});
    }, true);
    listen(this.document, 'submit', (event) => {
      const form = event.target;
      if (!shouldInterceptForm(form)) return;
      event.preventDefault();
      const submitter = event.submitter;
      const method = String(submitter?.formMethod || form.method || 'GET').toUpperCase();
      const action = new URL(submitter?.formAction || form.action || this.window.location.href, this.window.location.href);
      const data = new FormData(form, submitter || undefined);
      if (method === 'GET') {
        action.search = new URLSearchParams([...data].map(([key, value]) => [key, String(value)])).toString();
        this.navigate(action.href, { method, form, source: 'form', sourceElement: submitter || form }).catch(() => {});
      } else this.navigate(action.href, { method, body: data, form, source: 'form', sourceElement: submitter || form }).catch(() => {});
    }, true);
    listen(this.window, 'popstate', (event) => {
      const state = this.history.read(event.state);
      this.navigate(this.window.location.href, { popstate: true, replace: true, force: true, historyState: state, source: 'popstate' }).catch(() => {});
    });
    listen(this.document, 'pointerover', (event) => {
      const anchor = event.target?.closest?.('a');
      if (shouldInterceptAnchor(anchor)) this.prefetchManager?.schedule?.(anchor.href, { source: 'pointerover' });
    }, { passive: true, capture: true });
    listen(this.document, 'focusin', (event) => {
      const anchor = event.target?.closest?.('a');
      if (shouldInterceptAnchor(anchor)) this.prefetchManager?.schedule?.(anchor.href, { source: 'focusin', delayMs: 0 });
    }, true);
    listen(this.window, 'beforeunload', () => {
      if (this.currentPage) this.history.saveCurrent(this.focus.capture(this.currentPage));
    });
  }

  _claimAuthority() {
    globalThis.__RAWNODE_NAVIGATION_OWNER__ = 'sdspa';
    globalThis.__RAWNODE_SDSPA_ACTIVE__ = true;
    globalThis.__RAWNODE_LIVE_SPA_OWNER__ = 'sdspa';
    globalThis.__RAWNODE_REACTIVE_SPA_OWNER__ = 'sdspa';
    const live = globalThis.RawNodeLive || globalThis.rawnodeLive;
    try { live?.disableSpaNavigation?.('sdspa'); live?.setNavigationOwner?.('sdspa'); } catch {}
    this.document.documentElement.dataset.rnNavigationOwner = 'sdspa';
  }

  _emitReady(page, context) {
    const detail = { page, ...context, client: this, url: page.url, title: page.title, navigationId: context.navigation?.id || page.navigationId || null };
    this.events.emit('sdspa:navigation:ready', detail);
    for (const name of ['rawnode:spa:navigated', 'rawpress:spa:navigated', 'rawnode:sdspa:navigated', 'live:navigated']) {
      this.document.dispatchEvent(new CustomEvent(name, { detail }));
    }
  }

  _reportError(error, navigation, page) {
    const detail = { error, navigation, page, currentPage: this.currentPage, client: this };
    this.events.emit('sdspa:navigation:error', detail);
    if (this.config.client.debug) console.error('[RawNode SDSPA]', error);
  }

  _hardNavigate(url) {
    this.metrics.hardFallbacks++;
    this.window.location.assign(String(url));
  }

  _serializeCommit(operation) {
    const next = this.commitLock.catch(() => {}).then(operation);
    this.commitLock = next.catch(() => {});
    return next;
  }

  _trace(navigation) {
    const record = { id: navigation.id, url: navigation.metadata.url, method: navigation.metadata.method, startedAt: performance.now(), finishedAt: null, durationMs: null, status: 'running', timeline: navigation.timeline };
    this.traces.push(record);
    return record;
  }

  _onTransition(phase, navigation, data) {
    if (this.config.client.debug) console.debug('[RawNode SDSPA]', navigation.id, phase, data);
    this.events.emit(`sdspa:navigation:${phase}`, { navigation, phase, data, client: this }, { document: phase !== 'ready' });
  }
}

function defaultConfig() {
  return {
    target: '#app',
    layoutTarget: '#rn-layout',
    client: { debug: false, navigationTimeoutMs: 20_000, fetchCredentials: 'same-origin' },
    cache: { enabled: true, ttlMs: 30_000, maxEntries: 32, maxBytes: 8 * 1024 * 1024 },
    prefetch: { enabled: true, intentDelayMs: 65, maxConcurrent: 2, dataSaver: true },
    security: { sameOrigin: true, allowedModulePrefixes: ['#', '/', './', '../'] },
    trace: { enabled: false, historyLimit: 100 },
    fallback: { hardReload: true },
    experience: {
      feedback: {
        enabled: true,
        delayMs: 120,
        minimumVisibleMs: 180,
        progressSelector: '#rn-sdspa-progress,[data-rn-sdspa-progress]',
        announce: true,
        errorUi: true,
      },
      duplicateWindowMs: 750,
      dirtyForms: {
        enabled: true,
        message: 'You have unsaved changes. Leave this page?',
      },
    },
  };
}
function mergeConfig(...values) {
  const merge = (left, right) => {
    const output = { ...(left || {}) };
    for (const [key, value] of Object.entries(right || {})) {
      if (value && typeof value === 'object' && !Array.isArray(value) && left?.[key] && typeof left[key] === 'object' && !Array.isArray(left[key])) output[key] = merge(left[key], value);
      else output[key] = value;
    }
    return output;
  };
  return values.reduce(merge, {});
}
function summaryPage(page) { return { id: page.id, url: page.url, title: page.title, layout: page.layout, componentOnly: page.componentOnly, assets: page.assets.length, modules: page.modules.length }; }

export default SdspaClient;
``````

## resources/assets/js/sdspa/experience/NavigationExperience.js

**File**: `resources/assets/js/sdspa/experience/NavigationExperience.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

export class NavigationExperience {
  constructor(options = {}) {
    this.client = options.client || null;
    this.events = options.events || this.client?.events || null;
    this.document = options.document || globalThis.document || null;
    this.window = options.window || globalThis.window || null;
    this.config = normalizeConfig(options.config || {});
    this.started = false;
    this.listeners = [];
    this.dirtyForms = new Set();
    this.progressTimer = null;
    this.progressShownAt = 0;
    this.current = null;
    this.lastError = null;
  }

  start() {
    if (this.started || !this.document || !this.events) return this;
    this.started = true;
    this._listenBus('sdspa:navigation:intercepted', (event) => this.begin(event.detail));
    this._listenBus('sdspa:navigation:fetching', (event) => this.pending(event.detail));
    this._listenBus('sdspa:navigation:ready', (event) => this.finish('ready', event.detail));
    this._listenBus('sdspa:navigation:cancelled', (event) => this.finish('cancelled', event.detail));
    this._listenBus('sdspa:navigation:error', (event) => this.fail(event.detail));
    this._listenBus('sdspa:navigation:before', (event) => this.guard(event));
    this._listenDom(this.document, 'input', (event) => this.markDirty(event.target), true);
    this._listenDom(this.document, 'change', (event) => this.markDirty(event.target), true);
    this._listenDom(this.document, 'reset', (event) => this.clearDirty(event.target), true);
    this._listenDom(this.document, 'submit', (event) => this.clearDirty(event.target), true);
    this._listenDom(this.window, 'online', () => this.setOnline(true));
    this._listenDom(this.window, 'offline', () => this.setOnline(false));
    this.setOnline(this.window?.navigator?.onLine !== false);
    return this;
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this._clearProgressTimer();
    for (const remove of this.listeners.splice(0)) {
      try { remove(); } catch {}
    }
    this.dirtyForms.clear();
    this._setBusy(false);
    this._setProgress(false);
  }

  begin(detail = {}) {
    this.current = detail.navigation || null;
    this.lastError = null;
    this.document.documentElement.dataset.rnSdspaState = 'pending';
    if (this.config.feedback.enabled === false) return;
    this._setBusy(true);
    this._markTrigger(detail.navigation?.metadata?.sourceElement || null, true);
    this._clearProgressTimer();
    this.progressTimer = this.window.setTimeout(() => {
      this.progressTimer = null;
      this.progressShownAt = performance.now();
      this._setProgress(true);
    }, this.config.feedback.delayMs);
  }

  pending() {
    if (!this.started) return;
    this.document.documentElement.dataset.rnSdspaState = 'loading';
  }

  async finish(state, detail = {}) {
    this.document.documentElement.dataset.rnSdspaState = state;
    if (this.config.feedback.enabled === false) {
      this.current = null;
      return;
    }
    this._clearProgressTimer();
    const remaining = this.progressShownAt
      ? Math.max(0, this.config.feedback.minimumVisibleMs - (performance.now() - this.progressShownAt))
      : 0;
    if (remaining) await new Promise((resolve) => this.window.setTimeout(resolve, remaining));
    this._setProgress(false);
    this._setBusy(false);
    this._clearPendingTriggers();
    this.progressShownAt = 0;
    this.current = null;
    if (state === 'ready') {
      this.clearDetachedDirtyForms();
      this.announce(detail.page?.title ? `${detail.page.title} loaded` : 'Page loaded');
    }
  }

  fail(detail = {}) {
    this.lastError = detail.error || null;
    this.finish('error', detail).catch(() => {});
    this.announce(this.lastError?.message || 'Navigation failed');
    const feedback = this.feedbackNode();
    if (feedback) {
      feedback.hidden = false;
      feedback.dataset.rnSdspaFeedbackState = 'error';
      const message = feedback.querySelector('[data-rn-sdspa-feedback-message]');
      if (message) message.textContent = this.lastError?.message || 'Navigation failed.';
    }
  }

  guard(event) {
    if (this.config.dirtyForms.enabled === false || this.dirtyForms.size === 0) return;
    const detail = event.detail || {};
    const submitted = detail.options?.form || null;
    const dirty = [...this.dirtyForms].filter((form) => form?.isConnected && form !== submitted);
    if (!dirty.length) return;
    const allowed = typeof this.config.dirtyForms.confirm === 'function'
      ? this.config.dirtyForms.confirm({ forms: dirty, detail, client: this.client })
      : this.window.confirm(this.config.dirtyForms.message);
    if (allowed === false) event.preventDefault();
  }

  markDirty(target) {
    const form = target?.closest?.('form[data-rn-dirty-guard], form[data-sdspa-dirty-guard]');
    if (!form) return;
    this.dirtyForms.add(form);
    form.dataset.rnDirty = 'true';
  }

  clearDirty(form) {
    if (!form?.matches?.('form')) return;
    this.dirtyForms.delete(form);
    delete form.dataset.rnDirty;
  }

  clearDetachedDirtyForms() {
    for (const form of this.dirtyForms) if (!form?.isConnected) this.dirtyForms.delete(form);
  }

  setOnline(online) {
    const value = online === true;
    this.document.documentElement.dataset.rnSdspaOnline = value ? 'true' : 'false';
    this.document.documentElement.classList.toggle('rn-sdspa-offline', !value);
    this.events.emit(value ? 'sdspa:network:online' : 'sdspa:network:offline', {
      online: value,
      client: this.client,
    });
    if (!value) this.announce('You are offline. Cached pages remain available.');
  }

  announce(text) {
    if (!this.config.feedback.announce) return;
    const node = this.document.getElementById('rn-sdspa-announcer')
      || this.document.querySelector('[data-rn-sdspa-announcer]');
    if (node) node.textContent = String(text || '');
  }

  feedbackNode() {
    if (this.config.feedback.errorUi === false) return null;
    let node = this.document.querySelector('[data-rn-sdspa-feedback]');
    if (node) return node;
    node = this.document.createElement('div');
    node.hidden = true;
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    node.dataset.rnSdspaFeedback = 'true';
    node.innerHTML = '<span data-rn-sdspa-feedback-message></span><button type="button" data-rn-sdspa-retry>Retry</button>';
    node.querySelector('[data-rn-sdspa-retry]')?.addEventListener('click', () => {
      node.hidden = true;
      this.client?.reload?.().catch(() => {});
    });
    this.document.body?.appendChild(node);
    return node;
  }

  snapshot() {
    return Object.freeze({
      started: this.started,
      state: this.document?.documentElement?.dataset?.rnSdspaState || 'idle',
      online: this.window?.navigator?.onLine !== false,
      dirtyForms: this.dirtyForms.size,
      progressVisible: this.progressShownAt > 0,
      lastError: this.lastError ? {
        name: this.lastError.name || 'Error',
        code: this.lastError.code || null,
        message: this.lastError.message || String(this.lastError),
      } : null,
    });
  }

  _setBusy(value) {
    const target = this.document.querySelector(this.client?.currentPage?.target || this.client?.config?.target || '#app');
    if (target) {
      if (value) target.setAttribute('aria-busy', 'true');
      else target.removeAttribute('aria-busy');
    }
  }

  _setProgress(value) {
    const selector = this.config.feedback.progressSelector;
    for (const element of this.document.querySelectorAll(selector)) {
      element.hidden = !value;
      element.setAttribute('aria-hidden', value ? 'false' : 'true');
      element.dataset.rnSdspaProgress = value ? 'visible' : 'hidden';
    }
  }

  _markTrigger(element, value) {
    if (!element?.setAttribute) return;
    if (value) {
      element.setAttribute('aria-busy', 'true');
      element.dataset.rnSdspaPending = 'true';
    } else {
      element.removeAttribute('aria-busy');
      delete element.dataset.rnSdspaPending;
    }
  }

  _clearPendingTriggers() {
    for (const element of this.document.querySelectorAll('[data-rn-sdspa-pending]')) this._markTrigger(element, false);
  }

  _clearProgressTimer() {
    if (this.progressTimer != null) this.window.clearTimeout(this.progressTimer);
    this.progressTimer = null;
  }

  _listenBus(name, listener) {
    const remove = this.events.on(name, listener);
    this.listeners.push(remove);
  }

  _listenDom(target, name, listener, options) {
    target?.addEventListener?.(name, listener, options);
    this.listeners.push(() => target?.removeEventListener?.(name, listener, options));
  }
}

function normalizeConfig(value) {
  return {
    feedback: {
      enabled: value.feedback?.enabled !== false,
      delayMs: bounded(value.feedback?.delayMs, 120, 0, 10_000),
      minimumVisibleMs: bounded(value.feedback?.minimumVisibleMs, 180, 0, 10_000),
      progressSelector: String(value.feedback?.progressSelector || '#rn-sdspa-progress,[data-rn-sdspa-progress]'),
      announce: value.feedback?.announce !== false,
      errorUi: value.feedback?.errorUi !== false,
    },
    duplicateWindowMs: bounded(value.duplicateWindowMs, 750, 0, 30_000),
    dirtyForms: {
      enabled: value.dirtyForms?.enabled !== false,
      message: String(value.dirtyForms?.message || 'You have unsaved changes. Leave this page?'),
      confirm: typeof value.dirtyForms?.confirm === 'function' ? value.dirtyForms.confirm : null,
    },
  };
}

function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, number)) : fallback;
}

export default NavigationExperience;
``````

## resources/assets/js/sdspa/experience/index.js

**File**: `resources/assets/js/sdspa/experience/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';
export { NavigationExperience, default } from './NavigationExperience.js';
``````

## resources/assets/js/sdspa/index.js

**File**: `resources/assets/js/sdspa/index.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

import { SdspaClient } from './client/SdspaClient.js';

const KEY = '__RAWNODE_SDSPA__';

export async function bootSdspa(options = {}) {
  const existing = globalThis[KEY];
  if (existing?.client?.started && !existing.client.destroyed) return existing.client;
  if (existing?.promise) return await existing.promise;
  const record = existing && typeof existing === 'object'
    ? existing
    : { version: 3, client: null, promise: null };
  record.promise = (async () => {
    const client = record.client && !record.client.destroyed
      ? record.client
      : await SdspaClient.create(options);
    record.client = client;
    globalThis.RawNode = globalThis.RawNode && typeof globalThis.RawNode === 'object' ? globalThis.RawNode : {};
    globalThis.RawNode.sdspa = client;
    globalThis.rawnode = globalThis.rawnode && typeof globalThis.rawnode === 'object' ? globalThis.rawnode : {};
    globalThis.rawnode.sdspa = client;
    client.__runtime = true;
    globalThis.RawNodeSdspa = client;
    globalThis.rawnodeSdspa = client;
    globalThis.__RAWNODE_SDSPA_OWNER__ = 'rawnode';
    await client.start();
    return client;
  })().finally(() => { record.promise = null; });
  globalThis[KEY] = record;
  return await record.promise;
}

export const startSdspa = bootSdspa;
export function getSdspa() { return globalThis[KEY]?.client || null; }
export async function navigate(url, options = {}) { return await (getSdspa() || await bootSdspa()).navigate(url, options); }
export async function prefetch(url, options = {}) { return await (getSdspa() || await bootSdspa()).prefetch(url, options); }
export async function stopSdspa() { return await getSdspa()?.stop?.(); }
export function status() { return getSdspa()?.snapshot?.() || { started: false, version: 3 }; }

export * from './support/index.js';
export * from './protocol/index.js';
export * from './assets/index.js';
export * from './dom/index.js';
export * from './integrations/index.js';
export * from './client/index.js';

if (typeof document !== 'undefined') {
  const shouldAutoStart = globalThis.__RAWNODE_SDSPA_CONFIG__?.client?.autoStart !== false
    && (document.documentElement?.hasAttribute?.('data-rn-sdspa')
      || document.getElementById('__RAWNODE_SDSPA_INITIAL_PAGE__')
      || document.currentScript?.dataset?.rnSdspaRuntime === '1');
  if (shouldAutoStart) queueMicrotask(() => bootSdspa().catch((error) => {
    document.dispatchEvent(new CustomEvent('sdspa:boot:error', { detail: { error } }));
    if (globalThis.__RAWNODE_SDSPA_CONFIG__?.client?.debug) console.error('[RawNode SDSPA] boot failed', error);
  }));
}

export default Object.freeze({ boot: bootSdspa, start: startSdspa, stop: stopSdspa, get: getSdspa, navigate, prefetch, status });
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

import { SdspaClient } from './client/SdspaClient.js';

const KEY = '__RAWNODE_SDSPA__';

export async function bootSdspa(options = {}) {
  const existing = globalThis[KEY];
  if (existing?.client?.started && !existing.client.destroyed) return existing.client;
  if (existing?.promise) return await existing.promise;
  const record = existing && typeof existing === 'object'
    ? existing
    : { version: 3, client: null, promise: null };
  record.promise = (async () => {
    const client = record.client && !record.client.destroyed
      ? record.client
      : await SdspaClient.create(options);
    record.client = client;
    globalThis.RawNode = globalThis.RawNode && typeof globalThis.RawNode === 'object' ? globalThis.RawNode : {};
    globalThis.RawNode.sdspa = client;
    globalThis.rawnode = globalThis.rawnode && typeof globalThis.rawnode === 'object' ? globalThis.rawnode : {};
    globalThis.rawnode.sdspa = client;
    client.__runtime = true;
    globalThis.RawNodeSdspa = client;
    globalThis.rawnodeSdspa = client;
    globalThis.__RAWNODE_SDSPA_OWNER__ = 'rawnode';
    await client.start();
    return client;
  })().finally(() => { record.promise = null; });
  globalThis[KEY] = record;
  return await record.promise;
}

export const startSdspa = bootSdspa;
export function getSdspa() { return globalThis[KEY]?.client || null; }
export async function navigate(url, options = {}) { return await (getSdspa() || await bootSdspa()).navigate(url, options); }
export async function prefetch(url, options = {}) { return await (getSdspa() || await bootSdspa()).prefetch(url, options); }
export async function stopSdspa() { return await getSdspa()?.stop?.(); }
export function status() { return getSdspa()?.snapshot?.() || { started: false, version: 3 }; }

export * from './support/index.js';
export * from './protocol/index.js';
export * from './assets/index.js';
export * from './dom/index.js';
export * from './integrations/index.js';
export * from './experience/index.js';
export * from './client/index.js';

if (typeof document !== 'undefined') {
  const shouldAutoStart = globalThis.__RAWNODE_SDSPA_CONFIG__?.client?.autoStart !== false
    && (document.documentElement?.hasAttribute?.('data-rn-sdspa')
      || document.getElementById('__RAWNODE_SDSPA_INITIAL_PAGE__')
      || document.currentScript?.dataset?.rnSdspaRuntime === '1');
  if (shouldAutoStart) queueMicrotask(() => bootSdspa().catch((error) => {
    document.dispatchEvent(new CustomEvent('sdspa:boot:error', { detail: { error } }));
    if (globalThis.__RAWNODE_SDSPA_CONFIG__?.client?.debug) console.error('[RawNode SDSPA] boot failed', error);
  }));
}

export default Object.freeze({ boot: bootSdspa, start: startSdspa, stop: stopSdspa, get: getSdspa, navigate, prefetch, status });
``````

## src/routes/http/Response.js

**File**: `src/routes/http/Response.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

// src/http/Response.js

import { Request } from "./Request.js";
import { STATUS_CODES } from "node:http";
import fs from "node:fs";
import path from "node:path";
import {
    appendSdspaVary,
    detectSdspaRequest,
    setSdspaHeaders,
    toSdspaPayload,
} from "./sdspa/SdspaProtocol.js";

const RES_POOL_MAX = 8192;
const RES_POOL = [];

const RN_REQ = "__rn_req";
const RN_RES = "__rn_res";
const RES_MACROS = new Map();
const RESETTABLE_TRANSPORT_METHODS = Object.freeze(["end", "write", "writeHead", "flushHeaders", "flush"]);

function isThenable(value) {
    return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}

function clientAbortError(raw) {
    const error = new Error("Client disconnected before the response completed");
    error.name = "ClientAbortError";
    error.code = "HTTP_CLIENT_ABORTED";
    error.status = 499;
    error.expose = false;
    error.remoteAddress = raw?.socket?.remoteAddress || null;
    return error;
}

function clearTransportOverrides(res) {
    for (const key of RESETTABLE_TRANSPORT_METHODS) {
        if (Object.prototype.hasOwnProperty.call(res, key)) {
            try { delete res[key]; } catch {}
        }
    }
}

function resolveCanonicalSdspa(app) {
    for (const key of ['sdspa.manager', 'sdspa']) {
        try {
            const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
            if (value && typeof value.transformRenderedDocument === 'function') return value;
        } catch {}
    }
    return null;
}

function routeRecordOf(req, res) {
    return req?.route || req?.raw?.route || res?.locals?.__rnRoute || null;
}

function sdspaRenderOptions(req, res, sharedData, explicit = {}, viewName = null) {
    const route = routeRecordOf(req, res);
    const meta = route?.meta && typeof route.meta === 'object' ? route.meta : {};
    const embedded = sharedData?.__rnSdspaOptions && typeof sharedData.__rnSdspaOptions === 'object'
        ? sharedData.__rnSdspaOptions
        : (sharedData?.sdspaOptions && typeof sharedData.sdspaOptions === 'object' ? sharedData.sdspaOptions : {});
    const supplied = explicit && typeof explicit === 'object' ? explicit : {};
    const first = (...values) => values.find((value) => value !== undefined && value !== null);
    return {
        ...embedded,
        ...supplied,
        name: first(supplied.name, embedded.name, route?.name),
        view: first(supplied.view, embedded.view, viewName),
        target: first(supplied.target, supplied.sdspaTarget, embedded.target, meta.sdspaTarget),
        layoutTarget: first(supplied.layoutTarget, supplied.sdspaLayoutTarget, embedded.layoutTarget, meta.sdspaLayoutTarget),
        layout: first(supplied.layout, supplied.sdspaLayout, embedded.layout, meta.sdspaLayout),
        layoutVersion: first(supplied.layoutVersion, supplied.sdspaLayoutVersion, embedded.layoutVersion, meta.sdspaLayoutVersion),
        layoutKey: first(supplied.layoutKey, supplied.layoutCompatibilityKey, supplied.sdspaLayoutKey, embedded.layoutKey, meta.sdspaLayoutKey),
        assets: first(supplied.assets, supplied.pageAssets, embedded.assets, meta.sdspaAssets),
        modules: first(supplied.modules, supplied.pageModules, embedded.modules, meta.sdspaModules),
        regions: first(supplied.regions, supplied.sdspaRegions, embedded.regions, meta.sdspaRegions),
        buildId: first(supplied.buildId, supplied.build, supplied.sdspaBuild, embedded.buildId, meta.sdspaBuild),
        importMapBuildId: first(supplied.importMapBuildId, supplied.sdspaImportMapBuild, embedded.importMapBuildId, meta.sdspaImportMapBuild),
        importMapHash: first(supplied.importMapHash, supplied.sdspaImportMapHash, embedded.importMapHash, meta.sdspaImportMapHash),
        title: first(supplied.title, embedded.title),
        head: first(supplied.head, embedded.head),
        state: first(supplied.state, embedded.state),
        cache: first(supplied.cache, embedded.cache),
        prefetch: first(supplied.prefetch, embedded.prefetch),
        hydration: first(supplied.hydration, embedded.hydration),
        transition: first(supplied.transition, embedded.transition),
        morph: first(supplied.morph, embedded.morph),
        preserveScroll: first(supplied.preserveScroll, embedded.preserveScroll),
        titleStrategy: first(supplied.titleStrategy, embedded.titleStrategy),
        status: first(supplied.status, embedded.status, res?.statusCode),
        metadata: { ...(meta || {}), ...(embedded.metadata || embedded.meta || {}), ...(supplied.metadata || supplied.meta || {}) },
    };
}

function shouldUseCanonicalSdspa(req, res, options = {}) {
    if (options.sdspa === false) return false;
    if (res?.locals?.__rnSdspaPage) return true;
    if (options.sdspa === true || options.serverSpa === true || options.liveSpa === true) return true;
    if (routeRecordOf(req, res)?.meta?.sdspa === true) return true;
    return detectSdspaRequest(req).enabled;
}


const HTTP_HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const UNIVERSAL_VIEW_BODY_MANAGED_HEADERS = new Set([
    'connection',
    'content-encoding',
    'content-length',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);
const UNIVERSAL_VIEW_RENDER_ONLY_OPTIONS = Object.freeze([
    'autoBoot',
    'browserBoot',
    'browserEntry',
    'capabilities',
    'companions',
    'cspNonce',
    'descriptor',
    'domArtifact',
    'embed',
    'hydrate',
    'islands',
    'manifest',
    'nonce',
    'profile',
    'publicState',
    'publicStateKeys',
    'render',
    'resources',
    'rootClass',
    'rootSelector',
    'rootTag',
    'signal',
    'state',
    'wrapRoot',
]);
const UNIVERSAL_VIEW_MAX_HEADERS = 64;
const UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES = 256;
const UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES = 16 * 1024;
const UNIVERSAL_VIEW_MAX_HEADER_BYTES = 64 * 1024;

function hasOwn(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
}

function universalViewResponseError(message, code, details = null, cause = null) {
    const error = new TypeError(String(message));
    error.name = 'UniversalViewResponseError';
    error.code = String(code || 'HTTP_UNIVERSAL_VIEW_RESPONSE_ERROR');
    error.status = 500;
    error.statusCode = 500;
    error.expose = false;
    if (details && typeof details === 'object') error.details = details;
    if (cause) error.cause = cause;
    return error;
}

function resolveResponseService(app, key) {
    try {
        const value = app?.resolve?.(key);
        if (value !== undefined && value !== null) return value;
    } catch {}

    try {
        const value = app?.container?.resolve?.(key);
        if (value !== undefined && value !== null) return value;
    } catch {}

    return null;
}

function resolveUniversalViewRenderer(app) {
    const view = resolveResponseService(app, 'view');

    if (view && typeof view.renderUniversal === 'function') {
        return {
            source: 'view.renderUniversal',
            render: view.renderUniversal.bind(view),
        };
    }

    if (view?.universalView && typeof view.universalView.render === 'function') {
        return {
            source: 'view.universalView.render',
            render: view.universalView.render.bind(view.universalView),
        };
    }

    for (const key of ['view.universal', 'universal.view']) {
        const manager = resolveResponseService(app, key);
        if (manager && typeof manager.render === 'function') {
            return {
                source: `${key}.render`,
                render: manager.render.bind(manager),
            };
        }
    }

    throw universalViewResponseError(
        'RawNode Universal View is unavailable. Register the upgraded ViewServiceProvider before calling res.renderUniversal().',
        'HTTP_UNIVERSAL_VIEW_UNAVAILABLE',
    );
}

function normalizeUniversalViewResult(result, viewName = null) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw universalViewResponseError(
            'RawNode Universal View returned an invalid result object.',
            'HTTP_UNIVERSAL_VIEW_RESULT_INVALID',
            { viewName: viewName == null ? null : String(viewName) },
        );
    }

    if (typeof result.html !== 'string') {
        throw universalViewResponseError(
            'RawNode Universal View result.html must be a string.',
            'HTTP_UNIVERSAL_VIEW_HTML_INVALID',
            {
                viewName: viewName == null ? null : String(viewName),
                receivedType: typeof result.html,
            },
        );
    }

    if (
        result.headers !== undefined
        && result.headers !== null
        && (typeof result.headers !== 'object' || Array.isArray(result.headers))
    ) {
        throw universalViewResponseError(
            'RawNode Universal View result.headers must be an object when supplied.',
            'HTTP_UNIVERSAL_VIEW_HEADERS_INVALID',
            { viewName: viewName == null ? null : String(viewName) },
        );
    }

    return result;
}

function normalizeUniversalHeaderValue(name, value) {
    const values = Array.isArray(value) ? value : [value];
    const normalized = [];
    let bytes = 0;

    for (const entry of values) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry === 'function' || typeof entry === 'symbol') {
            throw universalViewResponseError(
                `Universal View response header '${name}' has an unsupported value.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_INVALID',
                { name, receivedType: typeof entry },
            );
        }

        const text = String(entry);
        if (/\r|\n/.test(text)) {
            throw universalViewResponseError(
                `Universal View response header '${name}' contains a line break.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_INVALID',
                { name },
            );
        }

        bytes += Buffer.byteLength(text);
        if (bytes > UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES) {
            throw universalViewResponseError(
                `Universal View response header '${name}' exceeds the byte limit.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_LIMIT',
                {
                    name,
                    bytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES,
                },
            );
        }

        normalized.push(text);
    }

    if (!normalized.length) return null;
    return Array.isArray(value) ? normalized : normalized[0];
}

function applyUniversalViewHeaders(response, headers = {}) {
    const entries = Object.entries(headers || {});
    if (entries.length > UNIVERSAL_VIEW_MAX_HEADERS) {
        throw universalViewResponseError(
            'Universal View response headers exceed the configured count limit.',
            'HTTP_UNIVERSAL_VIEW_HEADER_COUNT_LIMIT',
            {
                count: entries.length,
                max: UNIVERSAL_VIEW_MAX_HEADERS,
            },
        );
    }

    let totalBytes = 0;

    for (const [rawName, rawValue] of entries) {
        const name = String(rawName || '').trim();
        const nameBytes = Buffer.byteLength(name);

        if (
            !name
            || !HTTP_HEADER_NAME.test(name)
            || nameBytes > UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES
        ) {
            throw universalViewResponseError(
                'Universal View produced an invalid HTTP header name.',
                'HTTP_UNIVERSAL_VIEW_HEADER_NAME_INVALID',
                {
                    name,
                    bytes: nameBytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES,
                },
            );
        }

        if (UNIVERSAL_VIEW_BODY_MANAGED_HEADERS.has(name.toLowerCase())) {
            continue;
        }

        const value = normalizeUniversalHeaderValue(name, rawValue);
        if (value === null) continue;

        const valueBytes = Array.isArray(value)
            ? value.reduce((sum, entry) => sum + Buffer.byteLength(entry), 0)
            : Buffer.byteLength(value);

        totalBytes += nameBytes + valueBytes;
        if (totalBytes > UNIVERSAL_VIEW_MAX_HEADER_BYTES) {
            throw universalViewResponseError(
                'Universal View response headers exceed the total byte limit.',
                'HTTP_UNIVERSAL_VIEW_HEADER_BYTES_LIMIT',
                {
                    bytes: totalBytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_BYTES,
                },
            );
        }

        // Security middleware, controller policy, and existing response headers
        // are authoritative. Universal View contributes only missing metadata.
        if (response.getHeader(name) !== undefined) continue;
        response.header(name, value);
    }

    return response;
}

function prepareUniversalViewOptions(req, res, input = {}) {
    const options = input && typeof input === 'object' && !Array.isArray(input)
        ? { ...input }
        : {};

    if (!hasOwn(options, 'signal') && req?.signal) {
        options.signal = req.signal;
    }

    if (!hasOwn(options, 'nonce') && !hasOwn(options, 'cspNonce')) {
        const nonce = res?.locals?.cspNonce
            ?? req?.cspNonce
            ?? req?.raw?.cspNonce
            ?? null;

        if (nonce !== null && nonce !== undefined && String(nonce).length) {
            options.nonce = String(nonce);
        }
    }

    return options;
}

function universalSdspaOptions(options = {}, result = {}) {
    const supplied = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};

    for (const key of UNIVERSAL_VIEW_RENDER_ONLY_OPTIONS) delete supplied[key];

    const descriptor = result?.descriptor && typeof result.descriptor === 'object'
        ? result.descriptor
        : {};
    const headers = result?.headers && typeof result.headers === 'object'
        ? result.headers
        : {};
    const existingMetadata = supplied.metadata && typeof supplied.metadata === 'object'
        ? supplied.metadata
        : (supplied.meta && typeof supplied.meta === 'object' ? supplied.meta : {});

    if (supplied.hydration === undefined) {
        supplied.hydration = {
            provider: 'rawnode-universal-view',
            enabled: descriptor?.hydration?.enabled === true
                || headers['x-rawnode-view-hydration'] === 'enabled',
            viewId: descriptor.id || null,
            buildId: descriptor.buildId || null,
            protocol: headers['x-rawnode-view-protocol'] || null,
            runtime: headers['x-rawnode-view-runtime'] || null,
            stateSha256: result?.state?.sha256 || null,
        };
    } else if (supplied.hydration && typeof supplied.hydration === 'object') {
        supplied.hydration = {
            provider: 'rawnode-universal-view',
            viewId: descriptor.id || null,
            buildId: descriptor.buildId || null,
            protocol: headers['x-rawnode-view-protocol'] || null,
            runtime: headers['x-rawnode-view-runtime'] || null,
            stateSha256: result?.state?.sha256 || null,
            ...supplied.hydration,
        };
    }

    supplied.metadata = {
        ...existingMetadata,
        universalView: {
            id: descriptor.id || null,
            view: descriptor.view || null,
            buildId: descriptor.buildId || null,
            hydration: descriptor?.hydration?.enabled === true,
            stateSha256: result?.state?.sha256 || null,
        },
    };
    delete supplied.meta;

    return supplied;
}

function universalResponseSnapshot(result, viewName, rendererSource) {
    const descriptor = result?.descriptor && typeof result.descriptor === 'object'
        ? result.descriptor
        : {};

    return {
        id: descriptor.id || null,
        view: descriptor.view || (viewName == null ? null : String(viewName)),
        buildId: descriptor.buildId || null,
        hydration: descriptor?.hydration?.enabled === true,
        stateSha256: result?.state?.sha256 || null,
        renderer: rendererSource || 'pre-rendered',
    };
}

const RESPONSE_STREAM_DEFAULT_CHUNK_SIZE = 64 * 1024;
const RESPONSE_STREAM_MAX_CHUNK_SIZE = 16 * 1024 * 1024;
const RESPONSE_STREAM_DEFAULT_MAX_EVENT_BYTES = 1024 * 1024;
const RESPONSE_STREAM_DEFAULT_MAX_RECORD_BYTES = 4 * 1024 * 1024;
const RESPONSE_STREAM_HEADER_COUNT_LIMIT = 64;
const RESPONSE_STREAM_HEADER_BYTES_LIMIT = 64 * 1024;
const RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT = 256;
const RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT = 16 * 1024;
const RESPONSE_STREAM_BODY_MANAGED_HEADERS = new Set([
    'connection',
    'content-encoding',
    'content-length',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);
const RESPONSE_STREAM_RESPONSE_ONLY_OPTIONS = new Set([
    'cacheControl',
    'chunkSize',
    'drainTimeoutMs',
    'encoding',
    'end',
    'flushHeaders',
    'headers',
    'heartbeatComment',
    'heartbeatMs',
    'ignoreClientAbort',
    'kind',
    'length',
    'map',
    'maxBytes',
    'maxChunks',
    'maxEventBytes',
    'maxRecordBytes',
    'onChunk',
    'replacer',
    'sdspa',
    'serialize',
    'status',
    'type',
    'yieldMicrotask',
]);

function streamResponseError(message, code, details = null, cause = null) {
    const error = new Error(String(message));
    error.name = 'ResponseStreamError';
    error.code = String(code || 'HTTP_RESPONSE_STREAM_ERROR');
    error.status = code === 'HTTP_CLIENT_ABORTED' ? 499 : 500;
    error.statusCode = error.status;
    error.expose = false;
    if (details && typeof details === 'object') error.details = details;
    if (cause) error.cause = cause;
    return error;
}

function streamInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= minimum && number <= maximum
        ? number
        : fallback;
}

function streamLimit(value, fallback = Infinity) {
    if (value === Infinity) return Infinity;
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    if (number <= 0) return Infinity;
    return Math.trunc(number);
}

function streamSignal(req, options = {}) {
    return options?.signal || req?.signal || null;
}

function throwIfStreamAborted(signal, phase = 'stream') {
    if (!signal?.aborted) return;
    if (signal.reason instanceof Error) throw signal.reason;
    throw streamResponseError(
        `HTTP response ${phase} was aborted.`,
        'HTTP_CLIENT_ABORTED',
        { phase, reason: signal.reason ?? null },
    );
}

function streamChunkBytes(chunk, encoding = 'utf8') {
    if (Buffer.isBuffer(chunk)) return chunk.length;
    if (chunk instanceof Uint8Array) return chunk.byteLength;
    return Buffer.byteLength(String(chunk ?? ''), encoding);
}

function normalizeStreamChunk(chunk) {
    if (chunk === undefined || chunk === null) return null;
    if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array || typeof chunk === 'string') return chunk;
    if (typeof chunk === 'number' || typeof chunk === 'bigint' || typeof chunk === 'boolean') return String(chunk);
    throw streamResponseError(
        'HTTP response stream chunks must be strings, Buffers, Uint8Arrays, or scalar values.',
        'HTTP_RESPONSE_STREAM_CHUNK_INVALID',
        { receivedType: typeof chunk },
    );
}

function splitStreamChunk(chunk, chunkSize, encoding = 'utf8') {
    if (!chunkSize || chunkSize === Infinity) return [chunk];
    if (Buffer.isBuffer(chunk)) {
        if (chunk.length <= chunkSize) return [chunk];
        const output = [];
        for (let offset = 0; offset < chunk.length; offset += chunkSize) {
            output.push(chunk.subarray(offset, Math.min(chunk.length, offset + chunkSize)));
        }
        return output;
    }
    if (chunk instanceof Uint8Array) {
        if (chunk.byteLength <= chunkSize) return [chunk];
        const output = [];
        for (let offset = 0; offset < chunk.byteLength; offset += chunkSize) {
            output.push(chunk.subarray(offset, Math.min(chunk.byteLength, offset + chunkSize)));
        }
        return output;
    }

    const text = String(chunk);
    if (Buffer.byteLength(text, encoding) <= chunkSize) return [text];

    // Slice through a Buffer so chunkSize remains a byte budget rather than a
    // UTF-16 code-unit approximation. StringDecoder is unnecessary here because
    // each Buffer slice is written as bytes and never decoded again.
    const bytes = Buffer.from(text, encoding);
    const output = [];
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        output.push(bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)));
    }
    return output;
}

function normalizeResponseStreamHeaderValue(name, value) {
    const values = Array.isArray(value) ? value : [value];
    const normalized = [];
    let bytes = 0;

    for (const entry of values) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry === 'function' || typeof entry === 'symbol') {
            throw streamResponseError(
                `HTTP response stream header '${name}' has an unsupported value.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_INVALID',
                { name, receivedType: typeof entry },
            );
        }

        const text = String(entry);
        if (/\r|\n/.test(text)) {
            throw streamResponseError(
                `HTTP response stream header '${name}' contains a line break.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_INVALID',
                { name },
            );
        }

        bytes += Buffer.byteLength(text);
        if (bytes > RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT) {
            throw streamResponseError(
                `HTTP response stream header '${name}' exceeds the byte limit.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_LIMIT',
                {
                    name,
                    bytes,
                    maxBytes: RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT,
                },
            );
        }

        normalized.push(text);
    }

    if (!normalized.length) return null;
    return Array.isArray(value) ? normalized : normalized[0];
}

function applyResponseStreamHeaders(response, headers = {}) {
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
        throw streamResponseError(
            'HTTP response stream headers must be an object.',
            'HTTP_RESPONSE_STREAM_HEADERS_INVALID',
        );
    }

    const entries = Object.entries(headers);
    if (entries.length > RESPONSE_STREAM_HEADER_COUNT_LIMIT) {
        throw streamResponseError(
            'HTTP response stream headers exceed the configured count limit.',
            'HTTP_RESPONSE_STREAM_HEADER_COUNT_LIMIT',
            { count: entries.length, max: RESPONSE_STREAM_HEADER_COUNT_LIMIT },
        );
    }

    let totalBytes = 0;
    for (const [rawName, rawValue] of entries) {
        const name = String(rawName || '').trim();
        const nameBytes = Buffer.byteLength(name);
        if (!name || !HTTP_HEADER_NAME.test(name) || nameBytes > RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT) {
            throw streamResponseError(
                'HTTP response stream produced an invalid header name.',
                'HTTP_RESPONSE_STREAM_HEADER_NAME_INVALID',
                { name, bytes: nameBytes, maxBytes: RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT },
            );
        }

        if (RESPONSE_STREAM_BODY_MANAGED_HEADERS.has(name.toLowerCase())) {
            throw streamResponseError(
                `HTTP response stream header '${name}' is owned by the transport.`,
                'HTTP_RESPONSE_STREAM_HEADER_MANAGED',
                { name },
            );
        }

        const value = normalizeResponseStreamHeaderValue(name, rawValue);
        if (value === null) continue;

        const valueBytes = Array.isArray(value)
            ? value.reduce((sum, entry) => sum + Buffer.byteLength(entry), 0)
            : Buffer.byteLength(value);
        totalBytes += nameBytes + valueBytes;
        if (totalBytes > RESPONSE_STREAM_HEADER_BYTES_LIMIT) {
            throw streamResponseError(
                'HTTP response stream headers exceed the total byte limit.',
                'HTTP_RESPONSE_STREAM_HEADER_BYTES_LIMIT',
                { bytes: totalBytes, maxBytes: RESPONSE_STREAM_HEADER_BYTES_LIMIT },
            );
        }

        response.header(name, value);
    }
    return response;
}

function prepareResponseStream(response, options = {}, defaults = {}) {
    const supplied = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};
    const signal = streamSignal(response.req, supplied);
    const chunkSize = streamInteger(
        supplied.chunkSize,
        streamInteger(defaults.chunkSize, RESPONSE_STREAM_DEFAULT_CHUNK_SIZE, 1, RESPONSE_STREAM_MAX_CHUNK_SIZE),
        1,
        RESPONSE_STREAM_MAX_CHUNK_SIZE,
    );
    const state = {
        kind: String(defaults.kind || supplied.kind || 'stream'),
        startedAt: Date.now(),
        chunks: 0,
        bytes: 0,
        ended: false,
        aborted: false,
        error: null,
    };

    if (supplied.status !== undefined && supplied.status !== null) response.status(supplied.status);
    if (supplied.headers !== undefined) applyResponseStreamHeaders(response, supplied.headers);
    if (supplied.cacheControl !== undefined) response.cacheControl(supplied.cacheControl);
    if (supplied.type || defaults.type) response.type(supplied.type || defaults.type);
    if (supplied.length !== undefined && supplied.length !== null) {
        const length = streamInteger(supplied.length, null, 0);
        if (length === null) {
            throw streamResponseError(
                'HTTP response stream length must be a non-negative safe integer.',
                'HTTP_RESPONSE_STREAM_LENGTH_INVALID',
                { length: supplied.length },
            );
        }
        response.header('Content-Length', String(length));
    }

    return {
        ...supplied,
        signal,
        chunkSize,
        maxBytes: streamLimit(supplied.maxBytes, streamLimit(defaults.maxBytes, Infinity)),
        maxChunks: streamLimit(supplied.maxChunks, streamLimit(defaults.maxChunks, Infinity)),
        drainTimeoutMs: streamInteger(supplied.drainTimeoutMs, streamInteger(defaults.drainTimeoutMs, 0, 0), 0),
        end: supplied.end !== false,
        yieldMicrotask: supplied.yieldMicrotask !== false,
        state,
    };
}

function streamSnapshot(state, extra = {}) {
    return Object.freeze({
        kind: state.kind,
        chunks: state.chunks,
        bytes: state.bytes,
        startedAt: state.startedAt,
        durationMs: Math.max(0, Date.now() - state.startedAt),
        ended: state.ended === true,
        aborted: state.aborted === true,
        error: state.error
            ? {
                name: state.error.name || 'Error',
                code: state.error.code || null,
                message: state.error.message || String(state.error),
              }
            : null,
        ...extra,
    });
}

function waitForResponseDrain(response, options = {}) {
    const raw = response.raw;
    if (!raw || raw.destroyed || raw.closed || raw.writableEnded) {
        throw streamResponseError(
            'HTTP response closed before backpressure was released.',
            'HTTP_RESPONSE_STREAM_CLOSED',
        );
    }

    const signal = options.signal || null;
    throwIfStreamAborted(signal, 'drain wait');

    return new Promise((resolve, reject) => {
        let timer = null;
        let settled = false;

        const cleanup = () => {
            raw.off?.('drain', onDrain);
            raw.off?.('error', onError);
            raw.off?.('close', onClose);
            signal?.removeEventListener?.('abort', onAbort);
            if (timer) clearTimeout(timer);
            timer = null;
        };
        const settle = (fn, value) => {
            if (settled) return;
            settled = true;
            cleanup();
            fn(value);
        };
        const onDrain = () => settle(resolve);
        const onError = (error) => settle(reject, error);
        const onClose = () => settle(
            reject,
            streamResponseError(
                'HTTP response closed before backpressure was released.',
                'HTTP_RESPONSE_STREAM_CLOSED',
            ),
        );
        const onAbort = () => settle(
            reject,
            signal?.reason instanceof Error
                ? signal.reason
                : streamResponseError('HTTP response stream was aborted.', 'HTTP_CLIENT_ABORTED'),
        );

        raw.once('drain', onDrain);
        raw.once('error', onError);
        raw.once('close', onClose);
        signal?.addEventListener?.('abort', onAbort, { once: true });

        if (options.drainTimeoutMs > 0) {
            timer = setTimeout(() => settle(
                reject,
                streamResponseError(
                    'HTTP response backpressure wait exceeded its deadline.',
                    'HTTP_RESPONSE_STREAM_DRAIN_TIMEOUT',
                    { timeoutMs: options.drainTimeoutMs },
                ),
            ), options.drainTimeoutMs);

        }
    });
}

async function writeResponseStreamChunk(response, chunk, options, state) {
    throwIfStreamAborted(options.signal, 'write');
    const normalized = normalizeStreamChunk(chunk);
    if (normalized === null || normalized === '') return response;

    const bytes = streamChunkBytes(normalized, options.encoding || 'utf8');
    if (state.chunks + 1 > options.maxChunks) {
        throw streamResponseError(
            'HTTP response stream exceeded its chunk limit.',
            'HTTP_RESPONSE_STREAM_CHUNK_LIMIT',
            { chunks: state.chunks + 1, maxChunks: options.maxChunks },
        );
    }
    if (state.bytes + bytes > options.maxBytes) {
        throw streamResponseError(
            'HTTP response stream exceeded its byte limit.',
            'HTTP_RESPONSE_STREAM_BYTE_LIMIT',
            { bytes: state.bytes + bytes, maxBytes: options.maxBytes },
        );
    }

    const writable = response.write(normalized, options.encoding);
    state.chunks++;
    state.bytes += bytes;

    if (typeof options.onChunk === 'function') {
        await options.onChunk(normalized, {
            index: state.chunks - 1,
            bytes,
            totalBytes: state.bytes,
            signal: options.signal,
        });
    }

    if (writable === false) await waitForResponseDrain(response, options);
    return response;
}

async function resolveStreamSource(source, context = {}) {
    let value = source;
    if (typeof value === 'function') value = value(context);
    if (isThenable(value)) value = await value;
    return value;
}

async function* iterateResponseSource(source, options = {}) {
    const resolved = await resolveStreamSource(source, {
        signal: options.signal || null,
        response: options.response || null,
        request: options.response?.req || null,
    });

    if (resolved === undefined || resolved === null) return;
    if (typeof resolved === 'string' || Buffer.isBuffer(resolved) || resolved instanceof Uint8Array) {
        yield resolved;
        return;
    }
    if (typeof resolved[Symbol.asyncIterator] === 'function') {
        yield* resolved;
        return;
    }
    if (typeof resolved[Symbol.iterator] === 'function') {
        yield* resolved;
        return;
    }

    throw streamResponseError(
        'HTTP response stream source must be a scalar chunk, Iterable, AsyncIterable, Promise, or source factory.',
        'HTTP_RESPONSE_STREAM_SOURCE_INVALID',
        { receivedType: typeof resolved },
    );
}

function disposeResponseStreamSource(source, error = null) {
    if (!source) return;
    try {
        if (typeof source.destroy === 'function' && !source.destroyed) source.destroy(error || undefined);
        else if (typeof source.return === 'function') void source.return();
        else if (typeof source.close === 'function') void source.close();
    } catch {}
}

function responseStreamWriter(response, options, state) {
    const raw = response.raw;
    const listeners = new Map();
    let drainTimer = null;
    let drainErrorListener = null;

    const clearDrainTimer = () => {
        if (drainTimer) clearTimeout(drainTimer);
        drainTimer = null;
    };
    const remember = (event, listener, wrapped) => {
        let eventListeners = listeners.get(event);
        if (!eventListeners) {
            eventListeners = new Map();
            listeners.set(event, eventListeners);
        }
        eventListeners.set(listener, wrapped);
        return wrapped;
    };
    const forget = (event, listener) => {
        const eventListeners = listeners.get(event);
        const wrapped = eventListeners?.get(listener) || listener;
        eventListeners?.delete(listener);
        if (eventListeners?.size === 0) listeners.delete(event);
        return wrapped;
    };
    const armDrainDeadline = () => {
        clearDrainTimer();
        if (!(options.drainTimeoutMs > 0)) return;
        drainTimer = setTimeout(() => {
            drainTimer = null;
            const error = streamResponseError(
                'RawNode View stream backpressure wait exceeded its deadline.',
                'HTTP_RESPONSE_STREAM_DRAIN_TIMEOUT',
                { timeoutMs: options.drainTimeoutMs, kind: 'view' },
            );
            if (typeof drainErrorListener === 'function') drainErrorListener(error);
            else if (!raw?.destroyed) raw?.destroy?.(error);
        }, options.drainTimeoutMs);

    };

    return {
        write(chunk) {
            const normalized = normalizeStreamChunk(chunk);
            if (normalized === null || normalized === '') return true;
            const bytes = streamChunkBytes(normalized, options.encoding || 'utf8');
            if (state.chunks + 1 > options.maxChunks) {
                throw streamResponseError(
                    'HTTP response stream exceeded its chunk limit.',
                    'HTTP_RESPONSE_STREAM_CHUNK_LIMIT',
                    { chunks: state.chunks + 1, maxChunks: options.maxChunks },
                );
            }
            if (state.bytes + bytes > options.maxBytes) {
                throw streamResponseError(
                    'HTTP response stream exceeded its byte limit.',
                    'HTTP_RESPONSE_STREAM_BYTE_LIMIT',
                    { bytes: state.bytes + bytes, maxBytes: options.maxBytes },
                );
            }
            const writable = response.write(normalized, options.encoding);
            state.chunks++;
            state.bytes += bytes;
            return writable;
        },
        once(event, listener) {
            if (!raw?.once || typeof listener !== 'function') return this;
            if (event === 'error') drainErrorListener = listener;
            const wrapped = remember(event, listener, (...args) => {
                if (event === 'drain' || event === 'error' || event === 'close') clearDrainTimer();
                if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
                forget(event, listener);
                listener(...args);
            });
            raw.once(event, wrapped);
            if (event === 'drain') armDrainDeadline();
            return this;
        },
        on(event, listener) {
            if (!raw?.on || typeof listener !== 'function') return this;
            raw.on(event, remember(event, listener, listener));
            return this;
        },
        off(event, listener) {
            raw?.off?.(event, forget(event, listener));
            if (event === 'drain') clearDrainTimer();
            if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
            return this;
        },
        removeListener(event, listener) {
            raw?.removeListener?.(event, forget(event, listener));
            if (event === 'drain') clearDrainTimer();
            if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
            return this;
        },
        end(chunk, encoding) { clearDrainTimer(); return response.end(chunk, encoding); },
        get destroyed() { return !raw || raw.destroyed === true; },
        get writableEnded() { return !raw || raw.writableEnded === true; },
    };
}

function viewStreamOptions(options = {}) {
    const render = options.render && typeof options.render === 'object' && !Array.isArray(options.render)
        ? { ...options.render }
        : Object.fromEntries(
            Object.entries(options).filter(([key]) => !RESPONSE_STREAM_RESPONSE_ONLY_OPTIONS.has(key)),
        );
    if (!hasOwn(render, 'signal') && options.signal) render.signal = options.signal;
    return render;
}

function safeJsonLine(value, options = {}) {
    const replacer = typeof options.replacer === 'function'
        ? options.replacer
        : (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry;
    const json = JSON.stringify(value, replacer);
    if (json === undefined) {
        throw streamResponseError(
            'NDJSON records must be JSON-serializable.',
            'HTTP_NDJSON_RECORD_INVALID',
        );
    }
    const line = `${json}\n`;
    const bytes = Buffer.byteLength(line);
    const maxBytes = streamLimit(options.maxRecordBytes, RESPONSE_STREAM_DEFAULT_MAX_RECORD_BYTES);
    if (bytes > maxBytes) {
        throw streamResponseError(
            'NDJSON record exceeds its byte limit.',
            'HTTP_NDJSON_RECORD_LIMIT',
            { bytes, maxBytes },
        );
    }
    return line;
}

function normalizeSseField(value, field) {
    if (value === undefined || value === null || value === '') return null;
    const text = String(value);
    if (/\r|\n/.test(text)) {
        throw streamResponseError(
            `SSE ${field} cannot contain a line break.`,
            'HTTP_SSE_FIELD_INVALID',
            { field },
        );
    }
    return text;
}

function formatSseEvent(input, options = {}) {
    const event = input && typeof input === 'object' && !Array.isArray(input)
        ? input
        : { data: input };
    const lines = [];

    if (event.comment !== undefined && event.comment !== null) {
        for (const line of String(event.comment).split(/\r?\n/)) lines.push(`: ${line}`);
    }

    const id = normalizeSseField(event.id, 'id');
    const name = normalizeSseField(event.event ?? event.type, 'event');
    if (id !== null) lines.push(`id: ${id}`);
    if (name !== null) lines.push(`event: ${name}`);

    if (event.retry !== undefined && event.retry !== null) {
        const retry = streamInteger(event.retry, null, 0);
        if (retry === null) {
            throw streamResponseError(
                'SSE retry must be a non-negative safe integer.',
                'HTTP_SSE_RETRY_INVALID',
                { retry: event.retry },
            );
        }
        lines.push(`retry: ${retry}`);
    }

    if (event.data !== undefined) {
        let data = event.data;
        if (typeof data !== 'string') {
            const serialize = typeof options.serialize === 'function'
                ? options.serialize
                : (value) => JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry);
            data = serialize(data);
        }
        if (data === undefined) data = 'null';
        for (const line of String(data).split(/\r?\n/)) lines.push(`data: ${line}`);
    }

    if (!lines.length) lines.push(':');
    const frame = `${lines.join('\n')}\n\n`;
    const bytes = Buffer.byteLength(frame);
    const maxBytes = streamLimit(options.maxEventBytes, RESPONSE_STREAM_DEFAULT_MAX_EVENT_BYTES);
    if (bytes > maxBytes) {
        throw streamResponseError(
            'SSE event exceeds its byte limit.',
            'HTTP_SSE_EVENT_LIMIT',
            { bytes, maxBytes },
        );
    }
    return frame;
}

function createSseChannel(response, options, state) {
    let tail = Promise.resolve();
    let closed = false;
    const enqueue = (frame) => {
        if (closed) {
            return Promise.reject(streamResponseError('SSE channel is closed.', 'HTTP_SSE_CHANNEL_CLOSED'));
        }
        tail = tail.then(() => writeResponseStreamChunk(response, frame, options, state));
        return tail;
    };

    const channel = {
        signal: options.signal || null,
        get closed() { return closed || !response.isWritable(); },
        send(event) { return enqueue(formatSseEvent(event, options)); },
        event(name, data, metadata = {}) { return channel.send({ ...metadata, event: name, data }); },
        comment(value = 'heartbeat') { return enqueue(formatSseEvent({ comment: value }, options)); },
        retry(milliseconds) { return enqueue(formatSseEvent({ retry: milliseconds }, options)); },
        flush() { response.flush(); return tail; },
        async drain() { await tail; return channel; },
        async untilClosed() {
            if (channel.closed || options.signal?.aborted) return channel;
            await new Promise((resolve) => {
                const raw = response.raw;
                const done = () => {
                    raw?.off?.('close', done);
                    raw?.off?.('finish', done);
                    options.signal?.removeEventListener?.('abort', done);
                    resolve();
                };
                raw?.once?.('close', done);
                raw?.once?.('finish', done);
                options.signal?.addEventListener?.('abort', done, { once: true });
            });
            return channel;
        },
        close() { closed = true; return channel; },
    };

    return channel;
}

const VIEW_USER_SECRETISH =
    /password|passwd|pwd|secret|token|remember|api_token|hash|pepper|key|mfa|totp|recovery|security_stamp/i;

function authViewId(user) {
    if (!user || typeof user !== "object") return null;

    if (typeof user.getAuthIdentifier === "function") {
        try {
            const id = user.getAuthIdentifier();
            return id == null ? null : String(id);
        } catch {
            return null;
        }
    }

    const id = user.id ?? user._id ?? user.user_id ?? null;
    return id == null ? null : String(id);
}

function sanitizeViewUser(user) {
    if (!user || typeof user !== "object") return null;

    if (typeof user.toAuthJSON === "function") {
        try {
            return user.toAuthJSON();
        } catch {
            // Fall through to defensive sanitizer.
        }
    }

    const out = Object.create(null);

    for (const [key, value] of Object.entries(user)) {
        if (VIEW_USER_SECRETISH.test(key)) continue;
        if (typeof value === "function" || typeof value === "symbol") continue;
        if (value === undefined) continue;

        if (key === "_id" || key === "id") {
            out.id = value == null ? null : String(value);
            continue;
        }

        out[key] = value;
    }

    if (out.id == null) {
        const id = authViewId(user);
        if (id != null) out.id = id;
    }

    return out;
}

function serializeCookie(name, value, options = {}) {
  const enc = options.encode || encodeURIComponent;
  let out = `${name}=${enc(String(value ?? ''))}`;
  if (options.maxAge != null) out += `; Max-Age=${Math.trunc(Number(options.maxAge) || 0)}`;
  if (options.domain) out += `; Domain=${options.domain}`;
  out += `; Path=${options.path || '/'}`;
  if (options.expires) out += `; Expires=${new Date(options.expires).toUTCString()}`;
  if (options.httpOnly !== false) out += '; HttpOnly';
  if (options.secure) out += '; Secure';
  if (options.sameSite) out += `; SameSite=${options.sameSite}`;
  if (options.priority) out += `; Priority=${options.priority}`;
  return out;
}

function settleFromRaw(raw, finished) {
  const res = raw[RN_RES];
  const req = raw[RN_REQ];

  // Prevent double settlement and detach the transport from pooled wrappers.
  raw[RN_RES] = null;
  raw[RN_REQ] = null;
  raw.removeListener("finish", finishFromRaw);
  raw.removeListener("close", closeFromRaw);

  if (!res) {
    if (finished && req) Request.release(req);
    else req?._markAborted?.(clientAbortError(raw));
    return;
  }

  res._settleTransport(raw, req, finished);
}

function finishFromRaw() {
  settleFromRaw(this, true);
}

function closeFromRaw() {
  // A close without finish is a premature client/socket disconnect. Never put
  // those wrappers back into the pool while user code may still be awaiting I/O.
  settleFromRaw(this, this.writableFinished === true);
}


export class Response {
    constructor(res, app, req) {
        this.raw = null;
        this.app = null;
        this.req = null;
        this.headersSent = false;
        this.locals = Object.create(null);
        this._lease = 0;
        this._pendingAsync = 0;
        this._transportSettled = false;
        this._transportFinished = false;
        this._aborted = false;
        this._released = false;
        this._requestForRelease = null;
        this._lastStatusCode = 200;
        this._lastStatusMessage = undefined;
        this._reset(res, app, req);
    }

    // Express-like compatibility: allow `res.statusCode = 404` (Router/Kernel use this)
    get statusCode() {
        return this.raw?.statusCode ?? this._lastStatusCode ?? 200;
    }

    set statusCode(code) {
        const normalized = Number(code);
        if (Number.isFinite(normalized)) this._lastStatusCode = Math.trunc(normalized);
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.writableEnded || raw.headersSent) return;
        raw.statusCode = code;
    }

    get statusMessage() {
        return this.raw?.statusMessage ?? this._lastStatusMessage;
    }

    set statusMessage(msg) {
        this._lastStatusMessage = msg;
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.writableEnded || raw.headersSent) return;
        raw.statusMessage = msg;
    }

    isAborted() {
        return this._aborted === true || this.req?.aborted === true;
    }

    isWritable() {
        const raw = this.raw;
        return !!raw && !this._released && !this._aborted && !raw.destroyed && !raw.closed && !raw.writableEnded;
    }

    canSetHeaders() {
        const raw = this.raw;
        return this.isWritable() && !raw.headersSent;
    }

    /**
     * Keep the wrapper lease alive until an async handler/middleware promise settles.
     * Router and Kernel call this internally; applications may use waitUntil() for
     * callback bridges that outlive the immediate handler frame.
     */
    _beginAsync() {
        if (this._released) return () => {};

        const lease = this._lease;
        this._pendingAsync++;
        let settled = false;

        return () => {
            if (settled) return;
            settled = true;
            if (this._lease !== lease) return;
            if (this._pendingAsync > 0) this._pendingAsync--;
            this._maybeRelease();
        };
    }

    _trackAsync(value) {
        if (!isThenable(value) || this._released) return value;
        const release = this._beginAsync();
        Promise.resolve(value).then(release, release);
        return value;
    }

    waitUntil(value) {
        return this._trackAsync(value);
    }

    _settleTransport(raw, req, finished) {
        if (this._transportSettled) return;

        this._transportSettled = true;
        this._transportFinished = finished === true;
        this._requestForRelease = req || this.req || null;
        this._lastStatusCode = raw?.statusCode ?? this._lastStatusCode;
        this._lastStatusMessage = raw?.statusMessage ?? this._lastStatusMessage;
        this.headersSent = !!(this.headersSent || raw?.headersSent || raw?.writableEnded || raw?.writableFinished);

        if (!this._transportFinished) {
            this._aborted = true;
            const reason = clientAbortError(raw);
            this.req?._markAborted?.(reason);
            req?._markAborted?.(reason);
        }

        this._maybeRelease();
    }

    _maybeRelease() {
        if (this._released || !this._transportSettled || this._pendingAsync > 0) return;

        // Prematurely closed responses are deliberately abandoned instead of pooled.
        // Callback-style work may still hold the wrapper even when no Promise was returned.
        if (this._aborted || !this._transportFinished) return;

        const req = this._requestForRelease || this.req;
        Response.release(this);
        if (req) Request.release(req);
    }



    /**
     * Set a header (Proxy to raw response)
     */
    header(key, value) {
        if (!this.canSetHeaders()) return this;
        this.raw.setHeader(key, value);
        return this;
    }

    // Express-like aliases
    set(field, value) {
        if (field && typeof field === "object") {
            for (const [k, v] of Object.entries(field)) this.header(k, v);
            return this;
        }
        return this.header(field, value);
    }

    get(field) {
        return this.raw?.getHeader?.(field);
    }

    append(field, value) {
        if (!this.canSetHeaders()) return this;
        const prev = this.raw.getHeader(field);
        if (prev === undefined) return this.header(field, value);

        const next = Array.isArray(prev) ? prev.concat(value) : [prev].concat(value);
        this.raw.setHeader(field, next);
        return this;
    }

    type(contentType) {
        if (!contentType) return this;
        // If they passed "json" / "html" etc, keep it simple: just set it
        return this.header("Content-Type", contentType);
    }

    location(url) {
        return this.header("Location", url);
    }

    sendStatus(code) {
        this.status(code);
        const msg = STATUS_CODES[code] || String(code);
        return this.send(msg);
    }

    created(data = null) {
        this.status(201);
        return data == null ? this.end() : this.json(data);
    }

    accepted(data = null) {
        this.status(202);
        return data == null ? this.end() : this.json(data);
    }

    noContent() {
        this.status(204);
        return this.end();
    }

    problem(error = {}, status = null) {
        const code = status || error.status || error.statusCode || 500;
        const body = typeof error.toProblem === 'function'
            ? error.toProblem({ instance: this.req?.url })
            : {
                type: error.type || 'about:blank',
                title: error.title || STATUS_CODES[code] || 'HTTP Error',
                status: code,
                detail: error.message || String(error),
              };
        this.status(code);
        this.type('application/problem+json; charset=utf-8');
        return this.end(JSON.stringify(body));
    }

    cacheControl(value) {
        if (value && typeof value === 'object') {
            const parts = [];
            for (const [key, raw] of Object.entries(value)) {
                if (raw === false || raw == null) continue;
                const name = key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
                parts.push(raw === true ? name : `${name}=${raw}`);
            }
            return this.header('Cache-Control', parts.join(', '));
        }
        return this.header('Cache-Control', String(value));
    }

    etag(value, weak = false) {
        if (!value) return this;
        const raw = String(value);
        const tag = raw.startsWith('"') || raw.startsWith('W/') ? raw : `${weak ? 'W/' : ''}"${raw}"`;
        return this.header('ETag', tag);
    }

    vary(field) {
        const current = this.raw?.getHeader?.('Vary');
        const list = String(current || '').split(',').map((x) => x.trim()).filter(Boolean);
        const fields = Array.isArray(field) ? field : String(field).split(',');
        for (const f of fields) {
            const v = String(f).trim();
            if (v && !list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
        }
        return this.header('Vary', list.join(', '));
    }

    cookie(name, value, options = {}) {
        return this.append('Set-Cookie', serializeCookie(name, value, options));
    }

    clearCookie(name, options = {}) {
        return this.cookie(name, '', { ...options, expires: new Date(0), maxAge: 0 });
    }

    /**
     * Write a response chunk through the RawNode Response abstraction.
     *
     * Session, compression, tracing, and other middleware may wrap this method
     * on the response instance. Native streaming APIs deliberately call this
     * method instead of writing directly to res.raw.
     */
    write(chunk, encoding, callback) {
        if (typeof encoding === 'function') {
            callback = encoding;
            encoding = undefined;
        }

        const raw = this.raw;
        if (!this.isWritable()) {
            const error = streamResponseError(
                'HTTP response is not writable.',
                this.isAborted() ? 'HTTP_CLIENT_ABORTED' : 'HTTP_RESPONSE_NOT_WRITABLE',
            );
            if (typeof callback === 'function') queueMicrotask(() => callback(error));
            return false;
        }

        this.headersSent = true;
        this._lastStatusCode = raw.statusCode ?? this._lastStatusCode;
        return raw.write(chunk, encoding, callback);
    }

    /** Flush HTTP headers without ending the response. */
    flushHeaders() {
        if (!this.isWritable()) return this;
        this.headersSent = true;
        this._lastStatusCode = this.raw?.statusCode ?? this._lastStatusCode;
        this.raw?.flushHeaders?.();
        return this;
    }

    /** Flush middleware/compression output when available. */
    flush() {
        if (!this.isWritable()) return this;
        if (typeof this.raw?.flush === 'function') this.raw.flush();
        else if (!this.raw?.headersSent) this.flushHeaders();
        return this;
    }

    /** Write one chunk and wait for transport backpressure when necessary. */
    async writeChunk(chunk, options = {}) {
        const prepared = prepareResponseStream(this, {
            ...options,
            end: false,
        }, {
            kind: 'chunk',
        });
        const pieces = splitStreamChunk(
            normalizeStreamChunk(chunk),
            prepared.chunkSize,
            prepared.encoding || 'utf8',
        );
        for (const piece of pieces) {
            await writeResponseStreamChunk(this, piece, prepared, prepared.state);
        }
        this.locals.__rnStream = streamSnapshot(prepared.state);
        return this;
    }

    /**
     * Stream any scalar chunk, Iterable, AsyncIterable, Promise, or source
     * factory through the RawNode response lifecycle.
     */
    async streamIterable(source, options = {}) {
        if (!this.isWritable()) return this;
        const prepared = prepareResponseStream(this, options, {
            kind: options?.kind || 'iterable',
        });
        const state = prepared.state;
        const method = String(this.req?.method || this.req?.raw?.method || '').toUpperCase();

        if (prepared.flushHeaders === true) this.flushHeaders();

        try {
            if (method !== 'HEAD') {
                let index = 0;
                for await (let chunk of iterateResponseSource(source, {
                    ...prepared,
                    response: this,
                })) {
                    throwIfStreamAborted(prepared.signal, 'iteration');
                    if (typeof prepared.map === 'function') {
                        chunk = await prepared.map(chunk, index, {
                            signal: prepared.signal,
                            req: this.req,
                            res: this,
                        });
                    }
                    const normalized = normalizeStreamChunk(chunk);
                    if (normalized !== null && normalized !== '') {
                        const pieces = splitStreamChunk(
                            normalized,
                            prepared.chunkSize,
                            prepared.encoding || 'utf8',
                        );
                        for (const piece of pieces) {
                            await writeResponseStreamChunk(this, piece, prepared, state);
                        }
                    }
                    index++;
                    if (prepared.yieldMicrotask) await Promise.resolve();
                }
            } else {
                disposeResponseStreamSource(source);
            }

            state.ended = prepared.end;
            this.locals.__rnStream = streamSnapshot(state);
            if (prepared.end) this.end();
            return this;
        } catch (error) {
            state.aborted = prepared.signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnStream = streamSnapshot(state);
            disposeResponseStreamSource(source, error);

            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        }
    }

    /**
     * Stream a Node Readable or any iterable source. This preserves the existing
     * res.stream() API while routing writes through middleware-aware Response
     * hooks instead of piping directly to the raw transport.
     */
    stream(readable, options = {}) {
        return this.streamIterable(readable, {
            ...options,
            kind: options?.kind || 'readable',
        });
    }

    /** Stream newline-delimited JSON without materializing the full document. */
    ndjson(records, options = {}) {
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const userMap = typeof supplied.map === 'function' ? supplied.map : null;
        delete supplied.map;

        if (supplied.cacheControl === undefined) supplied.cacheControl = 'no-store';
        if (supplied.headers === undefined) supplied.headers = {};
        if (supplied.headers['X-Content-Type-Options'] === undefined
            && supplied.headers['x-content-type-options'] === undefined) {
            supplied.headers['X-Content-Type-Options'] = 'nosniff';
        }

        return this.streamIterable(records, {
            ...supplied,
            kind: 'ndjson',
            type: supplied.type || 'application/x-ndjson; charset=utf-8',
            chunkSize: supplied.chunkSize || RESPONSE_STREAM_DEFAULT_CHUNK_SIZE,
            map: async (record, index, context) => {
                const value = userMap ? await userMap(record, index, context) : record;
                return safeJsonLine(value, supplied);
            },
        });
    }

    /** Aliases for ndjson(). */
    jsonLines(records, options = {}) {
        return this.ndjson(records, options);
    }

    streamJson(records, options = {}) {
        return this.ndjson(records, options);
    }

    /**
     * Send a standards-compliant Server-Sent Events response.
     *
     * The source may be an Iterable/AsyncIterable of events or a producer
     * function receiving a lifecycle-owned channel.
     */
    async sse(source, options = {}) {
        if (!this.isWritable()) return this;
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const headers = {
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
            ...(supplied.headers || {}),
        };
        const prepared = prepareResponseStream(this, {
            ...supplied,
            headers,
            type: supplied.type || 'text/event-stream; charset=utf-8',
            flushHeaders: true,
            end: supplied.end !== false,
        }, {
            kind: 'sse',
        });
        const state = prepared.state;
        const channel = createSseChannel(this, prepared, state);
        let heartbeat = null;
        let cleanup = null;

        if (this.req?.raw?.httpVersionMajor === 1 && this.getHeader('Connection') === undefined) {
            this.header('Connection', 'keep-alive');
        }
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        this.flushHeaders();

        const heartbeatMs = streamInteger(supplied.heartbeatMs, 15_000, 0, 24 * 60 * 60 * 1000);
        if (heartbeatMs > 0) {
            heartbeat = setInterval(() => {
                if (channel.closed) return;
                void channel.comment(supplied.heartbeatComment || 'heartbeat').catch(() => {});
            }, heartbeatMs);
            heartbeat.unref?.();
        }

        try {
            if (typeof source === 'function') {
                const produced = await source(channel);
                if (typeof produced === 'function') cleanup = produced;
                else if (produced && typeof produced.dispose === 'function') cleanup = () => produced.dispose();
                else if (produced && (
                    typeof produced[Symbol.asyncIterator] === 'function'
                    || typeof produced[Symbol.iterator] === 'function'
                )) {
                    for await (const event of produced) await channel.send(event);
                }
            } else {
                for await (const event of iterateResponseSource(source, {
                    ...prepared,
                    response: this,
                })) {
                    await channel.send(event);
                }
            }

            await channel.drain();
            channel.close();
            state.ended = prepared.end;
            this.locals.__rnStream = streamSnapshot(state, { protocol: 'sse' });
            if (prepared.end && this.isWritable()) this.end();
            return this;
        } catch (error) {
            state.aborted = prepared.signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnStream = streamSnapshot(state, { protocol: 'sse' });
            channel.close();

            if (state.aborted && supplied.ignoreClientAbort !== false) return this;
            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        } finally {
            if (heartbeat) clearInterval(heartbeat);
            heartbeat = null;
            try { await cleanup?.(); } catch {}
        }
    }

    async download(filePath, fileName = null, options = {}) {
        const stat = await fs.promises.stat(filePath);
        const name = fileName || path.basename(filePath);
        this.header('Content-Disposition', `attachment; filename="${String(name).replace(/"/g, '')}"`);
        this.header('Content-Length', String(stat.size));
        if (options.type) this.type(options.type);
        return this.stream(fs.createReadStream(filePath), { length: stat.size });
    }



    /**
     * Set the HTTP status code
     */
    status(code) {
        this.statusCode = code;
        return this; // Allow chaining like .status(404).json(...)
    }

    /**
     * Send a response (HTML, String, or Buffer)
     * 👇 THIS WAS MISSING
     */
    send(body) {
        // If it's an object/array, treat as JSON automatically
        if (typeof body === 'object' && !Buffer.isBuffer(body)) {
            return this.json(body);
        }

        // Default to HTML if content-type not already set
        if (!this.getHeader('Content-Type')) {
            this.header('Content-Type', 'text/html; charset=utf-8');
        }

        return this.end(body);
    }

    /**
     * Send a JSON response
     */
    json(data) {
        this.header('Content-Type', 'application/json');
        this.end(JSON.stringify(data));
        return this;
    }

    async _resolveViewAuthState() {
        const req = this.req;
        if (!req) return null;

        let context = req.authContext || null;
        if (!context) {
            try {
                const resolved = this.app?.resolve?.('auth.context');
                if (resolved && typeof resolved.snapshot === 'function') context = resolved;
            } catch {}
        }

        if (!context) {
            try {
                const manager = this.app?.resolve?.('auth');
                if (manager && typeof manager.context === 'function') {
                    context = manager.context({
                        req,
                        request: req,
                        res: this,
                        response: this,
                        session: req.session || null,
                    }, { create: true });
                }
            } catch (error) {
                if (req.route?._usesSession === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return null;
                throw error;
            }
        }

        if (!context || typeof context.snapshot !== 'function') return null;
        try {
            context.attach?.(req, this);
            return await context.snapshot({ safe: true, resolve: true });
        } catch (error) {
            // A route that explicitly opted out of Session may still render a
            // public document. It has no session-auth identity by design.
            if (req.route?._usesSession === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return null;
            throw error;
        }
    }

    async _buildViewDataAsync(data = {}) {
        const authState = await this._resolveViewAuthState();
        return this._buildViewData(data, authState);
    }

    _buildViewData(data = {}, authState = null) {
        const base = (data && typeof data === 'object' && !Array.isArray(data))
            ? data
            : Object.create(null);

        const rawUser = this.req.user || null;
        const user = authState?.user ?? sanitizeViewUser(rawUser);
        const authenticated = typeof authState?.check === 'boolean' ? authState.check : !!rawUser;
        const guard = authState?.guard || this.req.guard || null;
        const viaRemember = typeof authState?.viaRemember === 'boolean'
            ? authState.viaRemember
            : (typeof this.req.auth?.viaRemember === 'function' ? !!this.req.auth.viaRemember() : false);
        const id = authState?.id ?? authViewId(rawUser);

        const auth = Object.freeze({
            user,
            check: authenticated,
            guest: !authenticated,
            id,
            guard,
            viaRemember,
            resolved: authState?.resolved ?? !!this.req.authContext,
            contextId: authState?.contextId || null,
            tenantId: authState?.tenantId || null,
            teamId: authState?.teamId || null,
        });

        return {
            ...base,

            errors: this.req.session ? (this.req.session.flash("errors") || {}) : {},
            old: this.req.session ? (this.req.session.flash("old") || {}) : {},

            // Safe, globally available view user.
            user,

            // Laravel-like auth context for layouts, nav bars, components,
            // streamed Views, Universal Views, docs, Markdown, and Live views.
            auth,

            // Internal alias for framework/runtime use.
            __auth: auth,
        };
    }

    _applyHtmlResponseDefaults() {
        this.header("Content-Type", "text/html; charset=utf-8");

        // Back-compat: older RawNode views expected a permissive default CSP.
        // Production security middleware must be allowed to win, so never overwrite
        // an existing CSP / report-only CSP header.
        if (!this.getHeader("Content-Security-Policy") && !this.getHeader("Content-Security-Policy-Report-Only")) {
            this.header(
                "Content-Security-Policy",
                "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; " +
                "script-src * 'unsafe-inline' 'unsafe-eval'; " +
                "connect-src * 'unsafe-inline'; " +
                "img-src * data: blob: 'unsafe-inline'; " +
                "frame-src *; " +
                "style-src * 'unsafe-inline';"
            );
        }

        return this;
    }

    async markdown(viewName, data = {}, options = {}) {
        const view = this.app.resolve("view");
        const content = await view.markdown(viewName, await this._buildViewDataAsync(data), options);
        if (!this.isWritable()) return this;

        this.header("Content-Type", "text/markdown; charset=utf-8");
        this.end(content);
        return this;
    }

    async docs(viewName, data = {}, options = {}) {
        const view = this.app.resolve('view');
        const sharedData = await this._buildViewDataAsync(data);
        const requestInfo = detectSdspaRequest(this.req);
        let html = await view.renderDocs(viewName, sharedData, options);

        if (!this.isWritable()) return this;

        const manager = resolveCanonicalSdspa(this.app);
        if (manager && options.sdspa !== false) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'docs',
                options: sdspaRenderOptions(this.req, this, sharedData, { ...options, sdspa: true }, viewName),
            });
        } else if (requestInfo.enabled) {
            const source = String(html || '');
            const match = (pattern, fallback = '') => {
                const result = source.match(pattern);
                return result?.[1] ? String(result[1]).trim() : fallback;
            };
            const meta = {
                target: options.sdspaTarget || '#app',
                layoutTarget: options.sdspaLayoutTarget || '#rn-docs-layout',
                layout: match(/data-rn-layout-key=["']([^"']+)["']/i)
                    || match(/data-rn-layout=["']([^"']+)["']/i)
                    || String(options.sdspaLayoutKey || 'rawnode.docs.vuexy.vertical'),
                morph: options.morph === true,
                preserveScroll: options.preserveScroll !== false,
                titleStrategy: options.titleStrategy || 'server',
                title: match(/<title[^>]*>([\s\S]*?)<\/title>/i),
                regions: Array.isArray(options.sdspaRegions) ? options.sdspaRegions : ['#layout-menu'],

                // pageModules: Array.isArray(options.pageModules)
                //     ? options.pageModules
                //     : match(/data-rn-page-modules=["']([^"']+)["']/i, 'docs').split(',').map((entry) => entry.trim()).filter(Boolean),
                    pageModules: Array.isArray(options.pageModules)
                    ? options.pageModules
                    : match(/data-rn-page-modules=["']([^"']+)["']/i, '').split(',').map((entry) => entry.trim()).filter(Boolean),


                build: String(options.sdspaBuild || sharedData?.docsShellBuild || match(/data-rn-docs-shell-build=["']([^"']+)["']/i) || process.env.DOCS_SHELL_BUILD || '').trim(),
                trace: String(this.req?.id || this.req?.requestId || this.req?.context?.requestId || '').trim(),
                url: this.req?.url || null,
                accepted: true,
            };
            setSdspaHeaders(this, meta);
            this.header('Cache-Control', 'private, no-store, max-age=0');
            html = toSdspaPayload(html, { meta });
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }





   


    /**
     * Render and send a RawNode Universal View through the canonical HTTP
     * response lifecycle.
     *
     * RawNode View remains transport-independent and returns a structured
     * Universal View result. RawNode Routes owns the HTTP adaptation: request
     * view data, cancellation, CSP nonce propagation, protocol headers, SDSPA
     * conversion, HTML defaults, and response finalization.
     */
    /**
     * Render and stream an ordinary RawNode View through the native HTTP
     * response lifecycle.
     *
     * RawView.stream() currently performs a complete render before emitting
     * bounded chunks. This method adds request-aware data, middleware-aware
     * writes, cancellation, backpressure, HTML defaults, and deterministic
     * response finalization without changing the View engine contract.
     */
    async streamView(viewName, data = {}, options = {}) {
        if (!this.isWritable()) return this;

        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const signal = streamSignal(this.req, supplied);
        const shouldEnd = supplied.end !== false;
        const renderOptions = viewStreamOptions({
            ...supplied,
            signal,
        });
        const prepared = prepareResponseStream(this, {
            ...supplied,
            signal,
            end: false,
        }, {
            kind: 'view',
            type: 'text/html; charset=utf-8',
        });
        const state = prepared.state;

        // SDSPA transforms a complete document and owns page navigation. Preserve
        // its canonical semantics instead of emitting an untransformed partial
        // document. Callers may opt out explicitly with { sdspa: false }.
        if (supplied.sdspa !== false && shouldUseCanonicalSdspa(this.req, this, supplied)) {
            this.locals.__rnViewStream = Object.freeze({
                view: String(viewName),
                mode: 'render-fallback',
                reason: 'sdspa',
            });
            return await this.render(viewName, data, renderOptions);
        }

        const view = resolveResponseService(this.app, 'view');
        if (!view || typeof view.stream !== 'function') {
            throw streamResponseError(
                'RawNode View streaming is unavailable. Register ViewServiceProvider before calling res.streamView().',
                'HTTP_STREAM_VIEW_UNAVAILABLE',
                { viewName: String(viewName) },
            );
        }

        const sharedData = await this._buildViewDataAsync(data);
        const writer = responseStreamWriter(this, prepared, state);

        // Response-level headers are applied before the View starts. Existing
        // security middleware remains authoritative because _applyHtmlResponseDefaults()
        // never replaces a pre-existing CSP.
        this._applyHtmlResponseDefaults();
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        if (prepared.flushHeaders === true) this.flushHeaders();

        try {
            await view.stream(viewName, sharedData, writer, {
                chunkSize: prepared.chunkSize,
                drainTimeoutMs: prepared.drainTimeoutMs,
                end: false,
                render: renderOptions,
                signal,
                yieldMicrotask: prepared.yieldMicrotask,
            });

            throwIfStreamAborted(signal, 'view delivery');
            state.ended = shouldEnd;
            this.locals.__rnViewStream = streamSnapshot(state, {
                view: String(viewName),
                mode: 'buffered-view-chunks',
            });
            this.locals.__rnStream = this.locals.__rnViewStream;
            if (shouldEnd) this.end();
            return this;
        } catch (error) {
            state.aborted = signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnViewStream = streamSnapshot(state, {
                view: String(viewName),
                mode: 'buffered-view-chunks',
            });
            this.locals.__rnStream = this.locals.__rnViewStream;

            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        }
    }

    /** Alias emphasizing the transport operation. */
    renderStream(viewName, data = {}, options = {}) {
        return this.streamView(viewName, data, options);
    }

    async renderUniversal(viewName, data = {}, renderOptions = {}) {
        if (!this.isWritable()) return this;

        const sharedData = await this._buildViewDataAsync(data);
        const options = prepareUniversalViewOptions(
            this.req,
            this,
            renderOptions,
        );
        const renderer = resolveUniversalViewRenderer(this.app);
        const result = await renderer.render(
            viewName,
            sharedData,
            options,
        );

        if (!this.isWritable()) return this;

        return await this._sendUniversalViewResult(result, {
            viewName,
            data: sharedData,
            renderOptions: options,
            rendererSource: renderer.source,
        });
    }

    /**
     * Send a pre-rendered RawNode Universal View result through RawNode HTTP.
     *
     * Most controllers should call renderUniversal(). This lower-level native
     * method is useful for cached results, decorators, tests, and pipelines that
     * intentionally render before selecting the transport.
     */
    async sendUniversalView(result, options = {}) {
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? options
            : {};
        const {
            viewName = supplied.view || null,
            data = Object.create(null),
            renderOptions = null,
            rendererSource = 'pre-rendered',
            ...responseOptions
        } = supplied;

        return await this._sendUniversalViewResult(result, {
            viewName,
            data,
            renderOptions: renderOptions && typeof renderOptions === 'object'
                ? renderOptions
                : responseOptions,
            rendererSource,
        });
    }

    /** Alias for sendUniversalView(). */
    sendUniversal(result, options = {}) {
        return this.sendUniversalView(result, options);
    }

    async _sendUniversalViewResult(result, context = {}) {
        if (!this.isWritable()) return this;

        const descriptorView = result?.descriptor?.view || null;
        const viewName = context.viewName || descriptorView || null;
        const universal = normalizeUniversalViewResult(result, viewName);
        const sharedData = context.data
            && typeof context.data === 'object'
            && !Array.isArray(context.data)
                ? context.data
                : Object.create(null);
        const renderOptions = context.renderOptions
            && typeof context.renderOptions === 'object'
            && !Array.isArray(context.renderOptions)
                ? context.renderOptions
                : {};
        const rendererSource = context.rendererSource || 'pre-rendered';

        this.locals.__rnUniversalView = universalResponseSnapshot(
            universal,
            viewName,
            rendererSource,
        );

        let html = universal.html;
        const requestInfo = detectSdspaRequest(this.req);
        const manager = resolveCanonicalSdspa(this.app);
        const sdspaOptions = universalSdspaOptions(renderOptions, universal);

        if (manager && shouldUseCanonicalSdspa(this.req, this, sdspaOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'universal-view',
                options: sdspaRenderOptions(
                    this.req,
                    this,
                    sharedData,
                    sdspaOptions,
                    viewName,
                ),
                universal,
                universalResult: universal,
            });
        } else if (requestInfo.enabled) {
            html = toSdspaPayload(html);
            appendSdspaVary(this);
        }

        if (!this.isWritable()) return this;
        if (typeof html !== 'string') {
            throw universalViewResponseError(
                'Universal View HTTP output must remain an HTML string after response transformation.',
                'HTTP_UNIVERSAL_VIEW_OUTPUT_INVALID',
                {
                    viewName,
                    receivedType: typeof html,
                },
            );
        }

        // The final body may have been transformed by SDSPA. Never retain a
        // stale length computed before transformation, and never trust transport
        // ownership headers carried by a rendering result.
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        applyUniversalViewHeaders(this, universal.headers);

        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }

        async render(viewName, data = {}, renderOptions = {}) {
        const view = this.app.resolve("view");
        const sharedData = await this._buildViewDataAsync(data);

        // Detect serverSpa navigation request:
        // createRouter() sends ?__raw_spa_mode=1 and header X-RawPress-SPA: 1
        const spaMode = detectSdspaRequest(this.req).enabled;

        // Enable SSR+hydrate injection with either:
        // - config keys: reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const normalizeCompiler = (raw) => {
            const s = String(raw || "").trim();
            if (s === "legacy") return "legacy";
            if (s.startsWith("ir")) return "ir"; // normalize: ir-dom, ir-ssr, etc -> ir
            return "ir";
        };

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        const _toSpaPayload = (html) => {
            const lower = html.toLowerCase();

            const extractInner = (tag) => {
                const open = lower.indexOf("<" + tag);
                if (open === -1) return null;
                const openEnd = lower.indexOf(">", open);
                if (openEnd === -1) return null;

                const close = lower.lastIndexOf("</" + tag + ">");
                if (close === -1 || close < openEnd) return null;

                return html.slice(openEnd + 1, close);
            };

            const headInner = extractInner("head") ?? "";
            const bodyInner = extractInner("body") ?? html;

            return toSdspaPayload(html);
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = (isoObj.bootModuleUrl === false) ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = (isoObj.autoBoot !== false) && !spaMode;
            const compiler = normalizeCompiler(isoObj.compiler || isoObj.viewCompiler || "ir");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;
            html = await view.render(viewName, sharedData, { compiler, hydrate: true });
            if (!this.isWritable()) return this;

            const payloadCtx =
                (sharedData && typeof sharedData === "object" && !Array.isArray(sharedData))
                    ? { ...sharedData, __rn: rnMeta }
                    : { value: sharedData, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && bootModuleUrl && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            if (!spaMode && isoObj.preload !== false) {
                const preload = (href) => `<link rel="modulepreload" href="${_escapeAttr(href)}">`;
                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const lower = html.toLowerCase();
                const headClose = lower.lastIndexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }

        } else {
            html = await view.render(viewName, sharedData);
            if (!this.isWritable()) return this;

        }

        if (!this.isWritable()) return this;

        const manager = resolveCanonicalSdspa(this.app);
        if (manager && shouldUseCanonicalSdspa(this.req, this, renderOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'view',
                options: sdspaRenderOptions(this.req, this, sharedData, renderOptions, viewName),
            });
        } else if (spaMode) {
            html = _toSpaPayload(html);
            appendSdspaVary(this);
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }


        async renderOLD(viewName, data = {}) {
        const view = this.app.resolve("view");
        const sharedData = await this._buildViewDataAsync(data);

        // Detect serverSpa navigation request:
        // createRouter() sends ?__raw_spa_mode=1 and header X-RawPress-SPA: 1
        const spaMode = detectSdspaRequest(this.req).enabled;

        // Enable SSR+hydrate injection with either:
        // - config keys: reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const normalizeCompiler = (raw) => {
            const s = String(raw || "").trim();
            if (s === "legacy") return "legacy";
            if (s.startsWith("ir")) return "ir"; // normalize: ir-dom, ir-ssr, etc -> ir
            return "ir";
        };

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        const _toSpaPayload = (html) => {
            const lower = html.toLowerCase();

            const extractInner = (tag) => {
                const open = lower.indexOf("<" + tag);
                if (open === -1) return null;
                const openEnd = lower.indexOf(">", open);
                if (openEnd === -1) return null;

                const close = lower.lastIndexOf("</" + tag + ">");
                if (close === -1 || close < openEnd) return null;

                return html.slice(openEnd + 1, close);
            };

            const headInner = extractInner("head") ?? "";
            const bodyInner = extractInner("body") ?? html;

            return toSdspaPayload(html);
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = (isoObj.bootModuleUrl === false) ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = (isoObj.autoBoot !== false) && !spaMode;
            const compiler = normalizeCompiler(isoObj.compiler || isoObj.viewCompiler || "ir");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;
            html = await view.render(viewName, sharedData, { compiler, hydrate: true });
            if (!this.isWritable()) return this;

            const payloadCtx =
                (sharedData && typeof sharedData === "object" && !Array.isArray(sharedData))
                    ? { ...sharedData, __rn: rnMeta }
                    : { value: sharedData, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && bootModuleUrl && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            if (!spaMode && isoObj.preload !== false) {
                const preload = (href) => `<link rel="modulepreload" href="${_escapeAttr(href)}">`;
                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const lower = html.toLowerCase();
                const headClose = lower.lastIndexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }

            if (spaMode) {
                html = _toSpaPayload(html);
                appendSdspaVary(this);
            }
        } else {
            html = await view.render(viewName, sharedData);
            if (!this.isWritable()) return this;

            if (spaMode) {
                html = _toSpaPayload(html);
                appendSdspaVary(this);
            }
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }

   
  
   

    /**
     * Redirect to a new URL
     */
    redirect(url) {
        this.status(302);
        this.header('Location', url);
        this.end(); 
        return this;
    }

    /**
     * Wrapper for the raw end() method.
     * This allows middleware (like Session) to "hook" into the response 
     * before it's actually sent to the client.
     */
    end(content, encoding) {
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.closed || raw.writableEnded) {
            return this;
        }
        this.headersSent = true;
        this._lastStatusCode = raw.statusCode ?? this._lastStatusCode;

        // Calls the native Node.js end(), OR the monkey-patched version
        // if SessionMiddleware has overwritten it.
        return raw.end(content, encoding);
    }

    /**
     * Proxy 'writeHead'
     */
    writeHead(statusCode, headers) {
        if (!this.canSetHeaders()) return this;
        this._lastStatusCode = Number(statusCode) || this._lastStatusCode;
        return this.raw.writeHead(statusCode, headers);
    }
    
    /**
     * Proxy 'getHeader'
     */
    getHeader(name) {
        return this.raw?.getHeader?.(name);
    }

    /**
     * Proxy 'setHeader'
     */
    setHeader(name, value) {
        if (!this.canSetHeaders()) return this;
        this.raw.setHeader(name, value);
        return this;
    }


  static macro(name, fn) {
    if (!name || typeof fn !== 'function') throw new Error('Response.macro(name, fn) requires a function');
    const key = String(name);
    RES_MACROS.set(key, fn);
    Object.defineProperty(this.prototype, key, {
      configurable: true,
      writable: true,
      value: function responseMacro(...args) {
        return fn.apply(this, args);
      },
    });
    return this;
  }

  static hasMacro(name) {
    return RES_MACROS.has(String(name));
  }

  static flushMacros() {
    for (const key of RES_MACROS.keys()) delete this.prototype[key];
    RES_MACROS.clear();
    return this;
  }

      _reset(rawRes, app, req) {
    clearTransportOverrides(this);
    this._lease = (this._lease || 0) + 1;
    this.raw = rawRes;
    this.app = app;
    this.req = req;
    this.headersSent = false;
    this.locals = Object.create(null);
    this._pendingAsync = 0;
    this._transportSettled = false;
    this._transportFinished = false;
    this._aborted = false;
    this._released = false;
    this._requestForRelease = req || null;
    this._lastStatusCode = rawRes?.statusCode ?? 200;
    this._lastStatusMessage = rawRes?.statusMessage;
    return this;
  }

  static capture(rawRes, app, req) {
    const pooled = RES_POOL.pop();
    const res = pooled ? pooled._reset(rawRes, app, req) : new Response(rawRes, app, req);

    // Release only after transport completion AND all tracked async work settles.
    // Premature close is never pooled because callback-style work may still retain it.
    rawRes[RN_RES] = res;
    rawRes[RN_REQ] = req;
    rawRes.on("finish", finishFromRaw);
    rawRes.on("close", closeFromRaw);

    return res;
  }

  static release(res) {
    if (!res || res._released) return;
    res._released = true;
    clearTransportOverrides(res);
    res.raw = null;
    res.app = null;
    res.req = null;
    res.headersSent = true;
    res.locals = null;
    res._pendingAsync = 0;
    res._transportSettled = true;
    res._transportFinished = true;
    res._requestForRelease = null;

    if (RES_POOL.length < RES_POOL_MAX) RES_POOL.push(res);
  }

}
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

// src/http/Response.js

import { Request } from "./Request.js";
import { STATUS_CODES } from "node:http";
import fs from "node:fs";
import path from "node:path";
import {
    appendSdspaVary,
    detectSdspaRequest,
    setSdspaHeaders,
    toSdspaPayload,
} from "./sdspa/SdspaProtocol.js";

const RES_POOL_MAX = 8192;
const RES_POOL = [];

const RN_REQ = "__rn_req";
const RN_RES = "__rn_res";
const RES_MACROS = new Map();
const RESETTABLE_TRANSPORT_METHODS = Object.freeze(["end", "write", "writeHead", "flushHeaders", "flush"]);

function isThenable(value) {
    return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}

function clientAbortError(raw) {
    const error = new Error("Client disconnected before the response completed");
    error.name = "ClientAbortError";
    error.code = "HTTP_CLIENT_ABORTED";
    error.status = 499;
    error.expose = false;
    error.remoteAddress = raw?.socket?.remoteAddress || null;
    return error;
}

function clearTransportOverrides(res) {
    for (const key of RESETTABLE_TRANSPORT_METHODS) {
        if (Object.prototype.hasOwnProperty.call(res, key)) {
            try { delete res[key]; } catch {}
        }
    }
}

function resolveCanonicalSdspa(app) {
    for (const key of ['sdspa.manager', 'sdspa']) {
        try {
            const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
            if (value && typeof value.transformRenderedDocument === 'function') return value;
        } catch {}
    }
    return null;
}

function routeRecordOf(req, res) {
    return req?.route || req?.raw?.route || res?.locals?.__rnRoute || null;
}

function sdspaRenderOptions(req, res, sharedData, explicit = {}, viewName = null) {
    const route = routeRecordOf(req, res);
    const meta = route?.meta && typeof route.meta === 'object' ? route.meta : {};
    const routeOptions = route?._sdspaOptions && typeof route._sdspaOptions === 'object'
        ? route._sdspaOptions
        : {};
    const embedded = sharedData?.__rnSdspaOptions && typeof sharedData.__rnSdspaOptions === 'object'
        ? sharedData.__rnSdspaOptions
        : (sharedData?.sdspaOptions && typeof sharedData.sdspaOptions === 'object' ? sharedData.sdspaOptions : {});
    const supplied = explicit && typeof explicit === 'object' ? explicit : {};
    const first = (...values) => values.find((value) => value !== undefined && value !== null);
    return {
        ...routeOptions,
        ...embedded,
        ...supplied,
        name: first(supplied.name, embedded.name, routeOptions.name, route?.name),
        view: first(supplied.view, embedded.view, routeOptions.view, viewName),
        pageId: first(supplied.pageId, embedded.pageId, routeOptions.pageId, meta.sdspaPage),
        application: first(supplied.application, supplied.appId, embedded.application, routeOptions.application, meta.sdspaApplication),
        shell: first(supplied.shell, embedded.shell, routeOptions.shell, meta.sdspaShell),
        description: first(supplied.description, embedded.description, routeOptions.description),
        authorize: first(supplied.authorize, embedded.authorize, routeOptions.authorize),
        props: first(supplied.props, embedded.props, routeOptions.props),
        layoutData: first(supplied.layoutData, embedded.layoutData, routeOptions.layoutData),
        menu: first(supplied.menu, embedded.menu, routeOptions.menu),
        pageDefinition: first(supplied.pageDefinition, embedded.pageDefinition, routeOptions.pageDefinition),
        requestOverrides: first(supplied.requestOverrides, embedded.requestOverrides, routeOptions.requestOverrides),
        target: first(supplied.target, supplied.sdspaTarget, embedded.target, routeOptions.target, meta.sdspaTarget),
        layoutTarget: first(supplied.layoutTarget, supplied.sdspaLayoutTarget, embedded.layoutTarget, routeOptions.layoutTarget, meta.sdspaLayoutTarget),
        layout: first(supplied.layout, supplied.sdspaLayout, embedded.layout, routeOptions.layout, meta.sdspaLayout),
        layoutVersion: first(supplied.layoutVersion, supplied.sdspaLayoutVersion, embedded.layoutVersion, routeOptions.layoutVersion, meta.sdspaLayoutVersion),
        layoutKey: first(supplied.layoutKey, supplied.layoutCompatibilityKey, supplied.sdspaLayoutKey, embedded.layoutKey, routeOptions.layoutKey, meta.sdspaLayoutKey),
        assets: first(supplied.assets, supplied.pageAssets, embedded.assets, routeOptions.assets, meta.sdspaAssets),
        modules: first(supplied.modules, supplied.pageModules, embedded.modules, routeOptions.modules, meta.sdspaModules),
        regions: first(supplied.regions, supplied.sdspaRegions, embedded.regions, routeOptions.regions, meta.sdspaRegions),
        buildId: first(supplied.buildId, supplied.build, supplied.sdspaBuild, embedded.buildId, routeOptions.buildId, meta.sdspaBuild),
        importMapBuildId: first(supplied.importMapBuildId, supplied.sdspaImportMapBuild, embedded.importMapBuildId, routeOptions.importMapBuildId, meta.sdspaImportMapBuild),
        importMapHash: first(supplied.importMapHash, supplied.sdspaImportMapHash, embedded.importMapHash, routeOptions.importMapHash, meta.sdspaImportMapHash),
        title: first(supplied.title, embedded.title, routeOptions.title),
        head: first(supplied.head, embedded.head, routeOptions.head),
        state: first(supplied.state, embedded.state, routeOptions.state),
        cache: first(supplied.cache, embedded.cache, routeOptions.cache),
        prefetch: first(supplied.prefetch, embedded.prefetch, routeOptions.prefetch),
        hydration: first(supplied.hydration, embedded.hydration, routeOptions.hydration),
        transition: first(supplied.transition, embedded.transition, routeOptions.transition),
        morph: first(supplied.morph, embedded.morph, routeOptions.morph),
        preserveScroll: first(supplied.preserveScroll, embedded.preserveScroll, routeOptions.preserveScroll),
        titleStrategy: first(supplied.titleStrategy, embedded.titleStrategy, routeOptions.titleStrategy),
        status: first(supplied.status, embedded.status, routeOptions.status, res?.statusCode),
        metadata: {
            ...(meta || {}),
            ...(routeOptions.metadata || routeOptions.meta || {}),
            ...(embedded.metadata || embedded.meta || {}),
            ...(supplied.metadata || supplied.meta || {}),
        },
    };
}

function shouldUseCanonicalSdspa(req, res, options = {}) {
    if (options.sdspa === false) return false;
    if (res?.locals?.__rnSdspaPage) return true;
    if (options.sdspa === true || options.serverSpa === true || options.liveSpa === true) return true;
    if (routeRecordOf(req, res)?.meta?.sdspa === true) return true;
    return detectSdspaRequest(req).enabled;
}

async function prepareCanonicalSdspaView(app, req, res, sharedData, explicit, viewName, integration) {
    const manager = resolveCanonicalSdspa(app);
    const options = sdspaRenderOptions(req, res, sharedData, explicit, viewName);

    if (!manager || !shouldUseCanonicalSdspa(req, res, options)) {
        return {
            manager,
            options,
            data: sharedData,
            effective: null,
            context: null,
        };
    }

    const route = routeRecordOf(req, res);
    const prepared = await manager.experience?.prepareView?.({
        req,
        res,
        route,
        routePath: route?.path || req?.url || '/',
        source: viewName,
        view: viewName,
        data: sharedData,
        options,
        integration,
    });

    if (!prepared) {
        return {
            manager,
            options,
            data: sharedData,
            effective: null,
            context: null,
        };
    }

    return {
        manager,
        options: prepared.options || options,
        data: prepared.data || sharedData,
        effective: prepared.effective || null,
        context: prepared.context || null,
    };
}

function looksLikeFullHtmlDocument(value) {
    return /(?:<!doctype\s+html\b|<html(?:\s|>))/i.test(String(value || ''));
}

async function renderViewWithSdspaShell(view, viewName, data, renderOptions, sdspaOptions, req) {
    let html = await view.render(viewName, data, renderOptions);
    const layout = sdspaOptions?.layout;

    if (
        !layout
        || layout === false
        || String(layout) === String(viewName)
        || looksLikeFullHtmlDocument(html)
    ) {
        return html;
    }

    const page = {
        id: sdspaOptions.pageId || sdspaOptions.name || String(viewName),
        title: sdspaOptions.title || data?.title || null,
        description: sdspaOptions.description || data?.description || null,
        url: req?.url || null,
        target: sdspaOptions.target || '#app',
        layoutTarget: sdspaOptions.layoutTarget || '#rn-layout',
        layout: String(layout),
    };

    return await view.render(
        String(layout),
        {
            ...(data && typeof data === 'object' && !Array.isArray(data) ? data : {}),
            slot: html,
            $slot: html,
            page,
            $page: page,
            sdspa: sdspaOptions,
            $sdspa: sdspaOptions,
            __rnSdspaOptions: sdspaOptions,
            request: req,
        },
        renderOptions,
    );
}


const HTTP_HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const UNIVERSAL_VIEW_BODY_MANAGED_HEADERS = new Set([
    'connection',
    'content-encoding',
    'content-length',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);
const UNIVERSAL_VIEW_RENDER_ONLY_OPTIONS = Object.freeze([
    'autoBoot',
    'browserBoot',
    'browserEntry',
    'capabilities',
    'companions',
    'cspNonce',
    'descriptor',
    'domArtifact',
    'embed',
    'hydrate',
    'islands',
    'manifest',
    'nonce',
    'profile',
    'publicState',
    'publicStateKeys',
    'render',
    'resources',
    'rootClass',
    'rootSelector',
    'rootTag',
    'signal',
    'state',
    'wrapRoot',
]);
const UNIVERSAL_VIEW_MAX_HEADERS = 64;
const UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES = 256;
const UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES = 16 * 1024;
const UNIVERSAL_VIEW_MAX_HEADER_BYTES = 64 * 1024;

function hasOwn(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
}

function universalViewResponseError(message, code, details = null, cause = null) {
    const error = new TypeError(String(message));
    error.name = 'UniversalViewResponseError';
    error.code = String(code || 'HTTP_UNIVERSAL_VIEW_RESPONSE_ERROR');
    error.status = 500;
    error.statusCode = 500;
    error.expose = false;
    if (details && typeof details === 'object') error.details = details;
    if (cause) error.cause = cause;
    return error;
}

function resolveResponseService(app, key) {
    try {
        const value = app?.resolve?.(key);
        if (value !== undefined && value !== null) return value;
    } catch {}

    try {
        const value = app?.container?.resolve?.(key);
        if (value !== undefined && value !== null) return value;
    } catch {}

    return null;
}

function resolveUniversalViewRenderer(app) {
    const view = resolveResponseService(app, 'view');

    if (view && typeof view.renderUniversal === 'function') {
        return {
            source: 'view.renderUniversal',
            render: view.renderUniversal.bind(view),
        };
    }

    if (view?.universalView && typeof view.universalView.render === 'function') {
        return {
            source: 'view.universalView.render',
            render: view.universalView.render.bind(view.universalView),
        };
    }

    for (const key of ['view.universal', 'universal.view']) {
        const manager = resolveResponseService(app, key);
        if (manager && typeof manager.render === 'function') {
            return {
                source: `${key}.render`,
                render: manager.render.bind(manager),
            };
        }
    }

    throw universalViewResponseError(
        'RawNode Universal View is unavailable. Register the upgraded ViewServiceProvider before calling res.renderUniversal().',
        'HTTP_UNIVERSAL_VIEW_UNAVAILABLE',
    );
}

function normalizeUniversalViewResult(result, viewName = null) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw universalViewResponseError(
            'RawNode Universal View returned an invalid result object.',
            'HTTP_UNIVERSAL_VIEW_RESULT_INVALID',
            { viewName: viewName == null ? null : String(viewName) },
        );
    }

    if (typeof result.html !== 'string') {
        throw universalViewResponseError(
            'RawNode Universal View result.html must be a string.',
            'HTTP_UNIVERSAL_VIEW_HTML_INVALID',
            {
                viewName: viewName == null ? null : String(viewName),
                receivedType: typeof result.html,
            },
        );
    }

    if (
        result.headers !== undefined
        && result.headers !== null
        && (typeof result.headers !== 'object' || Array.isArray(result.headers))
    ) {
        throw universalViewResponseError(
            'RawNode Universal View result.headers must be an object when supplied.',
            'HTTP_UNIVERSAL_VIEW_HEADERS_INVALID',
            { viewName: viewName == null ? null : String(viewName) },
        );
    }

    return result;
}

function normalizeUniversalHeaderValue(name, value) {
    const values = Array.isArray(value) ? value : [value];
    const normalized = [];
    let bytes = 0;

    for (const entry of values) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry === 'function' || typeof entry === 'symbol') {
            throw universalViewResponseError(
                `Universal View response header '${name}' has an unsupported value.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_INVALID',
                { name, receivedType: typeof entry },
            );
        }

        const text = String(entry);
        if (/\r|\n/.test(text)) {
            throw universalViewResponseError(
                `Universal View response header '${name}' contains a line break.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_INVALID',
                { name },
            );
        }

        bytes += Buffer.byteLength(text);
        if (bytes > UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES) {
            throw universalViewResponseError(
                `Universal View response header '${name}' exceeds the byte limit.`,
                'HTTP_UNIVERSAL_VIEW_HEADER_VALUE_LIMIT',
                {
                    name,
                    bytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_VALUE_BYTES,
                },
            );
        }

        normalized.push(text);
    }

    if (!normalized.length) return null;
    return Array.isArray(value) ? normalized : normalized[0];
}

function applyUniversalViewHeaders(response, headers = {}) {
    const entries = Object.entries(headers || {});
    if (entries.length > UNIVERSAL_VIEW_MAX_HEADERS) {
        throw universalViewResponseError(
            'Universal View response headers exceed the configured count limit.',
            'HTTP_UNIVERSAL_VIEW_HEADER_COUNT_LIMIT',
            {
                count: entries.length,
                max: UNIVERSAL_VIEW_MAX_HEADERS,
            },
        );
    }

    let totalBytes = 0;

    for (const [rawName, rawValue] of entries) {
        const name = String(rawName || '').trim();
        const nameBytes = Buffer.byteLength(name);

        if (
            !name
            || !HTTP_HEADER_NAME.test(name)
            || nameBytes > UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES
        ) {
            throw universalViewResponseError(
                'Universal View produced an invalid HTTP header name.',
                'HTTP_UNIVERSAL_VIEW_HEADER_NAME_INVALID',
                {
                    name,
                    bytes: nameBytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_NAME_BYTES,
                },
            );
        }

        if (UNIVERSAL_VIEW_BODY_MANAGED_HEADERS.has(name.toLowerCase())) {
            continue;
        }

        const value = normalizeUniversalHeaderValue(name, rawValue);
        if (value === null) continue;

        const valueBytes = Array.isArray(value)
            ? value.reduce((sum, entry) => sum + Buffer.byteLength(entry), 0)
            : Buffer.byteLength(value);

        totalBytes += nameBytes + valueBytes;
        if (totalBytes > UNIVERSAL_VIEW_MAX_HEADER_BYTES) {
            throw universalViewResponseError(
                'Universal View response headers exceed the total byte limit.',
                'HTTP_UNIVERSAL_VIEW_HEADER_BYTES_LIMIT',
                {
                    bytes: totalBytes,
                    maxBytes: UNIVERSAL_VIEW_MAX_HEADER_BYTES,
                },
            );
        }

        // Security middleware, controller policy, and existing response headers
        // are authoritative. Universal View contributes only missing metadata.
        if (response.getHeader(name) !== undefined) continue;
        response.header(name, value);
    }

    return response;
}

function prepareUniversalViewOptions(req, res, input = {}) {
    const options = input && typeof input === 'object' && !Array.isArray(input)
        ? { ...input }
        : {};

    if (!hasOwn(options, 'signal') && req?.signal) {
        options.signal = req.signal;
    }

    if (!hasOwn(options, 'nonce') && !hasOwn(options, 'cspNonce')) {
        const nonce = res?.locals?.cspNonce
            ?? req?.cspNonce
            ?? req?.raw?.cspNonce
            ?? null;

        if (nonce !== null && nonce !== undefined && String(nonce).length) {
            options.nonce = String(nonce);
        }
    }

    return options;
}

function universalSdspaOptions(options = {}, result = {}) {
    const supplied = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};

    for (const key of UNIVERSAL_VIEW_RENDER_ONLY_OPTIONS) delete supplied[key];

    const descriptor = result?.descriptor && typeof result.descriptor === 'object'
        ? result.descriptor
        : {};
    const headers = result?.headers && typeof result.headers === 'object'
        ? result.headers
        : {};
    const existingMetadata = supplied.metadata && typeof supplied.metadata === 'object'
        ? supplied.metadata
        : (supplied.meta && typeof supplied.meta === 'object' ? supplied.meta : {});

    if (supplied.hydration === undefined) {
        supplied.hydration = {
            provider: 'rawnode-universal-view',
            enabled: descriptor?.hydration?.enabled === true
                || headers['x-rawnode-view-hydration'] === 'enabled',
            viewId: descriptor.id || null,
            buildId: descriptor.buildId || null,
            protocol: headers['x-rawnode-view-protocol'] || null,
            runtime: headers['x-rawnode-view-runtime'] || null,
            stateSha256: result?.state?.sha256 || null,
        };
    } else if (supplied.hydration && typeof supplied.hydration === 'object') {
        supplied.hydration = {
            provider: 'rawnode-universal-view',
            viewId: descriptor.id || null,
            buildId: descriptor.buildId || null,
            protocol: headers['x-rawnode-view-protocol'] || null,
            runtime: headers['x-rawnode-view-runtime'] || null,
            stateSha256: result?.state?.sha256 || null,
            ...supplied.hydration,
        };
    }

    supplied.metadata = {
        ...existingMetadata,
        universalView: {
            id: descriptor.id || null,
            view: descriptor.view || null,
            buildId: descriptor.buildId || null,
            hydration: descriptor?.hydration?.enabled === true,
            stateSha256: result?.state?.sha256 || null,
        },
    };
    delete supplied.meta;

    return supplied;
}

function universalResponseSnapshot(result, viewName, rendererSource) {
    const descriptor = result?.descriptor && typeof result.descriptor === 'object'
        ? result.descriptor
        : {};

    return {
        id: descriptor.id || null,
        view: descriptor.view || (viewName == null ? null : String(viewName)),
        buildId: descriptor.buildId || null,
        hydration: descriptor?.hydration?.enabled === true,
        stateSha256: result?.state?.sha256 || null,
        renderer: rendererSource || 'pre-rendered',
    };
}

const RESPONSE_STREAM_DEFAULT_CHUNK_SIZE = 64 * 1024;
const RESPONSE_STREAM_MAX_CHUNK_SIZE = 16 * 1024 * 1024;
const RESPONSE_STREAM_DEFAULT_MAX_EVENT_BYTES = 1024 * 1024;
const RESPONSE_STREAM_DEFAULT_MAX_RECORD_BYTES = 4 * 1024 * 1024;
const RESPONSE_STREAM_HEADER_COUNT_LIMIT = 64;
const RESPONSE_STREAM_HEADER_BYTES_LIMIT = 64 * 1024;
const RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT = 256;
const RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT = 16 * 1024;
const RESPONSE_STREAM_BODY_MANAGED_HEADERS = new Set([
    'connection',
    'content-encoding',
    'content-length',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
]);
const RESPONSE_STREAM_RESPONSE_ONLY_OPTIONS = new Set([
    'cacheControl',
    'chunkSize',
    'drainTimeoutMs',
    'encoding',
    'end',
    'flushHeaders',
    'headers',
    'heartbeatComment',
    'heartbeatMs',
    'ignoreClientAbort',
    'kind',
    'length',
    'map',
    'maxBytes',
    'maxChunks',
    'maxEventBytes',
    'maxRecordBytes',
    'onChunk',
    'replacer',
    'sdspa',
    'serialize',
    'status',
    'type',
    'yieldMicrotask',
]);

function streamResponseError(message, code, details = null, cause = null) {
    const error = new Error(String(message));
    error.name = 'ResponseStreamError';
    error.code = String(code || 'HTTP_RESPONSE_STREAM_ERROR');
    error.status = code === 'HTTP_CLIENT_ABORTED' ? 499 : 500;
    error.statusCode = error.status;
    error.expose = false;
    if (details && typeof details === 'object') error.details = details;
    if (cause) error.cause = cause;
    return error;
}

function streamInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= minimum && number <= maximum
        ? number
        : fallback;
}

function streamLimit(value, fallback = Infinity) {
    if (value === Infinity) return Infinity;
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    if (number <= 0) return Infinity;
    return Math.trunc(number);
}

function streamSignal(req, options = {}) {
    return options?.signal || req?.signal || null;
}

function throwIfStreamAborted(signal, phase = 'stream') {
    if (!signal?.aborted) return;
    if (signal.reason instanceof Error) throw signal.reason;
    throw streamResponseError(
        `HTTP response ${phase} was aborted.`,
        'HTTP_CLIENT_ABORTED',
        { phase, reason: signal.reason ?? null },
    );
}

function streamChunkBytes(chunk, encoding = 'utf8') {
    if (Buffer.isBuffer(chunk)) return chunk.length;
    if (chunk instanceof Uint8Array) return chunk.byteLength;
    return Buffer.byteLength(String(chunk ?? ''), encoding);
}

function normalizeStreamChunk(chunk) {
    if (chunk === undefined || chunk === null) return null;
    if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array || typeof chunk === 'string') return chunk;
    if (typeof chunk === 'number' || typeof chunk === 'bigint' || typeof chunk === 'boolean') return String(chunk);
    throw streamResponseError(
        'HTTP response stream chunks must be strings, Buffers, Uint8Arrays, or scalar values.',
        'HTTP_RESPONSE_STREAM_CHUNK_INVALID',
        { receivedType: typeof chunk },
    );
}

function splitStreamChunk(chunk, chunkSize, encoding = 'utf8') {
    if (!chunkSize || chunkSize === Infinity) return [chunk];
    if (Buffer.isBuffer(chunk)) {
        if (chunk.length <= chunkSize) return [chunk];
        const output = [];
        for (let offset = 0; offset < chunk.length; offset += chunkSize) {
            output.push(chunk.subarray(offset, Math.min(chunk.length, offset + chunkSize)));
        }
        return output;
    }
    if (chunk instanceof Uint8Array) {
        if (chunk.byteLength <= chunkSize) return [chunk];
        const output = [];
        for (let offset = 0; offset < chunk.byteLength; offset += chunkSize) {
            output.push(chunk.subarray(offset, Math.min(chunk.byteLength, offset + chunkSize)));
        }
        return output;
    }

    const text = String(chunk);
    if (Buffer.byteLength(text, encoding) <= chunkSize) return [text];

    // Slice through a Buffer so chunkSize remains a byte budget rather than a
    // UTF-16 code-unit approximation. StringDecoder is unnecessary here because
    // each Buffer slice is written as bytes and never decoded again.
    const bytes = Buffer.from(text, encoding);
    const output = [];
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        output.push(bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)));
    }
    return output;
}

function normalizeResponseStreamHeaderValue(name, value) {
    const values = Array.isArray(value) ? value : [value];
    const normalized = [];
    let bytes = 0;

    for (const entry of values) {
        if (entry === undefined || entry === null) continue;
        if (typeof entry === 'function' || typeof entry === 'symbol') {
            throw streamResponseError(
                `HTTP response stream header '${name}' has an unsupported value.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_INVALID',
                { name, receivedType: typeof entry },
            );
        }

        const text = String(entry);
        if (/\r|\n/.test(text)) {
            throw streamResponseError(
                `HTTP response stream header '${name}' contains a line break.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_INVALID',
                { name },
            );
        }

        bytes += Buffer.byteLength(text);
        if (bytes > RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT) {
            throw streamResponseError(
                `HTTP response stream header '${name}' exceeds the byte limit.`,
                'HTTP_RESPONSE_STREAM_HEADER_VALUE_LIMIT',
                {
                    name,
                    bytes,
                    maxBytes: RESPONSE_STREAM_HEADER_VALUE_BYTES_LIMIT,
                },
            );
        }

        normalized.push(text);
    }

    if (!normalized.length) return null;
    return Array.isArray(value) ? normalized : normalized[0];
}

function applyResponseStreamHeaders(response, headers = {}) {
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
        throw streamResponseError(
            'HTTP response stream headers must be an object.',
            'HTTP_RESPONSE_STREAM_HEADERS_INVALID',
        );
    }

    const entries = Object.entries(headers);
    if (entries.length > RESPONSE_STREAM_HEADER_COUNT_LIMIT) {
        throw streamResponseError(
            'HTTP response stream headers exceed the configured count limit.',
            'HTTP_RESPONSE_STREAM_HEADER_COUNT_LIMIT',
            { count: entries.length, max: RESPONSE_STREAM_HEADER_COUNT_LIMIT },
        );
    }

    let totalBytes = 0;
    for (const [rawName, rawValue] of entries) {
        const name = String(rawName || '').trim();
        const nameBytes = Buffer.byteLength(name);
        if (!name || !HTTP_HEADER_NAME.test(name) || nameBytes > RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT) {
            throw streamResponseError(
                'HTTP response stream produced an invalid header name.',
                'HTTP_RESPONSE_STREAM_HEADER_NAME_INVALID',
                { name, bytes: nameBytes, maxBytes: RESPONSE_STREAM_HEADER_NAME_BYTES_LIMIT },
            );
        }

        if (RESPONSE_STREAM_BODY_MANAGED_HEADERS.has(name.toLowerCase())) {
            throw streamResponseError(
                `HTTP response stream header '${name}' is owned by the transport.`,
                'HTTP_RESPONSE_STREAM_HEADER_MANAGED',
                { name },
            );
        }

        const value = normalizeResponseStreamHeaderValue(name, rawValue);
        if (value === null) continue;

        const valueBytes = Array.isArray(value)
            ? value.reduce((sum, entry) => sum + Buffer.byteLength(entry), 0)
            : Buffer.byteLength(value);
        totalBytes += nameBytes + valueBytes;
        if (totalBytes > RESPONSE_STREAM_HEADER_BYTES_LIMIT) {
            throw streamResponseError(
                'HTTP response stream headers exceed the total byte limit.',
                'HTTP_RESPONSE_STREAM_HEADER_BYTES_LIMIT',
                { bytes: totalBytes, maxBytes: RESPONSE_STREAM_HEADER_BYTES_LIMIT },
            );
        }

        response.header(name, value);
    }
    return response;
}

function prepareResponseStream(response, options = {}, defaults = {}) {
    const supplied = options && typeof options === 'object' && !Array.isArray(options)
        ? { ...options }
        : {};
    const signal = streamSignal(response.req, supplied);
    const chunkSize = streamInteger(
        supplied.chunkSize,
        streamInteger(defaults.chunkSize, RESPONSE_STREAM_DEFAULT_CHUNK_SIZE, 1, RESPONSE_STREAM_MAX_CHUNK_SIZE),
        1,
        RESPONSE_STREAM_MAX_CHUNK_SIZE,
    );
    const state = {
        kind: String(defaults.kind || supplied.kind || 'stream'),
        startedAt: Date.now(),
        chunks: 0,
        bytes: 0,
        ended: false,
        aborted: false,
        error: null,
    };

    if (supplied.status !== undefined && supplied.status !== null) response.status(supplied.status);
    if (supplied.headers !== undefined) applyResponseStreamHeaders(response, supplied.headers);
    if (supplied.cacheControl !== undefined) response.cacheControl(supplied.cacheControl);
    if (supplied.type || defaults.type) response.type(supplied.type || defaults.type);
    if (supplied.length !== undefined && supplied.length !== null) {
        const length = streamInteger(supplied.length, null, 0);
        if (length === null) {
            throw streamResponseError(
                'HTTP response stream length must be a non-negative safe integer.',
                'HTTP_RESPONSE_STREAM_LENGTH_INVALID',
                { length: supplied.length },
            );
        }
        response.header('Content-Length', String(length));
    }

    return {
        ...supplied,
        signal,
        chunkSize,
        maxBytes: streamLimit(supplied.maxBytes, streamLimit(defaults.maxBytes, Infinity)),
        maxChunks: streamLimit(supplied.maxChunks, streamLimit(defaults.maxChunks, Infinity)),
        drainTimeoutMs: streamInteger(supplied.drainTimeoutMs, streamInteger(defaults.drainTimeoutMs, 0, 0), 0),
        end: supplied.end !== false,
        yieldMicrotask: supplied.yieldMicrotask !== false,
        state,
    };
}

function streamSnapshot(state, extra = {}) {
    return Object.freeze({
        kind: state.kind,
        chunks: state.chunks,
        bytes: state.bytes,
        startedAt: state.startedAt,
        durationMs: Math.max(0, Date.now() - state.startedAt),
        ended: state.ended === true,
        aborted: state.aborted === true,
        error: state.error
            ? {
                name: state.error.name || 'Error',
                code: state.error.code || null,
                message: state.error.message || String(state.error),
              }
            : null,
        ...extra,
    });
}

function waitForResponseDrain(response, options = {}) {
    const raw = response.raw;
    if (!raw || raw.destroyed || raw.closed || raw.writableEnded) {
        throw streamResponseError(
            'HTTP response closed before backpressure was released.',
            'HTTP_RESPONSE_STREAM_CLOSED',
        );
    }

    const signal = options.signal || null;
    throwIfStreamAborted(signal, 'drain wait');

    return new Promise((resolve, reject) => {
        let timer = null;
        let settled = false;

        const cleanup = () => {
            raw.off?.('drain', onDrain);
            raw.off?.('error', onError);
            raw.off?.('close', onClose);
            signal?.removeEventListener?.('abort', onAbort);
            if (timer) clearTimeout(timer);
            timer = null;
        };
        const settle = (fn, value) => {
            if (settled) return;
            settled = true;
            cleanup();
            fn(value);
        };
        const onDrain = () => settle(resolve);
        const onError = (error) => settle(reject, error);
        const onClose = () => settle(
            reject,
            streamResponseError(
                'HTTP response closed before backpressure was released.',
                'HTTP_RESPONSE_STREAM_CLOSED',
            ),
        );
        const onAbort = () => settle(
            reject,
            signal?.reason instanceof Error
                ? signal.reason
                : streamResponseError('HTTP response stream was aborted.', 'HTTP_CLIENT_ABORTED'),
        );

        raw.once('drain', onDrain);
        raw.once('error', onError);
        raw.once('close', onClose);
        signal?.addEventListener?.('abort', onAbort, { once: true });

        if (options.drainTimeoutMs > 0) {
            timer = setTimeout(() => settle(
                reject,
                streamResponseError(
                    'HTTP response backpressure wait exceeded its deadline.',
                    'HTTP_RESPONSE_STREAM_DRAIN_TIMEOUT',
                    { timeoutMs: options.drainTimeoutMs },
                ),
            ), options.drainTimeoutMs);

        }
    });
}

async function writeResponseStreamChunk(response, chunk, options, state) {
    throwIfStreamAborted(options.signal, 'write');
    const normalized = normalizeStreamChunk(chunk);
    if (normalized === null || normalized === '') return response;

    const bytes = streamChunkBytes(normalized, options.encoding || 'utf8');
    if (state.chunks + 1 > options.maxChunks) {
        throw streamResponseError(
            'HTTP response stream exceeded its chunk limit.',
            'HTTP_RESPONSE_STREAM_CHUNK_LIMIT',
            { chunks: state.chunks + 1, maxChunks: options.maxChunks },
        );
    }
    if (state.bytes + bytes > options.maxBytes) {
        throw streamResponseError(
            'HTTP response stream exceeded its byte limit.',
            'HTTP_RESPONSE_STREAM_BYTE_LIMIT',
            { bytes: state.bytes + bytes, maxBytes: options.maxBytes },
        );
    }

    const writable = response.write(normalized, options.encoding);
    state.chunks++;
    state.bytes += bytes;

    if (typeof options.onChunk === 'function') {
        await options.onChunk(normalized, {
            index: state.chunks - 1,
            bytes,
            totalBytes: state.bytes,
            signal: options.signal,
        });
    }

    if (writable === false) await waitForResponseDrain(response, options);
    return response;
}

async function resolveStreamSource(source, context = {}) {
    let value = source;
    if (typeof value === 'function') value = value(context);
    if (isThenable(value)) value = await value;
    return value;
}

async function* iterateResponseSource(source, options = {}) {
    const resolved = await resolveStreamSource(source, {
        signal: options.signal || null,
        response: options.response || null,
        request: options.response?.req || null,
    });

    if (resolved === undefined || resolved === null) return;
    if (typeof resolved === 'string' || Buffer.isBuffer(resolved) || resolved instanceof Uint8Array) {
        yield resolved;
        return;
    }
    if (typeof resolved[Symbol.asyncIterator] === 'function') {
        yield* resolved;
        return;
    }
    if (typeof resolved[Symbol.iterator] === 'function') {
        yield* resolved;
        return;
    }

    throw streamResponseError(
        'HTTP response stream source must be a scalar chunk, Iterable, AsyncIterable, Promise, or source factory.',
        'HTTP_RESPONSE_STREAM_SOURCE_INVALID',
        { receivedType: typeof resolved },
    );
}

function disposeResponseStreamSource(source, error = null) {
    if (!source) return;
    try {
        if (typeof source.destroy === 'function' && !source.destroyed) source.destroy(error || undefined);
        else if (typeof source.return === 'function') void source.return();
        else if (typeof source.close === 'function') void source.close();
    } catch {}
}

function responseStreamWriter(response, options, state) {
    const raw = response.raw;
    const listeners = new Map();
    let drainTimer = null;
    let drainErrorListener = null;

    const clearDrainTimer = () => {
        if (drainTimer) clearTimeout(drainTimer);
        drainTimer = null;
    };
    const remember = (event, listener, wrapped) => {
        let eventListeners = listeners.get(event);
        if (!eventListeners) {
            eventListeners = new Map();
            listeners.set(event, eventListeners);
        }
        eventListeners.set(listener, wrapped);
        return wrapped;
    };
    const forget = (event, listener) => {
        const eventListeners = listeners.get(event);
        const wrapped = eventListeners?.get(listener) || listener;
        eventListeners?.delete(listener);
        if (eventListeners?.size === 0) listeners.delete(event);
        return wrapped;
    };
    const armDrainDeadline = () => {
        clearDrainTimer();
        if (!(options.drainTimeoutMs > 0)) return;
        drainTimer = setTimeout(() => {
            drainTimer = null;
            const error = streamResponseError(
                'RawNode View stream backpressure wait exceeded its deadline.',
                'HTTP_RESPONSE_STREAM_DRAIN_TIMEOUT',
                { timeoutMs: options.drainTimeoutMs, kind: 'view' },
            );
            if (typeof drainErrorListener === 'function') drainErrorListener(error);
            else if (!raw?.destroyed) raw?.destroy?.(error);
        }, options.drainTimeoutMs);

    };

    return {
        write(chunk) {
            const normalized = normalizeStreamChunk(chunk);
            if (normalized === null || normalized === '') return true;
            const bytes = streamChunkBytes(normalized, options.encoding || 'utf8');
            if (state.chunks + 1 > options.maxChunks) {
                throw streamResponseError(
                    'HTTP response stream exceeded its chunk limit.',
                    'HTTP_RESPONSE_STREAM_CHUNK_LIMIT',
                    { chunks: state.chunks + 1, maxChunks: options.maxChunks },
                );
            }
            if (state.bytes + bytes > options.maxBytes) {
                throw streamResponseError(
                    'HTTP response stream exceeded its byte limit.',
                    'HTTP_RESPONSE_STREAM_BYTE_LIMIT',
                    { bytes: state.bytes + bytes, maxBytes: options.maxBytes },
                );
            }
            const writable = response.write(normalized, options.encoding);
            state.chunks++;
            state.bytes += bytes;
            return writable;
        },
        once(event, listener) {
            if (!raw?.once || typeof listener !== 'function') return this;
            if (event === 'error') drainErrorListener = listener;
            const wrapped = remember(event, listener, (...args) => {
                if (event === 'drain' || event === 'error' || event === 'close') clearDrainTimer();
                if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
                forget(event, listener);
                listener(...args);
            });
            raw.once(event, wrapped);
            if (event === 'drain') armDrainDeadline();
            return this;
        },
        on(event, listener) {
            if (!raw?.on || typeof listener !== 'function') return this;
            raw.on(event, remember(event, listener, listener));
            return this;
        },
        off(event, listener) {
            raw?.off?.(event, forget(event, listener));
            if (event === 'drain') clearDrainTimer();
            if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
            return this;
        },
        removeListener(event, listener) {
            raw?.removeListener?.(event, forget(event, listener));
            if (event === 'drain') clearDrainTimer();
            if (event === 'error' && drainErrorListener === listener) drainErrorListener = null;
            return this;
        },
        end(chunk, encoding) { clearDrainTimer(); return response.end(chunk, encoding); },
        get destroyed() { return !raw || raw.destroyed === true; },
        get writableEnded() { return !raw || raw.writableEnded === true; },
    };
}

function viewStreamOptions(options = {}) {
    const render = options.render && typeof options.render === 'object' && !Array.isArray(options.render)
        ? { ...options.render }
        : Object.fromEntries(
            Object.entries(options).filter(([key]) => !RESPONSE_STREAM_RESPONSE_ONLY_OPTIONS.has(key)),
        );
    if (!hasOwn(render, 'signal') && options.signal) render.signal = options.signal;
    return render;
}

function safeJsonLine(value, options = {}) {
    const replacer = typeof options.replacer === 'function'
        ? options.replacer
        : (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry;
    const json = JSON.stringify(value, replacer);
    if (json === undefined) {
        throw streamResponseError(
            'NDJSON records must be JSON-serializable.',
            'HTTP_NDJSON_RECORD_INVALID',
        );
    }
    const line = `${json}\n`;
    const bytes = Buffer.byteLength(line);
    const maxBytes = streamLimit(options.maxRecordBytes, RESPONSE_STREAM_DEFAULT_MAX_RECORD_BYTES);
    if (bytes > maxBytes) {
        throw streamResponseError(
            'NDJSON record exceeds its byte limit.',
            'HTTP_NDJSON_RECORD_LIMIT',
            { bytes, maxBytes },
        );
    }
    return line;
}

function normalizeSseField(value, field) {
    if (value === undefined || value === null || value === '') return null;
    const text = String(value);
    if (/\r|\n/.test(text)) {
        throw streamResponseError(
            `SSE ${field} cannot contain a line break.`,
            'HTTP_SSE_FIELD_INVALID',
            { field },
        );
    }
    return text;
}

function formatSseEvent(input, options = {}) {
    const event = input && typeof input === 'object' && !Array.isArray(input)
        ? input
        : { data: input };
    const lines = [];

    if (event.comment !== undefined && event.comment !== null) {
        for (const line of String(event.comment).split(/\r?\n/)) lines.push(`: ${line}`);
    }

    const id = normalizeSseField(event.id, 'id');
    const name = normalizeSseField(event.event ?? event.type, 'event');
    if (id !== null) lines.push(`id: ${id}`);
    if (name !== null) lines.push(`event: ${name}`);

    if (event.retry !== undefined && event.retry !== null) {
        const retry = streamInteger(event.retry, null, 0);
        if (retry === null) {
            throw streamResponseError(
                'SSE retry must be a non-negative safe integer.',
                'HTTP_SSE_RETRY_INVALID',
                { retry: event.retry },
            );
        }
        lines.push(`retry: ${retry}`);
    }

    if (event.data !== undefined) {
        let data = event.data;
        if (typeof data !== 'string') {
            const serialize = typeof options.serialize === 'function'
                ? options.serialize
                : (value) => JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry);
            data = serialize(data);
        }
        if (data === undefined) data = 'null';
        for (const line of String(data).split(/\r?\n/)) lines.push(`data: ${line}`);
    }

    if (!lines.length) lines.push(':');
    const frame = `${lines.join('\n')}\n\n`;
    const bytes = Buffer.byteLength(frame);
    const maxBytes = streamLimit(options.maxEventBytes, RESPONSE_STREAM_DEFAULT_MAX_EVENT_BYTES);
    if (bytes > maxBytes) {
        throw streamResponseError(
            'SSE event exceeds its byte limit.',
            'HTTP_SSE_EVENT_LIMIT',
            { bytes, maxBytes },
        );
    }
    return frame;
}

function createSseChannel(response, options, state) {
    let tail = Promise.resolve();
    let closed = false;
    const enqueue = (frame) => {
        if (closed) {
            return Promise.reject(streamResponseError('SSE channel is closed.', 'HTTP_SSE_CHANNEL_CLOSED'));
        }
        tail = tail.then(() => writeResponseStreamChunk(response, frame, options, state));
        return tail;
    };

    const channel = {
        signal: options.signal || null,
        get closed() { return closed || !response.isWritable(); },
        send(event) { return enqueue(formatSseEvent(event, options)); },
        event(name, data, metadata = {}) { return channel.send({ ...metadata, event: name, data }); },
        comment(value = 'heartbeat') { return enqueue(formatSseEvent({ comment: value }, options)); },
        retry(milliseconds) { return enqueue(formatSseEvent({ retry: milliseconds }, options)); },
        flush() { response.flush(); return tail; },
        async drain() { await tail; return channel; },
        async untilClosed() {
            if (channel.closed || options.signal?.aborted) return channel;
            await new Promise((resolve) => {
                const raw = response.raw;
                const done = () => {
                    raw?.off?.('close', done);
                    raw?.off?.('finish', done);
                    options.signal?.removeEventListener?.('abort', done);
                    resolve();
                };
                raw?.once?.('close', done);
                raw?.once?.('finish', done);
                options.signal?.addEventListener?.('abort', done, { once: true });
            });
            return channel;
        },
        close() { closed = true; return channel; },
    };

    return channel;
}

const VIEW_USER_SECRETISH =
    /password|passwd|pwd|secret|token|remember|api_token|hash|pepper|key|mfa|totp|recovery|security_stamp/i;

function authViewId(user) {
    if (!user || typeof user !== "object") return null;

    if (typeof user.getAuthIdentifier === "function") {
        try {
            const id = user.getAuthIdentifier();
            return id == null ? null : String(id);
        } catch {
            return null;
        }
    }

    const id = user.id ?? user._id ?? user.user_id ?? null;
    return id == null ? null : String(id);
}

function sanitizeViewUser(user) {
    if (!user || typeof user !== "object") return null;

    if (typeof user.toAuthJSON === "function") {
        try {
            return user.toAuthJSON();
        } catch {
            // Fall through to defensive sanitizer.
        }
    }

    const out = Object.create(null);

    for (const [key, value] of Object.entries(user)) {
        if (VIEW_USER_SECRETISH.test(key)) continue;
        if (typeof value === "function" || typeof value === "symbol") continue;
        if (value === undefined) continue;

        if (key === "_id" || key === "id") {
            out.id = value == null ? null : String(value);
            continue;
        }

        out[key] = value;
    }

    if (out.id == null) {
        const id = authViewId(user);
        if (id != null) out.id = id;
    }

    return out;
}

function serializeCookie(name, value, options = {}) {
  const enc = options.encode || encodeURIComponent;
  let out = `${name}=${enc(String(value ?? ''))}`;
  if (options.maxAge != null) out += `; Max-Age=${Math.trunc(Number(options.maxAge) || 0)}`;
  if (options.domain) out += `; Domain=${options.domain}`;
  out += `; Path=${options.path || '/'}`;
  if (options.expires) out += `; Expires=${new Date(options.expires).toUTCString()}`;
  if (options.httpOnly !== false) out += '; HttpOnly';
  if (options.secure) out += '; Secure';
  if (options.sameSite) out += `; SameSite=${options.sameSite}`;
  if (options.priority) out += `; Priority=${options.priority}`;
  return out;
}

function settleFromRaw(raw, finished) {
  const res = raw[RN_RES];
  const req = raw[RN_REQ];

  // Prevent double settlement and detach the transport from pooled wrappers.
  raw[RN_RES] = null;
  raw[RN_REQ] = null;
  raw.removeListener("finish", finishFromRaw);
  raw.removeListener("close", closeFromRaw);

  if (!res) {
    if (finished && req) Request.release(req);
    else req?._markAborted?.(clientAbortError(raw));
    return;
  }

  res._settleTransport(raw, req, finished);
}

function finishFromRaw() {
  settleFromRaw(this, true);
}

function closeFromRaw() {
  // A close without finish is a premature client/socket disconnect. Never put
  // those wrappers back into the pool while user code may still be awaiting I/O.
  settleFromRaw(this, this.writableFinished === true);
}


export class Response {
    constructor(res, app, req) {
        this.raw = null;
        this.app = null;
        this.req = null;
        this.headersSent = false;
        this.locals = Object.create(null);
        this._lease = 0;
        this._pendingAsync = 0;
        this._transportSettled = false;
        this._transportFinished = false;
        this._aborted = false;
        this._released = false;
        this._requestForRelease = null;
        this._lastStatusCode = 200;
        this._lastStatusMessage = undefined;
        this._reset(res, app, req);
    }

    // Express-like compatibility: allow `res.statusCode = 404` (Router/Kernel use this)
    get statusCode() {
        return this.raw?.statusCode ?? this._lastStatusCode ?? 200;
    }

    set statusCode(code) {
        const normalized = Number(code);
        if (Number.isFinite(normalized)) this._lastStatusCode = Math.trunc(normalized);
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.writableEnded || raw.headersSent) return;
        raw.statusCode = code;
    }

    get statusMessage() {
        return this.raw?.statusMessage ?? this._lastStatusMessage;
    }

    set statusMessage(msg) {
        this._lastStatusMessage = msg;
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.writableEnded || raw.headersSent) return;
        raw.statusMessage = msg;
    }

    isAborted() {
        return this._aborted === true || this.req?.aborted === true;
    }

    isWritable() {
        const raw = this.raw;
        return !!raw && !this._released && !this._aborted && !raw.destroyed && !raw.closed && !raw.writableEnded;
    }

    canSetHeaders() {
        const raw = this.raw;
        return this.isWritable() && !raw.headersSent;
    }

    /**
     * Keep the wrapper lease alive until an async handler/middleware promise settles.
     * Router and Kernel call this internally; applications may use waitUntil() for
     * callback bridges that outlive the immediate handler frame.
     */
    _beginAsync() {
        if (this._released) return () => {};

        const lease = this._lease;
        this._pendingAsync++;
        let settled = false;

        return () => {
            if (settled) return;
            settled = true;
            if (this._lease !== lease) return;
            if (this._pendingAsync > 0) this._pendingAsync--;
            this._maybeRelease();
        };
    }

    _trackAsync(value) {
        if (!isThenable(value) || this._released) return value;
        const release = this._beginAsync();
        Promise.resolve(value).then(release, release);
        return value;
    }

    waitUntil(value) {
        return this._trackAsync(value);
    }

    _settleTransport(raw, req, finished) {
        if (this._transportSettled) return;

        this._transportSettled = true;
        this._transportFinished = finished === true;
        this._requestForRelease = req || this.req || null;
        this._lastStatusCode = raw?.statusCode ?? this._lastStatusCode;
        this._lastStatusMessage = raw?.statusMessage ?? this._lastStatusMessage;
        this.headersSent = !!(this.headersSent || raw?.headersSent || raw?.writableEnded || raw?.writableFinished);

        if (!this._transportFinished) {
            this._aborted = true;
            const reason = clientAbortError(raw);
            this.req?._markAborted?.(reason);
            req?._markAborted?.(reason);
        }

        this._maybeRelease();
    }

    _maybeRelease() {
        if (this._released || !this._transportSettled || this._pendingAsync > 0) return;

        // Prematurely closed responses are deliberately abandoned instead of pooled.
        // Callback-style work may still hold the wrapper even when no Promise was returned.
        if (this._aborted || !this._transportFinished) return;

        const req = this._requestForRelease || this.req;
        Response.release(this);
        if (req) Request.release(req);
    }



    /**
     * Set a header (Proxy to raw response)
     */
    header(key, value) {
        if (!this.canSetHeaders()) return this;
        this.raw.setHeader(key, value);
        return this;
    }

    // Express-like aliases
    set(field, value) {
        if (field && typeof field === "object") {
            for (const [k, v] of Object.entries(field)) this.header(k, v);
            return this;
        }
        return this.header(field, value);
    }

    get(field) {
        return this.raw?.getHeader?.(field);
    }

    append(field, value) {
        if (!this.canSetHeaders()) return this;
        const prev = this.raw.getHeader(field);
        if (prev === undefined) return this.header(field, value);

        const next = Array.isArray(prev) ? prev.concat(value) : [prev].concat(value);
        this.raw.setHeader(field, next);
        return this;
    }

    type(contentType) {
        if (!contentType) return this;
        // If they passed "json" / "html" etc, keep it simple: just set it
        return this.header("Content-Type", contentType);
    }

    location(url) {
        return this.header("Location", url);
    }

    sendStatus(code) {
        this.status(code);
        const msg = STATUS_CODES[code] || String(code);
        return this.send(msg);
    }

    created(data = null) {
        this.status(201);
        return data == null ? this.end() : this.json(data);
    }

    accepted(data = null) {
        this.status(202);
        return data == null ? this.end() : this.json(data);
    }

    noContent() {
        this.status(204);
        return this.end();
    }

    problem(error = {}, status = null) {
        const code = status || error.status || error.statusCode || 500;
        const body = typeof error.toProblem === 'function'
            ? error.toProblem({ instance: this.req?.url })
            : {
                type: error.type || 'about:blank',
                title: error.title || STATUS_CODES[code] || 'HTTP Error',
                status: code,
                detail: error.message || String(error),
              };
        this.status(code);
        this.type('application/problem+json; charset=utf-8');
        return this.end(JSON.stringify(body));
    }

    cacheControl(value) {
        if (value && typeof value === 'object') {
            const parts = [];
            for (const [key, raw] of Object.entries(value)) {
                if (raw === false || raw == null) continue;
                const name = key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
                parts.push(raw === true ? name : `${name}=${raw}`);
            }
            return this.header('Cache-Control', parts.join(', '));
        }
        return this.header('Cache-Control', String(value));
    }

    etag(value, weak = false) {
        if (!value) return this;
        const raw = String(value);
        const tag = raw.startsWith('"') || raw.startsWith('W/') ? raw : `${weak ? 'W/' : ''}"${raw}"`;
        return this.header('ETag', tag);
    }

    vary(field) {
        const current = this.raw?.getHeader?.('Vary');
        const list = String(current || '').split(',').map((x) => x.trim()).filter(Boolean);
        const fields = Array.isArray(field) ? field : String(field).split(',');
        for (const f of fields) {
            const v = String(f).trim();
            if (v && !list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
        }
        return this.header('Vary', list.join(', '));
    }

    cookie(name, value, options = {}) {
        return this.append('Set-Cookie', serializeCookie(name, value, options));
    }

    clearCookie(name, options = {}) {
        return this.cookie(name, '', { ...options, expires: new Date(0), maxAge: 0 });
    }

    /**
     * Write a response chunk through the RawNode Response abstraction.
     *
     * Session, compression, tracing, and other middleware may wrap this method
     * on the response instance. Native streaming APIs deliberately call this
     * method instead of writing directly to res.raw.
     */
    write(chunk, encoding, callback) {
        if (typeof encoding === 'function') {
            callback = encoding;
            encoding = undefined;
        }

        const raw = this.raw;
        if (!this.isWritable()) {
            const error = streamResponseError(
                'HTTP response is not writable.',
                this.isAborted() ? 'HTTP_CLIENT_ABORTED' : 'HTTP_RESPONSE_NOT_WRITABLE',
            );
            if (typeof callback === 'function') queueMicrotask(() => callback(error));
            return false;
        }

        this.headersSent = true;
        this._lastStatusCode = raw.statusCode ?? this._lastStatusCode;
        return raw.write(chunk, encoding, callback);
    }

    /** Flush HTTP headers without ending the response. */
    flushHeaders() {
        if (!this.isWritable()) return this;
        this.headersSent = true;
        this._lastStatusCode = this.raw?.statusCode ?? this._lastStatusCode;
        this.raw?.flushHeaders?.();
        return this;
    }

    /** Flush middleware/compression output when available. */
    flush() {
        if (!this.isWritable()) return this;
        if (typeof this.raw?.flush === 'function') this.raw.flush();
        else if (!this.raw?.headersSent) this.flushHeaders();
        return this;
    }

    /** Write one chunk and wait for transport backpressure when necessary. */
    async writeChunk(chunk, options = {}) {
        const prepared = prepareResponseStream(this, {
            ...options,
            end: false,
        }, {
            kind: 'chunk',
        });
        const pieces = splitStreamChunk(
            normalizeStreamChunk(chunk),
            prepared.chunkSize,
            prepared.encoding || 'utf8',
        );
        for (const piece of pieces) {
            await writeResponseStreamChunk(this, piece, prepared, prepared.state);
        }
        this.locals.__rnStream = streamSnapshot(prepared.state);
        return this;
    }

    /**
     * Stream any scalar chunk, Iterable, AsyncIterable, Promise, or source
     * factory through the RawNode response lifecycle.
     */
    async streamIterable(source, options = {}) {
        if (!this.isWritable()) return this;
        const prepared = prepareResponseStream(this, options, {
            kind: options?.kind || 'iterable',
        });
        const state = prepared.state;
        const method = String(this.req?.method || this.req?.raw?.method || '').toUpperCase();

        if (prepared.flushHeaders === true) this.flushHeaders();

        try {
            if (method !== 'HEAD') {
                let index = 0;
                for await (let chunk of iterateResponseSource(source, {
                    ...prepared,
                    response: this,
                })) {
                    throwIfStreamAborted(prepared.signal, 'iteration');
                    if (typeof prepared.map === 'function') {
                        chunk = await prepared.map(chunk, index, {
                            signal: prepared.signal,
                            req: this.req,
                            res: this,
                        });
                    }
                    const normalized = normalizeStreamChunk(chunk);
                    if (normalized !== null && normalized !== '') {
                        const pieces = splitStreamChunk(
                            normalized,
                            prepared.chunkSize,
                            prepared.encoding || 'utf8',
                        );
                        for (const piece of pieces) {
                            await writeResponseStreamChunk(this, piece, prepared, state);
                        }
                    }
                    index++;
                    if (prepared.yieldMicrotask) await Promise.resolve();
                }
            } else {
                disposeResponseStreamSource(source);
            }

            state.ended = prepared.end;
            this.locals.__rnStream = streamSnapshot(state);
            if (prepared.end) this.end();
            return this;
        } catch (error) {
            state.aborted = prepared.signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnStream = streamSnapshot(state);
            disposeResponseStreamSource(source, error);

            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        }
    }

    /**
     * Stream a Node Readable or any iterable source. This preserves the existing
     * res.stream() API while routing writes through middleware-aware Response
     * hooks instead of piping directly to the raw transport.
     */
    stream(readable, options = {}) {
        return this.streamIterable(readable, {
            ...options,
            kind: options?.kind || 'readable',
        });
    }

    /** Stream newline-delimited JSON without materializing the full document. */
    ndjson(records, options = {}) {
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const userMap = typeof supplied.map === 'function' ? supplied.map : null;
        delete supplied.map;

        if (supplied.cacheControl === undefined) supplied.cacheControl = 'no-store';
        if (supplied.headers === undefined) supplied.headers = {};
        if (supplied.headers['X-Content-Type-Options'] === undefined
            && supplied.headers['x-content-type-options'] === undefined) {
            supplied.headers['X-Content-Type-Options'] = 'nosniff';
        }

        return this.streamIterable(records, {
            ...supplied,
            kind: 'ndjson',
            type: supplied.type || 'application/x-ndjson; charset=utf-8',
            chunkSize: supplied.chunkSize || RESPONSE_STREAM_DEFAULT_CHUNK_SIZE,
            map: async (record, index, context) => {
                const value = userMap ? await userMap(record, index, context) : record;
                return safeJsonLine(value, supplied);
            },
        });
    }

    /** Aliases for ndjson(). */
    jsonLines(records, options = {}) {
        return this.ndjson(records, options);
    }

    streamJson(records, options = {}) {
        return this.ndjson(records, options);
    }

    /**
     * Send a standards-compliant Server-Sent Events response.
     *
     * The source may be an Iterable/AsyncIterable of events or a producer
     * function receiving a lifecycle-owned channel.
     */
    async sse(source, options = {}) {
        if (!this.isWritable()) return this;
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const headers = {
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
            ...(supplied.headers || {}),
        };
        const prepared = prepareResponseStream(this, {
            ...supplied,
            headers,
            type: supplied.type || 'text/event-stream; charset=utf-8',
            flushHeaders: true,
            end: supplied.end !== false,
        }, {
            kind: 'sse',
        });
        const state = prepared.state;
        const channel = createSseChannel(this, prepared, state);
        let heartbeat = null;
        let cleanup = null;

        if (this.req?.raw?.httpVersionMajor === 1 && this.getHeader('Connection') === undefined) {
            this.header('Connection', 'keep-alive');
        }
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        this.flushHeaders();

        const heartbeatMs = streamInteger(supplied.heartbeatMs, 15_000, 0, 24 * 60 * 60 * 1000);
        if (heartbeatMs > 0) {
            heartbeat = setInterval(() => {
                if (channel.closed) return;
                void channel.comment(supplied.heartbeatComment || 'heartbeat').catch(() => {});
            }, heartbeatMs);
            heartbeat.unref?.();
        }

        try {
            if (typeof source === 'function') {
                const produced = await source(channel);
                if (typeof produced === 'function') cleanup = produced;
                else if (produced && typeof produced.dispose === 'function') cleanup = () => produced.dispose();
                else if (produced && (
                    typeof produced[Symbol.asyncIterator] === 'function'
                    || typeof produced[Symbol.iterator] === 'function'
                )) {
                    for await (const event of produced) await channel.send(event);
                }
            } else {
                for await (const event of iterateResponseSource(source, {
                    ...prepared,
                    response: this,
                })) {
                    await channel.send(event);
                }
            }

            await channel.drain();
            channel.close();
            state.ended = prepared.end;
            this.locals.__rnStream = streamSnapshot(state, { protocol: 'sse' });
            if (prepared.end && this.isWritable()) this.end();
            return this;
        } catch (error) {
            state.aborted = prepared.signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnStream = streamSnapshot(state, { protocol: 'sse' });
            channel.close();

            if (state.aborted && supplied.ignoreClientAbort !== false) return this;
            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        } finally {
            if (heartbeat) clearInterval(heartbeat);
            heartbeat = null;
            try { await cleanup?.(); } catch {}
        }
    }

    async download(filePath, fileName = null, options = {}) {
        const stat = await fs.promises.stat(filePath);
        const name = fileName || path.basename(filePath);
        this.header('Content-Disposition', `attachment; filename="${String(name).replace(/"/g, '')}"`);
        this.header('Content-Length', String(stat.size));
        if (options.type) this.type(options.type);
        return this.stream(fs.createReadStream(filePath), { length: stat.size });
    }



    /**
     * Set the HTTP status code
     */
    status(code) {
        this.statusCode = code;
        return this; // Allow chaining like .status(404).json(...)
    }

    /**
     * Send a response (HTML, String, or Buffer)
     * 👇 THIS WAS MISSING
     */
    send(body) {
        // If it's an object/array, treat as JSON automatically
        if (typeof body === 'object' && !Buffer.isBuffer(body)) {
            return this.json(body);
        }

        // Default to HTML if content-type not already set
        if (!this.getHeader('Content-Type')) {
            this.header('Content-Type', 'text/html; charset=utf-8');
        }

        return this.end(body);
    }

    /**
     * Send a JSON response
     */
    json(data) {
        this.header('Content-Type', 'application/json');
        this.end(JSON.stringify(data));
        return this;
    }

    async _resolveViewAuthState() {
        const req = this.req;
        if (!req) return null;

        let context = req.authContext || null;
        if (!context) {
            try {
                const resolved = this.app?.resolve?.('auth.context');
                if (resolved && typeof resolved.snapshot === 'function') context = resolved;
            } catch {}
        }

        if (!context) {
            try {
                const manager = this.app?.resolve?.('auth');
                if (manager && typeof manager.context === 'function') {
                    context = manager.context({
                        req,
                        request: req,
                        res: this,
                        response: this,
                        session: req.session || null,
                    }, { create: true });
                }
            } catch (error) {
                if (req.route?._usesSession === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return null;
                throw error;
            }
        }

        if (!context || typeof context.snapshot !== 'function') return null;
        try {
            context.attach?.(req, this);
            return await context.snapshot({ safe: true, resolve: true });
        } catch (error) {
            // A route that explicitly opted out of Session may still render a
            // public document. It has no session-auth identity by design.
            if (req.route?._usesSession === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return null;
            throw error;
        }
    }

    async _buildViewDataAsync(data = {}) {
        const authState = await this._resolveViewAuthState();
        return this._buildViewData(data, authState);
    }

    _buildViewData(data = {}, authState = null) {
        const base = (data && typeof data === 'object' && !Array.isArray(data))
            ? data
            : Object.create(null);

        const rawUser = this.req.user || null;
        const user = authState?.user ?? sanitizeViewUser(rawUser);
        const authenticated = typeof authState?.check === 'boolean' ? authState.check : !!rawUser;
        const guard = authState?.guard || this.req.guard || null;
        const viaRemember = typeof authState?.viaRemember === 'boolean'
            ? authState.viaRemember
            : (typeof this.req.auth?.viaRemember === 'function' ? !!this.req.auth.viaRemember() : false);
        const id = authState?.id ?? authViewId(rawUser);

        const auth = Object.freeze({
            user,
            check: authenticated,
            guest: !authenticated,
            id,
            guard,
            viaRemember,
            resolved: authState?.resolved ?? !!this.req.authContext,
            contextId: authState?.contextId || null,
            tenantId: authState?.tenantId || null,
            teamId: authState?.teamId || null,
        });

        return {
            ...base,

            errors: this.req.session ? (this.req.session.flash("errors") || {}) : {},
            old: this.req.session ? (this.req.session.flash("old") || {}) : {},

            // Safe, globally available view user.
            user,

            // Laravel-like auth context for layouts, nav bars, components,
            // streamed Views, Universal Views, docs, Markdown, and Live views.
            auth,

            // Internal alias for framework/runtime use.
            __auth: auth,
        };
    }

    _applyHtmlResponseDefaults() {
        this.header("Content-Type", "text/html; charset=utf-8");

        // Back-compat: older RawNode views expected a permissive default CSP.
        // Production security middleware must be allowed to win, so never overwrite
        // an existing CSP / report-only CSP header.
        if (!this.getHeader("Content-Security-Policy") && !this.getHeader("Content-Security-Policy-Report-Only")) {
            this.header(
                "Content-Security-Policy",
                "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; " +
                "script-src * 'unsafe-inline' 'unsafe-eval'; " +
                "connect-src * 'unsafe-inline'; " +
                "img-src * data: blob: 'unsafe-inline'; " +
                "frame-src *; " +
                "style-src * 'unsafe-inline';"
            );
        }

        return this;
    }

    async markdown(viewName, data = {}, options = {}) {
        const view = this.app.resolve("view");
        const content = await view.markdown(viewName, await this._buildViewDataAsync(data), options);
        if (!this.isWritable()) return this;

        this.header("Content-Type", "text/markdown; charset=utf-8");
        this.end(content);
        return this;
    }

    async docs(viewName, data = {}, options = {}) {
        const view = this.app.resolve('view');
        let sharedData = await this._buildViewDataAsync(data);
        const requestInfo = detectSdspaRequest(this.req);
        const explicitOptions = options.sdspa === false
            ? options
            : { ...options, sdspa: true };
        const prepared = await prepareCanonicalSdspaView(
            this.app,
            this.req,
            this,
            sharedData,
            explicitOptions,
            viewName,
            'docs',
        );
        sharedData = prepared.data;
        const effectiveOptions = prepared.options;
        let html = await view.renderDocs(viewName, sharedData, effectiveOptions);

        if (!this.isWritable()) return this;

        if (prepared.manager && options.sdspa !== false) {
            html = await prepared.manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'docs',
                options: effectiveOptions,
            });
        } else if (requestInfo.enabled) {
            const source = String(html || '');
            const match = (pattern, fallback = '') => {
                const result = source.match(pattern);
                return result?.[1] ? String(result[1]).trim() : fallback;
            };
            const meta = {
                target: effectiveOptions.sdspaTarget || effectiveOptions.target || '#app',
                layoutTarget: effectiveOptions.sdspaLayoutTarget || effectiveOptions.layoutTarget || '#rn-docs-layout',
                layout: match(/data-rn-layout-key=["']([^"']+)["']/i)
                    || match(/data-rn-layout=["']([^"']+)["']/i)
                    || String(effectiveOptions.sdspaLayoutKey || effectiveOptions.layoutKey || 'rawnode.docs.vuexy.vertical'),
                morph: effectiveOptions.morph === true,
                preserveScroll: effectiveOptions.preserveScroll !== false,
                titleStrategy: effectiveOptions.titleStrategy || 'server',
                title: match(/<title[^>]*>([\s\S]*?)<\/title>/i),
                regions: Array.isArray(effectiveOptions.sdspaRegions)
                    ? effectiveOptions.sdspaRegions
                    : (Array.isArray(effectiveOptions.regions) ? effectiveOptions.regions : ['#layout-menu']),
                pageModules: Array.isArray(effectiveOptions.pageModules)
                    ? effectiveOptions.pageModules
                    : (Array.isArray(effectiveOptions.modules)
                        ? effectiveOptions.modules
                        : match(/data-rn-page-modules=["']([^"']+)["']/i, '').split(',').map((entry) => entry.trim()).filter(Boolean)),
                build: String(
                    effectiveOptions.sdspaBuild
                    || effectiveOptions.buildId
                    || sharedData?.docsShellBuild
                    || match(/data-rn-docs-shell-build=["']([^"']+)["']/i)
                    || process.env.DOCS_SHELL_BUILD
                    || ''
                ).trim(),
                trace: String(this.req?.id || this.req?.requestId || this.req?.context?.requestId || '').trim(),
                url: this.req?.url || null,
                accepted: true,
            };
            setSdspaHeaders(this, meta);
            this.header('Cache-Control', 'private, no-store, max-age=0');
            html = toSdspaPayload(html, { meta });
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }





   


    /**
     * Render and send a RawNode Universal View through the canonical HTTP
     * response lifecycle.
     *
     * RawNode View remains transport-independent and returns a structured
     * Universal View result. RawNode Routes owns the HTTP adaptation: request
     * view data, cancellation, CSP nonce propagation, protocol headers, SDSPA
     * conversion, HTML defaults, and response finalization.
     */
    /**
     * Render and stream an ordinary RawNode View through the native HTTP
     * response lifecycle.
     *
     * RawView.stream() currently performs a complete render before emitting
     * bounded chunks. This method adds request-aware data, middleware-aware
     * writes, cancellation, backpressure, HTML defaults, and deterministic
     * response finalization without changing the View engine contract.
     */
    async streamView(viewName, data = {}, options = {}) {
        if (!this.isWritable()) return this;

        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? { ...options }
            : {};
        const signal = streamSignal(this.req, supplied);
        const shouldEnd = supplied.end !== false;
        const renderOptions = viewStreamOptions({
            ...supplied,
            signal,
        });
        const prepared = prepareResponseStream(this, {
            ...supplied,
            signal,
            end: false,
        }, {
            kind: 'view',
            type: 'text/html; charset=utf-8',
        });
        const state = prepared.state;

        // SDSPA transforms a complete document and owns page navigation. Preserve
        // its canonical semantics instead of emitting an untransformed partial
        // document. Callers may opt out explicitly with { sdspa: false }.
        if (supplied.sdspa !== false && shouldUseCanonicalSdspa(this.req, this, supplied)) {
            this.locals.__rnViewStream = Object.freeze({
                view: String(viewName),
                mode: 'render-fallback',
                reason: 'sdspa',
            });
            return await this.render(viewName, data, renderOptions);
        }

        const view = resolveResponseService(this.app, 'view');
        if (!view || typeof view.stream !== 'function') {
            throw streamResponseError(
                'RawNode View streaming is unavailable. Register ViewServiceProvider before calling res.streamView().',
                'HTTP_STREAM_VIEW_UNAVAILABLE',
                { viewName: String(viewName) },
            );
        }

        const sharedData = await this._buildViewDataAsync(data);
        const writer = responseStreamWriter(this, prepared, state);

        // Response-level headers are applied before the View starts. Existing
        // security middleware remains authoritative because _applyHtmlResponseDefaults()
        // never replaces a pre-existing CSP.
        this._applyHtmlResponseDefaults();
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        if (prepared.flushHeaders === true) this.flushHeaders();

        try {
            await view.stream(viewName, sharedData, writer, {
                chunkSize: prepared.chunkSize,
                drainTimeoutMs: prepared.drainTimeoutMs,
                end: false,
                render: renderOptions,
                signal,
                yieldMicrotask: prepared.yieldMicrotask,
            });

            throwIfStreamAborted(signal, 'view delivery');
            state.ended = shouldEnd;
            this.locals.__rnViewStream = streamSnapshot(state, {
                view: String(viewName),
                mode: 'buffered-view-chunks',
            });
            this.locals.__rnStream = this.locals.__rnViewStream;
            if (shouldEnd) this.end();
            return this;
        } catch (error) {
            state.aborted = signal?.aborted === true || error?.code === 'HTTP_CLIENT_ABORTED';
            state.error = error;
            this.locals.__rnViewStream = streamSnapshot(state, {
                view: String(viewName),
                mode: 'buffered-view-chunks',
            });
            this.locals.__rnStream = this.locals.__rnViewStream;

            if (this.raw?.headersSent && !this.raw?.writableEnded && !this.raw?.destroyed) {
                try { this.raw.destroy(error); } catch {}
            }
            throw error;
        }
    }

    /** Alias emphasizing the transport operation. */
    renderStream(viewName, data = {}, options = {}) {
        return this.streamView(viewName, data, options);
    }

    async renderUniversal(viewName, data = {}, renderOptions = {}) {
        if (!this.isWritable()) return this;

        const sharedData = await this._buildViewDataAsync(data);
        const options = prepareUniversalViewOptions(
            this.req,
            this,
            renderOptions,
        );
        const renderer = resolveUniversalViewRenderer(this.app);
        const result = await renderer.render(
            viewName,
            sharedData,
            options,
        );

        if (!this.isWritable()) return this;

        return await this._sendUniversalViewResult(result, {
            viewName,
            data: sharedData,
            renderOptions: options,
            rendererSource: renderer.source,
        });
    }

    /**
     * Send a pre-rendered RawNode Universal View result through RawNode HTTP.
     *
     * Most controllers should call renderUniversal(). This lower-level native
     * method is useful for cached results, decorators, tests, and pipelines that
     * intentionally render before selecting the transport.
     */
    async sendUniversalView(result, options = {}) {
        const supplied = options && typeof options === 'object' && !Array.isArray(options)
            ? options
            : {};
        const {
            viewName = supplied.view || null,
            data = Object.create(null),
            renderOptions = null,
            rendererSource = 'pre-rendered',
            ...responseOptions
        } = supplied;

        return await this._sendUniversalViewResult(result, {
            viewName,
            data,
            renderOptions: renderOptions && typeof renderOptions === 'object'
                ? renderOptions
                : responseOptions,
            rendererSource,
        });
    }

    /** Alias for sendUniversalView(). */
    sendUniversal(result, options = {}) {
        return this.sendUniversalView(result, options);
    }

    async _sendUniversalViewResult(result, context = {}) {
        if (!this.isWritable()) return this;

        const descriptorView = result?.descriptor?.view || null;
        const viewName = context.viewName || descriptorView || null;
        const universal = normalizeUniversalViewResult(result, viewName);
        const sharedData = context.data
            && typeof context.data === 'object'
            && !Array.isArray(context.data)
                ? context.data
                : Object.create(null);
        const renderOptions = context.renderOptions
            && typeof context.renderOptions === 'object'
            && !Array.isArray(context.renderOptions)
                ? context.renderOptions
                : {};
        const rendererSource = context.rendererSource || 'pre-rendered';

        this.locals.__rnUniversalView = universalResponseSnapshot(
            universal,
            viewName,
            rendererSource,
        );

        let html = universal.html;
        const requestInfo = detectSdspaRequest(this.req);
        const manager = resolveCanonicalSdspa(this.app);
        const sdspaOptions = universalSdspaOptions(renderOptions, universal);

        if (manager && shouldUseCanonicalSdspa(this.req, this, sdspaOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'universal-view',
                options: sdspaRenderOptions(
                    this.req,
                    this,
                    sharedData,
                    sdspaOptions,
                    viewName,
                ),
                universal,
                universalResult: universal,
            });
        } else if (requestInfo.enabled) {
            html = toSdspaPayload(html);
            appendSdspaVary(this);
        }

        if (!this.isWritable()) return this;
        if (typeof html !== 'string') {
            throw universalViewResponseError(
                'Universal View HTTP output must remain an HTML string after response transformation.',
                'HTTP_UNIVERSAL_VIEW_OUTPUT_INVALID',
                {
                    viewName,
                    receivedType: typeof html,
                },
            );
        }

        // The final body may have been transformed by SDSPA. Never retain a
        // stale length computed before transformation, and never trust transport
        // ownership headers carried by a rendering result.
        try { this.raw?.removeHeader?.('Content-Length'); } catch {}
        applyUniversalViewHeaders(this, universal.headers);

        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }

        async render(viewName, data = {}, renderOptions = {}) {
        const view = this.app.resolve("view");
        let sharedData = await this._buildViewDataAsync(data);
        const preparedSdspa = await prepareCanonicalSdspaView(
            this.app,
            this.req,
            this,
            sharedData,
            renderOptions,
            viewName,
            'view',
        );
        sharedData = preparedSdspa.data;
        const effectiveRenderOptions = preparedSdspa.options;

        // Detect serverSpa navigation request:
        // createRouter() sends ?__raw_spa_mode=1 and header X-RawPress-SPA: 1
        const spaMode = detectSdspaRequest(this.req).enabled;

        // Enable SSR+hydrate injection with either:
        // - config keys: reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const normalizeCompiler = (raw) => {
            const s = String(raw || "").trim();
            if (s === "legacy") return "legacy";
            if (s.startsWith("ir")) return "ir"; // normalize: ir-dom, ir-ssr, etc -> ir
            return "ir";
        };

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        const _toSpaPayload = (html) => {
            const lower = html.toLowerCase();

            const extractInner = (tag) => {
                const open = lower.indexOf("<" + tag);
                if (open === -1) return null;
                const openEnd = lower.indexOf(">", open);
                if (openEnd === -1) return null;

                const close = lower.lastIndexOf("</" + tag + ">");
                if (close === -1 || close < openEnd) return null;

                return html.slice(openEnd + 1, close);
            };

            const headInner = extractInner("head") ?? "";
            const bodyInner = extractInner("body") ?? html;

            return toSdspaPayload(html);
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = (isoObj.bootModuleUrl === false) ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = (isoObj.autoBoot !== false) && !spaMode;
            const compiler = normalizeCompiler(isoObj.compiler || isoObj.viewCompiler || "ir");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;
            html = await renderViewWithSdspaShell(
                view,
                viewName,
                sharedData,
                { compiler, hydrate: true },
                preparedSdspa.manager ? effectiveRenderOptions : null,
                this.req,
            );
            if (!this.isWritable()) return this;

            const payloadCtx =
                (sharedData && typeof sharedData === "object" && !Array.isArray(sharedData))
                    ? { ...sharedData, __rn: rnMeta }
                    : { value: sharedData, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && bootModuleUrl && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            if (!spaMode && isoObj.preload !== false) {
                const preload = (href) => `<link rel="modulepreload" href="${_escapeAttr(href)}">`;
                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const lower = html.toLowerCase();
                const headClose = lower.lastIndexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }

        } else {
            html = await renderViewWithSdspaShell(
                view,
                viewName,
                sharedData,
                null,
                preparedSdspa.manager ? effectiveRenderOptions : null,
                this.req,
            );
            if (!this.isWritable()) return this;

        }

        if (!this.isWritable()) return this;

        const manager = preparedSdspa.manager || resolveCanonicalSdspa(this.app);
        if (manager && shouldUseCanonicalSdspa(this.req, this, effectiveRenderOptions)) {
            html = await manager.transformRenderedDocument(html, {
                req: this.req,
                res: this,
                data: sharedData,
                view: viewName,
                routePath: routeRecordOf(this.req, this)?.path || this.req?.url || '/',
                integration: 'view',
                options: effectiveRenderOptions,
            });
        } else if (spaMode) {
            html = _toSpaPayload(html);
            appendSdspaVary(this);
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }


        async renderOLD(viewName, data = {}) {
        const view = this.app.resolve("view");
        const sharedData = await this._buildViewDataAsync(data);

        // Detect serverSpa navigation request:
        // createRouter() sends ?__raw_spa_mode=1 and header X-RawPress-SPA: 1
        const spaMode = detectSdspaRequest(this.req).enabled;

        // Enable SSR+hydrate injection with either:
        // - config keys: reactive.isomorphic / reactive.ssr / isomorphic / ssr
        // - env: RAWNODE_ISOMORPHIC=1 (or "true")
        const config = (() => {
            try { return this.app.resolve("config"); } catch { return null; }
        })();

        const _cfg = (key, fallback) => {
            if (!config || typeof config.get !== "function") return fallback;
            try {
                const v = config.get(key);
                return v === undefined ? fallback : v;
            } catch {
                return fallback;
            }
        };

        const isoCfg =
            _cfg("reactive.isomorphic", null) ??
            _cfg("reactive.ssr", null) ??
            _cfg("isomorphic", null) ??
            _cfg("ssr", null) ??
            null;

        const envIso = String(process.env.RAWNODE_ISOMORPHIC || "").toLowerCase();
        const isoEnabled =
            (isoCfg === true) ||
            (!!isoCfg && typeof isoCfg === "object" && (
                isoCfg.enabled === true || isoCfg.isomorphic === true || isoCfg.ssr === true
            )) ||
            envIso === "1" || envIso === "true";

        const normalizeCompiler = (raw) => {
            const s = String(raw || "").trim();
            if (s === "legacy") return "legacy";
            if (s.startsWith("ir")) return "ir"; // normalize: ir-dom, ir-ssr, etc -> ir
            return "ir";
        };

        const _escapeAttr = (s) =>
            String(s)
                .replace(/&/g, "&amp;")
                .replace(/"/g, "&quot;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

        const _injectBeforeBodyClose = (html, chunk) => {
            const i = html.lastIndexOf("</body>");
            if (i !== -1) return html.slice(0, i) + chunk + html.slice(i);
            return html + chunk;
        };

        const _safeJson = (value) => {
            try {
                const seen = new WeakSet();
                const json = JSON.stringify(value, (k, v) => {
                    if (typeof v === "function" || typeof v === "symbol") return undefined;
                    if (typeof v === "bigint") return v.toString();
                    if (v instanceof Map) return Object.fromEntries(v);
                    if (v instanceof Set) return Array.from(v);
                    if (v && typeof v === "object") {
                        if (seen.has(v)) return undefined;
                        seen.add(v);
                    }
                    return v;
                });
                return (json || "{}").replace(/</g, "\\u003C");
            } catch {
                return "{}";
            }
        };

        const _toSpaPayload = (html) => {
            const lower = html.toLowerCase();

            const extractInner = (tag) => {
                const open = lower.indexOf("<" + tag);
                if (open === -1) return null;
                const openEnd = lower.indexOf(">", open);
                if (openEnd === -1) return null;

                const close = lower.lastIndexOf("</" + tag + ">");
                if (close === -1 || close < openEnd) return null;

                return html.slice(openEnd + 1, close);
            };

            const headInner = extractInner("head") ?? "";
            const bodyInner = extractInner("body") ?? html;

            return toSdspaPayload(html);
        };

        let html;

        if (isoEnabled) {
            const isoObj = (isoCfg && typeof isoCfg === "object") ? isoCfg : {};

            const moduleBaseUrl = String(isoObj.moduleBaseUrl || "/__rnv__/views").replace(/\/+$/, "");
            const bootModuleUrl = (isoObj.bootModuleUrl === false) ? "" : String(isoObj.bootModuleUrl || "/__rnr__/boot.js");
            const autoBoot = (isoObj.autoBoot !== false) && !spaMode;
            const compiler = normalizeCompiler(isoObj.compiler || isoObj.viewCompiler || "ir");
            const nonce = isoObj.nonce ? String(isoObj.nonce) : null;

            const safeViewName = String(viewName);
            const viewModuleUrl = `${moduleBaseUrl}/${encodeURIComponent(safeViewName)}.rnv.js`;

            const rnMeta = {
                view: safeViewName,
                module: viewModuleUrl,
                ...(sharedData.__rn && typeof sharedData.__rn === "object" ? sharedData.__rn : {}),
            };

            sharedData.__rn = rnMeta;
            html = await view.render(viewName, sharedData, { compiler, hydrate: true });
            if (!this.isWritable()) return this;

            const payloadCtx =
                (sharedData && typeof sharedData === "object" && !Array.isArray(sharedData))
                    ? { ...sharedData, __rn: rnMeta }
                    : { value: sharedData, __rn: rnMeta };

            const nonceAttr = nonce ? ` nonce="${_escapeAttr(nonce)}"` : "";

            const stateTag =
                `<script type="application/json" id="__RAWNODE_STATE__"${nonceAttr}>` +
                _safeJson({ v: 1, signals: {}, router: {}, ctx: payloadCtx }) +
                `</script>`;

            const bootTag = (autoBoot && bootModuleUrl)
                ? `<script type="module" src="${_escapeAttr(bootModuleUrl)}"${nonceAttr}></script>`
                : "";

            if (!html.includes('id="__RAWNODE_STATE__"')) {
                html = _injectBeforeBodyClose(html, stateTag);
            }
            if (bootTag && bootModuleUrl && !html.includes(bootModuleUrl)) {
                html = _injectBeforeBodyClose(html, bootTag);
            }

            if (!spaMode && isoObj.preload !== false) {
                const preload = (href) => `<link rel="modulepreload" href="${_escapeAttr(href)}">`;
                const preloads = [viewModuleUrl];
                if (autoBoot && bootModuleUrl) preloads.push(bootModuleUrl);

                const lower = html.toLowerCase();
                const headClose = lower.lastIndexOf("</head>");
                if (headClose !== -1) {
                    const links = preloads.map(preload).join("");
                    html = html.slice(0, headClose) + links + html.slice(headClose);
                }
            }

            if (spaMode) {
                html = _toSpaPayload(html);
                appendSdspaVary(this);
            }
        } else {
            html = await view.render(viewName, sharedData);
            if (!this.isWritable()) return this;

            if (spaMode) {
                html = _toSpaPayload(html);
                appendSdspaVary(this);
            }
        }

        if (!this.isWritable()) return this;
        this._applyHtmlResponseDefaults();
        this.end(html);
        return this;
    }

   
  
   

    /**
     * Redirect to a new URL
     */
    redirect(url) {
        this.status(302);
        this.header('Location', url);
        this.end(); 
        return this;
    }

    /**
     * Wrapper for the raw end() method.
     * This allows middleware (like Session) to "hook" into the response 
     * before it's actually sent to the client.
     */
    end(content, encoding) {
        const raw = this.raw;
        if (!raw || this._released || this._aborted || raw.destroyed || raw.closed || raw.writableEnded) {
            return this;
        }
        this.headersSent = true;
        this._lastStatusCode = raw.statusCode ?? this._lastStatusCode;

        // Calls the native Node.js end(), OR the monkey-patched version
        // if SessionMiddleware has overwritten it.
        return raw.end(content, encoding);
    }

    /**
     * Proxy 'writeHead'
     */
    writeHead(statusCode, headers) {
        if (!this.canSetHeaders()) return this;
        this._lastStatusCode = Number(statusCode) || this._lastStatusCode;
        return this.raw.writeHead(statusCode, headers);
    }
    
    /**
     * Proxy 'getHeader'
     */
    getHeader(name) {
        return this.raw?.getHeader?.(name);
    }

    /**
     * Proxy 'setHeader'
     */
    setHeader(name, value) {
        if (!this.canSetHeaders()) return this;
        this.raw.setHeader(name, value);
        return this;
    }


  static macro(name, fn) {
    if (!name || typeof fn !== 'function') throw new Error('Response.macro(name, fn) requires a function');
    const key = String(name);
    RES_MACROS.set(key, fn);
    Object.defineProperty(this.prototype, key, {
      configurable: true,
      writable: true,
      value: function responseMacro(...args) {
        return fn.apply(this, args);
      },
    });
    return this;
  }

  static hasMacro(name) {
    return RES_MACROS.has(String(name));
  }

  static flushMacros() {
    for (const key of RES_MACROS.keys()) delete this.prototype[key];
    RES_MACROS.clear();
    return this;
  }

      _reset(rawRes, app, req) {
    clearTransportOverrides(this);
    this._lease = (this._lease || 0) + 1;
    this.raw = rawRes;
    this.app = app;
    this.req = req;
    this.headersSent = false;
    this.locals = Object.create(null);
    this._pendingAsync = 0;
    this._transportSettled = false;
    this._transportFinished = false;
    this._aborted = false;
    this._released = false;
    this._requestForRelease = req || null;
    this._lastStatusCode = rawRes?.statusCode ?? 200;
    this._lastStatusMessage = rawRes?.statusMessage;
    return this;
  }

  static capture(rawRes, app, req) {
    const pooled = RES_POOL.pop();
    const res = pooled ? pooled._reset(rawRes, app, req) : new Response(rawRes, app, req);

    // Release only after transport completion AND all tracked async work settles.
    // Premature close is never pooled because callback-style work may still retain it.
    rawRes[RN_RES] = res;
    rawRes[RN_REQ] = req;
    rawRes.on("finish", finishFromRaw);
    rawRes.on("close", closeFromRaw);

    return res;
  }

  static release(res) {
    if (!res || res._released) return;
    res._released = true;
    clearTransportOverrides(res);
    res.raw = null;
    res.app = null;
    res.req = null;
    res.headersSent = true;
    res.locals = null;
    res._pendingAsync = 0;
    res._transportSettled = true;
    res._transportFinished = true;
    res._requestForRelease = null;

    if (RES_POOL.length < RES_POOL_MAX) RES_POOL.push(res);
  }

}
``````

## src/routes/http/Router.js

**File**: `src/routes/http/Router.js`

**Anchor**: Locate this exact line or block:

``````js
"use strict";

// src/http/Router.js

import { Trie } from "./routing/Trie.js";
import { RouteRegistrar } from "./routing/RouteRegistrar.js";

const EMPTY_PARAMS = Object.freeze(Object.create(null));

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"];

function isPromise(v) {
    return v && typeof v.then === "function";
}

function rawResponseOf(res) {
    if (!res) return null;
    if ("raw" in Object(res)) {
        const raw = res.raw;
        return raw && typeof raw.end === "function" ? raw : null;
    }
    return typeof res.end === "function" ? res : null;
}

function responseWritable(res) {
    const raw = rawResponseOf(res);
    return !!raw && !raw.headersSent && !raw.destroyed && !raw.closed && !raw.writableEnded && !raw.writableFinished;
}

function invokeTrackedHandler(res, invoke, onRejected) {
    const release = typeof res?._beginAsync === "function" ? res._beginAsync() : () => {};

    try {
        const value = invoke();
        if (!isPromise(value)) {
            release();
            return value;
        }

        const handled = Promise.resolve(value).catch(onRejected);
        Promise.resolve(handled).then(release, release);
        return handled;
    } catch (error) {
        release();
        return onRejected(error);
    }
}

// Flatten nested handler arrays, BUT treat controller tuples like [ControllerClass, "method"] as a single item.
function flattenHandlers(list) {
    const out = [];
    const stack = Array.isArray(list) ? list.slice() : [list];
    while (stack.length) {
        const item = stack.shift();
        if (Array.isArray(item) && !(item.length === 2 && typeof item[1] === "string")) {
            // Nested handler array: flatten
            stack.unshift(...item);
        } else if (item != null) {
            out.push(item);
        }
    }
    return out;
}

const PARAM_NAME_RE = /:([A-Za-z0-9_]+)/g;
function extractParamNames(path) {
    const names = [];
    let m;
    while ((m = PARAM_NAME_RE.exec(path))) names.push(m[1]);
    return names;
}

function normalizeUsePrefix(prefix) {
    if (!prefix) return "/";
    if (prefix === "/") return "/";
    // ensure leading slash, no trailing slash
    let p = prefix.startsWith("/") ? prefix : `/${prefix}`;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
}

function prefixMatchesRoute(prefix, routePath) {
    const p = normalizeUsePrefix(prefix);
    if (p === "/") return true;
    if (!routePath.startsWith(p)) return false;
    const nextChar = routePath.charAt(p.length);
    return nextChar === "" || nextChar === "/"; // "/api" matches "/api" and "/api/*", not "/apix"
}

function joinRouteNamePrefix(prefix, name) {
    const p = String(prefix || "");
    const n = String(name || "");
    if (!p) return n;
    if (!n) return p;
    return p.endsWith(".") || n.startsWith(".") ? p + n : p + "." + n;
}

function normalizeRoutePrefix(prefix) {
    if (!prefix) return "";
    let p = String(prefix);
    if (!p.startsWith("/")) p = "/" + p;
    return p.length > 1 ? p.replace(/\/+$/g, "") : p;
}

function methodExists(Controller, action) {
    if (!Controller) return false;
    const proto = typeof Controller === "function" ? Controller.prototype : Controller;
    return !!proto && typeof proto[action] === "function";
}

function normalizeMiddlewareRef(ref) {
    if (typeof ref !== "string") return { exact: ref, name: ref, params: [] };
    const exact = ref;
    const i = ref.indexOf(":");
    if (i === -1) return { exact, name: ref, params: [] };
    const name = ref.slice(0, i);
    const params = ref.slice(i + 1).split(",").map((x) => x.trim()).filter(Boolean);
    return { exact, name, params };
}

// Express-like handler chain composer (supports error middleware by arity 4).
function composeHandlers(handlers) {
    const fns = flattenHandlers(handlers);
    return function composed(req, res, next) {
        let idx = 0;
        const dispatch = (err) => {
            if (idx >= fns.length) return next ? next(err) : undefined;
            const fn = fns[idx++];
            try {
                if (err) {
                    if (typeof fn === "function" && fn.length === 4) {
                        invokeTrackedHandler(res, () => fn(err, req, res, dispatch), dispatch);
                    } else {
                        dispatch(err);
                    }
                    return;
                }
                if (typeof fn === "function" && fn.length === 4) return dispatch(); // skip error middleware
                invokeTrackedHandler(res, () => fn(req, res, dispatch), dispatch);
            } catch (e) {
                dispatch(e);
            }
        };
        dispatch();
    };
}

function normalizeRoutePath(path) {
    let p = String(path || "/");
    if (!p.startsWith("/")) p = "/" + p;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
}

function singularize(value) {
    const s = String(value || "id");
    if (s.endsWith("ies")) return s.slice(0, -3) + "y";
    if (s.endsWith("s") && s.length > 1) return s.slice(0, -1);
    return s || "id";
}

const ULTRA_INTERNAL_ERROR = Buffer.from("Internal Server Error");

/**
 * Ultra-fast Router:
 * - Per-method Trie (GET/POST/...)
 * - O(1) static route matches (via Trie.staticRoutes)
 * - No regex compilation in the hot path
 * - Group prefix/middleware applied at registration time (no post-mutation loop)
 * - Route pipeline compiled lazily once (first hit) and reused
 */
export class Router {
    constructor() {
        this.routes = [];
        this.middlewareMap = Object.create(null);

        this._trees = Object.create(null); // method -> Trie
        this._groupStack = [];

        // Express-like additions
        this._seq = 0; // monotonically increasing registration order
        this._routeId = 0; // internal route id counter

        this._useLayers = []; // [{ prefix, middleware[], order }]
        this._paramHandlers = Object.create(null); // { [paramName]: fn[] }
        this._namedRoutes = new Map(); // name -> route
        this._lastRoute = null;
        this._fallbackRoute = null;

        // Reusable output object to avoid per-request allocations from Trie.search()
        // NOTE: This object is reused; consumers must copy out handler/params immediately.
        this._matchOut = { handler: null, params: null };
    }

    // ---- Public API ----
    get(path, ...handlers) {
        return this.add("GET", path, ...handlers);
    }

    post(path, ...handlers) {
        return this.add("POST", path, ...handlers);
    }

    put(path, ...handlers) {
        return this.add("PUT", path, ...handlers);
    }

    patch(path, ...handlers) {
        return this.add("PATCH", path, ...handlers);
    }

    delete(path, ...handlers) {
        return this.add("DELETE", path, ...handlers);
    }

    options(path, ...handlers) {
        return this.add("OPTIONS", path, ...handlers);
    }

    head(path, ...handlers) {
        return this.add("HEAD", path, ...handlers);
    }

    /**
     * Express-style: register the same handler(s) for all HTTP methods.
     */
    all(path, ...handlers) {
        for (const method of HTTP_METHODS) {
            this.add(method, path, ...handlers);
        }
        return this;
    }

    /**
     * Express-style middleware registration.
     *
     * Note: Unlike Express, RawNode's Router is route-trie based; middleware added via `use()`
     * is applied to matching *routes* (not unmatched URLs), and ordering is respected for
     * middleware registered *before* a route is added.
     *
     * Supported:
     *   router.use(fn)
     *   router.use(fn1, fn2, ...)
     *   router.use("/prefix", fn)
     *   router.use("/prefix", fn1, fn2, ...)
     *   router.use("/prefix", otherRouter)   (mount)
     */
    use(...args) {
        if (!args.length) return this;

        let prefix = "/";
        let rest = args;

        if (typeof args[0] === "string") {
            prefix = normalizeUsePrefix(args[0]);
            rest = args.slice(1);
        }

        if (!rest.length) return this;

        // Mounting another Router
        if (rest.length === 1 && rest[0] instanceof Router) {
            return this._mount(prefix, rest[0]);
        }

        const middleware = flattenHandlers(rest);
        if (!this._useLayers) this._useLayers = [];

        this._useLayers.push({
            prefix,
            middleware,
            order: ++this._seq,
        });

        // Only routes added AFTER this use() should be affected automatically;
        // but in case there are already-compiled routes (e.g., hot reload), invalidate.
        this._invalidateCompiledRoutes();
        return this;
    }

    /**
     * Express-style param middleware: router.param("id", fn)
     * fn signature: (req, res, next, value, name)
     */
    param(name, ...fns) {
        if (!name) return this;
        const list = flattenHandlers(fns).filter((fn) => typeof fn === "function");
        if (!list.length) return this;

        if (!this._paramHandlers) this._paramHandlers = Object.create(null);
        if (!this._paramHandlers[name]) this._paramHandlers[name] = [];
        this._paramHandlers[name].push(...list);

        this._invalidateCompiledRoutes();
        return this;
    }

    /**
     * Express-style route builder: router.route("/x").get(...).post(...)
     */
    route(path) {
        const router = this;
        const builder = {
            get: (...h) => (router.get(path, ...h), builder),
            post: (...h) => (router.post(path, ...h), builder),
            put: (...h) => (router.put(path, ...h), builder),
            patch: (...h) => (router.patch(path, ...h), builder),
            delete: (...h) => (router.delete(path, ...h), builder),
            options: (...h) => (router.options(path, ...h), builder),
            head: (...h) => (router.head(path, ...h), builder),
            all: (...h) => (router.all(path, ...h), builder),
            middleware: (...m) => (router.middleware(...m), builder),
            name: (n) => (router.name(n), builder),
            where: (param, pattern) => (router.where(param, pattern), builder),
            raw: () => (router.raw(), builder),
        };
        return builder;
    }

    /**
     * Live full-page integration sugar:
     *
     * Router.live('counter', Counter, {
     *   path: '/counter-test',
     *   view: 'counter_page',
     *   props: { count: 0 },
     *   register: true,        // default true
     *   middleware: [ ... ]     // optional
     * })
     *
     * In the view, you can do:
     *   @live('counter', { count: 0 })
     * or (if you want Router to provide vars):
     *   @live(liveKey, liveProps)
     */
    live(nameOrPath, ComponentOrName, options = {}) {
        const toKebab = (s) =>
            String(s || "")
                .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
                .replace(/[_\s]+/g, "-")
                .replace(/-+/g, "-")
                .toLowerCase();

        const normalizeKey = (key) => {
            // support dot-names: "admin.userTable" -> "admin.user-table"
            const parts = String(key || "")
                .split(".")
                .map((p) => p.trim())
                .filter(Boolean);
            return parts.map(toKebab).join(".");
        };

        const isPathFirst = typeof nameOrPath === "string" && nameOrPath.trim().startsWith("/");

        let componentName = "";
        let Component = ComponentOrName;
        let path = "";

        // ------------------------------------------------------------
        // Overload support:
        //
        // 1) Existing: Router.live('counter', Counter, { path, view, key, props })
        //
        // 2) New:      Router.live('/counter', Counter, { props })
        // 3) New:      Router.live('/counter', 'Counter', { props })
        // ------------------------------------------------------------
        if (isPathFirst) {
            path = nameOrPath.trim();

            if (typeof ComponentOrName === "string") {
                componentName = normalizeKey(ComponentOrName);
                Component = null; // string means "already registered"
            } else if (typeof ComponentOrName === "function") {
                const hinted =
                    options.name || ComponentOrName.componentName || ComponentOrName.key || ComponentOrName.name;

                componentName = normalizeKey(hinted);
            } else {
                throw new Error(
                    "Router.live(path, Component) expects a component class/function or a registered name string."
                );
            }

            if (!componentName) {
                throw new Error(
                    "Router.live(path, Component) could not infer component name. Pass { name: 'counter' }."
                );
            }

            // In path-first mode, default to full-page HTML (no view file needed)
            if (options.view === undefined) options.view = false;
            if (options.page === undefined) options.page = true;
        } else {
            // Existing behavior (name-first)
            componentName = normalizeKey(nameOrPath);
            if (!componentName) throw new Error("Router.live(name, ...) missing component name.");

            const segs = componentName.split(".").filter(Boolean);
            const defaultPath = "/" + segs.join("/"); // "admin.user-table" -> "/admin/user-table"
            path = options.path || options.uri || defaultPath;
        }

        const segs = componentName.split(".").filter(Boolean);

        // Match existing defaults, but dot-safe:
        const defaultView = segs.join("_") + "_page";
        const defaultKey = segs[segs.length - 1] || "component";

        const viewName = options.view === false ? false : options.view || defaultView;

        const key = options.key || defaultKey;

        const propsFactory =
            options.props !== undefined ? options.props : options.data !== undefined ? options.data : {};

        const pageDataFactory = options.pageData || {};

        const pageEnabled = Boolean(options.page);

        // Full-page shell defaults (only used when view:false AND page:true)
        const scriptSrc = options.script || "/assets/js/live.js";
        const title = options.title || (segs[segs.length - 1] ? segs[segs.length - 1] : "Live");
        const targetSelector = options.target || "#app";

        const renderShell = async ({ html, req, res, props, pageData }) => {
            // If user provides a shell function, let them fully control HTML:
            if (typeof options.shell === "function") {
                return await options.shell({ html, req, res, props, pageData, component: componentName });
            }

            // If shell explicitly disabled, return raw component HTML only
            if (options.shell === false) return html;

            // Default minimal page shell:
            return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${String(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <main id="${targetSelector.startsWith("#") ? targetSelector.slice(1) : "app"}">${html}</main>
    <script type="module" src="${scriptSrc}"></script>
  </body>
</html>`;
        };

        return this.get(path, async (req, res) => {
            const app = res.app || req?.app;

            // Enterprise Live Pages layer. If LiveServiceProvider registered
            // `live.pages`, let it render full-page Live and Live SDSPA layouts.
            // If it returns false, preserve the original legacy Router.live behavior below.
            const livePages = (() => {
                try { return app?.resolve?.("live.pages"); } catch { return null; }
            })();

            if (livePages && livePages.isEnabled?.() !== false && typeof livePages.renderLiveRoute === "function") {
                const handled = await livePages.renderLiveRoute({
                    req,
                    res,
                    path,
                    componentName,
                    Component,
                    options,
                    viewName,
                    key,
                    propsFactory,
                    pageDataFactory,
                    pageEnabled,
                    targetSelector,
                    scriptSrc,
                    title,
                });

                if (handled) return handled;
                if (res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded) return handled;
            }

            const live = app.resolve("live");

            // Register component if provided as class/function (safe even if repeated)
            if (typeof Component === "function") {
                live.register(componentName, Component);
            }

            const props = typeof propsFactory === "function" ? await propsFactory(req, res) : propsFactory || {};

            const pageData =
                typeof pageDataFactory === "function" ? await pageDataFactory(req, res) : pageDataFactory || {};

            //const html = await live.renderComponent(componentName, props);

            // Room (optional): string OR (req,res) => string
            let room = options?.room ?? null;

            if (typeof room === "function") {
                try {
                    room = room(req, res);
                } catch {
                    room = null;
                }
            }

            room = typeof room === "string" && room.trim() ? room.trim() : null;

            // Cookie header is important for persistScope="user" during SSR
            const cookie = req?.headers?.cookie || "";

            const html = await live.renderComponent(componentName, props, {
                room,
                cookie,
            });

            // If view:false, either send raw HTML or the full page shell
            if (viewName === false) {
                if (pageEnabled) {
                    const full = await renderShell({ html, req, res, props, pageData });
                    return res.send(full);
                }
                return res.send(html);
            }

            // Otherwise render a template and inject the component html under `key`
            return res.render(viewName, { ...pageData, [key]: html });
        });
    }

    /**
     * SDSPA (Server-Driven SPA) route.
     *
     * Router.app("/counter", Counter, {
     *   layout: "layouts.app",         // string | false | (req,res)=>string|false
     *   layoutOnSpa: true,             // if false: SPA navigations return component HTML only
     *   target: "#app",                // selector to swap
     *   title: "Counter",              // string | (req,res,props)=>string
     *   titleStrategy: "server",       // server | client
     *   morph: true,                   // boolean
     *   preserveScroll: true,          // boolean
     *   props: (req) => ({}),          // object | (req,res)=>object (can be async)
     *   head: "",                      // raw HTML tags for head (recommend marking with data-rn-head)
     *   layoutData: {},                // extra vars injected into layout render
     *   room: null,                    // optional room for persistScope="room"
     *   middleware: ["auth"],          // route-level middleware (router pipeline)
     *   status: 200,
     * })
     */
    app(path, ComponentClass, options = {}) {
        const routePath = String(path || "");
        if (!routePath.startsWith("/")) {
            throw new Error("Router.app(path, ...) expects a path starting with '/'.");
        }

        const routeMiddleware = options?.middleware;
        const handler = async (req, res) => {
            const app = req?.app || res?.app || this.app || null;
            let manager = null;
            try { manager = app?.resolve?.("sdspa.manager") || app?.resolve?.("sdspa"); }
            catch {}

            if (!manager || typeof manager.renderRoute !== "function") {
                const error = new Error(
                    "RawNode SDSPA is not registered. Register the canonical SdspaServiceProvider before declaring Router.sdspa(), Router.spa(), or Router.liveSpa() routes.",
                );
                error.name = "SdspaConfigurationError";
                error.code = "SDSPA_MANAGER_NOT_REGISTERED";
                throw error;
            }

            const result = await manager.renderRoute({
                req,
                res,
                router: this,
                routePath,
                ComponentClass,
                options,
            });
            if (result != null) return result;

            if (typeof options.fallback === "function") {
                return await options.fallback(req, res, {
                    router: this,
                    routePath,
                    ComponentClass,
                    options,
                });
            }

            const error = new Error(`RawNode SDSPA is disabled for route '${routePath}'.`);
            error.name = "SdspaConfigurationError";
            error.code = "SDSPA_ROUTE_DISABLED";
            throw error;
        };

        this.get(routePath, handler);
        this.meta({
            sdspa: true,
            sdspaVersion: 3,
            sdspaComponent: ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name || (typeof ComponentClass === "string" ? ComponentClass : null),
            sdspaTarget: options?.target || null,
            sdspaLayoutTarget: options?.layoutTarget || null,
            sdspaLayout: options?.layout ?? null,
            sdspaLayoutVersion: options?.layoutVersion ?? null,
            sdspaLayoutKey: options?.layoutKey || options?.layoutCompatibilityKey || null,
            sdspaAssets: options?.assets || null,
            sdspaModules: options?.modules || options?.pageModules || null,
            sdspaRegions: options?.regions || null,
            live: options?.live === true || options?.adapter === "live",
        });

        if (routeMiddleware) this.middleware(routeMiddleware);
        return this;
    }

    /**
     * SDSPA aliases.
     *
     * IMPORTANT:
     * When importing Router from "#Router" (Facade), the name `.app(...)` can collide
     * with the Facade's own `.app` accessor.
     *
     * Use Router.sdspa(...) (or Router.spa(...)) from route files to avoid the collision.
     */
    sdspa(path, ComponentClass, options = {}) {
        return this.app(path, ComponentClass, options);
    }

    // Short alias
    spa(path, ComponentClass, options = {}) {
        return this.app(path, ComponentClass, options);
    }

    /**
     * Full-page Live route alias. Uses layouts.live.app when Live Pages is installed.
     *
     * Router.livePage('/counter', Counter, { title: 'Counter' })
     */
    livePage(path, ComponentClass, options = {}) {
        return this.live(path, ComponentClass, {
            page: true,
            view: false,
            livePage: true,
            fullPage: true,
            mode: 'page',
            layout: options.layout ?? 'layouts.live.app',
            ...options,
        });
    }

    /**
     * Full-page Live + Server-Driven SPA route alias.
     *
     * Router.liveSpa('/counter', Counter, { title: 'Counter' })
     */
    liveSpa(path, ComponentClass, options = {}) {
        return this.sdspa(path, ComponentClass, {
            page: true,
            view: false,
            live: true,
            adapter: "live",
            livePage: true,
            fullPage: true,
            sdspa: true,
            spa: true,
            mode: "sdspa",
            layout: options.layout ?? "layouts.live.spa",
            target: options.target ?? "#app",
            layoutTarget: options.layoutTarget ?? "#rn-layout",
            ...options,
        });
    }

    /** Alias for Router.liveSpa(...). */
    liveSdspa(path, ComponentClass, options = {}) {
        return this.liveSpa(path, ComponentClass, options);
    }

    /**
     * Debug endpoint to list registered components.
     * Enable via env:
     *   LIVE_LIST=1  (or RAWNODE_LIVE_LIST=1)
     */
    liveList(path = "/__live/list", options = {}) {
        const routePath = String(path || "/__live/list");

        const parseBool = (v, d = false) => {
            if (v === undefined || v === null) return d;
            if (typeof v === "boolean") return v;
            const s = String(v).trim().toLowerCase();
            if (!s) return d;
            return s === "1" || s === "true" || s === "yes" || s === "on";
        };

        this.get(routePath, (req, res) => {
            const app = res?.app;

            // Opt-in in production; default off unless env says otherwise
            const enabled = parseBool(process.env.LIVE_LIST ?? process.env.RAWNODE_LIVE_LIST, false);

            if (!enabled && (process.env.NODE_ENV === "production" || process.env.APP_ENV === "production")) {
                return res.status(404).send("Not Found");
            }

            const registry = app?.resolve ? app.resolve("live.registry") : null;
            const keys = registry && typeof registry.list === "function" ? registry.list() : [];

            return res.json({ count: keys.length, components: keys });
        });

        if (options.middleware) this.middleware(options.middleware);
        return this;
    }

    head(path, ...handlers) {
        return this.add("HEAD", path, ...handlers);
    }

    static precomputedText(text, options = {}) {
        const status = options.status ?? 200;
        const buf = Buffer.isBuffer(text) ? text : Buffer.from(String(text), options.encoding || "utf8");

        const headers = Object.create(null);
        const optHeaders = options.headers;
        if (optHeaders) {
            for (const k in optHeaders) headers[k] = optHeaders[k];
        }

        if (headers["Content-Type"] == null && headers["content-type"] == null) {
            headers["Content-Type"] = options.contentType || "text/plain; charset=utf-8";
        }
        if (headers["Content-Length"] == null && headers["content-length"] == null) {
            headers["Content-Length"] = String(buf.length);
        }

        Object.freeze(headers);

        return function precomputed(req, res) {
            res.writeHead(status, headers);
            if (req.method === "HEAD") return res.end();
            res.end(buf);
        };
    }

    static precomputedJson(obj, options = {}) {
        const status = options.status ?? 200;
        const json = options.stringify ? options.stringify(obj) : JSON.stringify(obj);
        const buf = Buffer.from(json);

        const headers = Object.create(null);
        const optHeaders = options.headers;
        if (optHeaders) {
            for (const k in optHeaders) headers[k] = optHeaders[k];
        }

        if (headers["Content-Type"] == null && headers["content-type"] == null) {
            headers["Content-Type"] = options.contentType || "application/json; charset=utf-8";
        }
        if (headers["Content-Length"] == null && headers["content-length"] == null) {
            headers["Content-Length"] = String(buf.length);
        }

        Object.freeze(headers);

        return function precomputed(req, res) {
            res.writeHead(status, headers);
            if (req.method === "HEAD") return res.end();
            res.end(buf);
        };
    }

    getText(path, text, options) {
        return this.add("GET", path, Router.precomputedText(text, options)).raw();
    }

    getJson(path, obj, options) {
        return this.add("GET", path, Router.precomputedJson(obj, options)).raw();
    }
    add(method, path, ...handlers) {
        method = String(method || "").toUpperCase();

        // Express compatibility: allow path arrays
        if (Array.isArray(path)) {
            for (const p of path) this.add(method, p, ...handlers);
            return this;
        }

        const handlerList = flattenHandlers(handlers);
        if (!handlerList.length) {
            throw new Error(`Route "${method} ${path}" is missing a handler`);
        }

        const handler = handlerList.length === 1 ? handlerList[0] : handlerList;

        // Apply active group prefix + middleware + metadata
        let fullPath = path;
        let middleware = [];
        let namePrefix = "";
        let groupWhere = null;
        let groupMeta = null;

        if (this._groupStack.length) {
            for (const g of this._groupStack) {
                if (g.prefix) {
                    if (!fullPath.startsWith("/")) fullPath = "/" + fullPath;
                    fullPath = g.prefix + (fullPath === "/" ? "" : fullPath);
                }
                if (g.middleware && g.middleware.length) {
                    middleware = middleware.concat(g.middleware);
                }
                if (g.name) namePrefix = joinRouteNamePrefix(namePrefix, g.name);
                if (g.where) groupWhere = { ...(groupWhere || {}), ...g.where };
                if (g.meta) groupMeta = { ...(groupMeta || {}), ...g.meta };
            }
        }

        // Normalize path
        if (!fullPath.startsWith("/")) fullPath = "/" + fullPath;
        if (fullPath.length > 1 && fullPath.endsWith("/")) fullPath = fullPath.slice(0, -1);

        const route = {
            id: ++this._routeId,
            method,
            path: fullPath,
            handler,
            middleware,
            where: groupWhere,
            name: null,
            meta: groupMeta,
            _namePrefix: namePrefix,

            // internal
            _order: ++this._seq,
            _paramNames: extractParamNames(fullPath),
            _compiled: null,
            _controllerInstance: null,
            _controllerInstances: null,
            _ultra: null,
            _raw: false,
        };

        const tree = this._getTree(method);
        tree.insert(fullPath, route);

        this.routes.push(route);
        this._lastRoute = route;
        return this;
    }
    middleware(...middleware) {
        if (!this._lastRoute) return this;
        const list = flattenHandlers(middleware);
        if (list.length) this._lastRoute.middleware.push(...list);

        // Invalidate precompiled functions for this route
        this._lastRoute._compiled = null;
        this._lastRoute._ultra = null;
        this._lastRoute._raw = false;
        return this;
    }

    /**
     * Name the last added route (useful for URL generation).
     */
    name(name) {
        if (!this._lastRoute) return this;
        if (!name) return this;

        const fullName = joinRouteNamePrefix(this._lastRoute._namePrefix, name);
        this._lastRoute.name = fullName;
        this._namedRoutes.set(fullName, this._lastRoute);
        return this;
    }

    /**
     * Constrain a param by regex (checked at match-time).
     */
    where(param, pattern) {
        if (!this._lastRoute) return this;
        if (!param || !pattern) return this;

        const re = pattern instanceof RegExp ? pattern : new RegExp(String(pattern));
        if (!this._lastRoute.where) this._lastRoute.where = Object.create(null);
        this._lastRoute.where[param] = re;
        return this;
    }

    /**
     * Build a URL from a named route.
     */
    url(name, params = Object.create(null), query = null) {
        const route = this._namedRoutes.get(name);
        if (!route) throw new Error(`Unknown named route: ${name}`);

        let path = route.path;
        if (route._paramNames && route._paramNames.length) {
            for (const p of route._paramNames) {
                if (!(p in params)) {
                    throw new Error(`Missing param "${p}" for route "${name}"`);
                }
                path = path.replace(`:${p}`, encodeURIComponent(String(params[p])));
            }
        }

        if (query && typeof query === "object") {
            const qs = new URLSearchParams(query).toString();
            if (qs) path += `?${qs}`;
        }

        return path;
    }
    raw() {
        const lastRoute = this._lastRoute;
        if (!lastRoute) return this;

        if (Array.isArray(lastRoute.handler)) {
            throw new Error(
                `Router.raw() only supports a single function handler (not a handler chain/controller tuple) for ${lastRoute.method} ${lastRoute.path}`
            );
        }

        lastRoute._raw = true;
        lastRoute._compiled = null;
        lastRoute._ultra = this._compileUltra(lastRoute);
        return this;
    }

    // Alias
    ultra() {
        return this.raw();
    }

    prefix(prefix) {
        return new RouteRegistrar(this, { prefix });
    }

    namePrefix(prefix) {
        return new RouteRegistrar(this, { name: prefix });
    }

    alias(name, middleware) {
        if (!name) return this;
        this.middlewareMap[String(name)] = middleware;
        this._invalidateCompiledRoutes();
        return this;
    }

    aliases(map = {}) {
        for (const [name, middleware] of Object.entries(map || {})) this.alias(name, middleware);
        return this;
    }

    has(method, path) {
        const m = String(method || "GET").toUpperCase();
        const p = normalizeRoutePath(path);
        return this.routes.some((r) => r.method === m && r.path === p);
    }

    list(options = {}) {
        const includeHandler = options.handlers === true;
        return this.routes.map((r) => ({
            id: r.id,
            method: r.method,
            path: r.path,
            name: r.name || null,
            middleware: (r.middleware || []).map((m) => typeof m === "string" ? m : (m?.name || m?.constructor?.name || "anonymous")),
            where: r.where ? Object.keys(r.where) : [],
            raw: !!r._raw,
            usesSession: r._usesSession !== false,
            meta: r.meta || null,
            handler: includeHandler ? r.handler : undefined,
        }));
    }

    fallback(...handlers) {
        this.all("/*", ...handlers);
        this._lastRoute._fallback = true;
        this._fallbackRoute = this._lastRoute;
        return this;
    }

    usesSession(value = true) {
        if (!this._lastRoute) return this;
        this._lastRoute._usesSession = value !== false;
        return this;
    }

    withoutSession() {
        return this.usesSession(false);
    }

    meta(key, value) {
        if (!this._lastRoute) return this;
        if (!this._lastRoute.meta) this._lastRoute.meta = Object.create(null);
        if (key && typeof key === "object") Object.assign(this._lastRoute.meta, key);
        else if (key) this._lastRoute.meta[key] = value;
        return this;
    }

    route(name, params = Object.create(null), query = null) {
        return this.url(name, params, query);
    }

    resource(name, Controller, options = {}) {
        const base = normalizeRoutePath(options.path || name);
        const param = options.param || singularize(String(name).split('/').filter(Boolean).pop() || 'id');
        const routeName = options.name || String(name).replace(/^\/+|\/+$/g, '').replace(/\//g, '.');
        const only = options.only ? new Set(options.only) : null;
        const except = options.except ? new Set(options.except) : null;
        const api = options.api === true;

        const allow = (action) => (!only || only.has(action)) && (!except || !except.has(action)) && (options.strict === true || methodExists(Controller, action));
        const add = (verb, uri, action, suffix) => {
            if (!allow(action)) return;
            this[verb](uri, [Controller, action]).name(suffix ? `${routeName}.${suffix}` : routeName);
            if (options.middleware) this.middleware(options.middleware);
        };

        add('get', base, 'index', 'index');
        if (!api) add('get', `${base}/create`, 'create', 'create');
        add('post', base, 'store', 'store');
        add('get', `${base}/:${param}`, 'show', 'show');
        if (!api) add('get', `${base}/:${param}/edit`, 'edit', 'edit');
        add('put', `${base}/:${param}`, 'update', 'update');
        add('patch', `${base}/:${param}`, 'update', 'update');
        add('delete', `${base}/:${param}`, 'destroy', 'destroy');
        return this;
    }

    apiResource(name, Controller, options = {}) {
        return this.resource(name, Controller, { ...options, api: true });
    }

    group(options, callback) {
        const attrs = {
            prefix: normalizeRoutePrefix(options?.prefix || ""),
            middleware: options?.middleware
                ? Array.isArray(options.middleware)
                    ? options.middleware
                    : [options.middleware]
                : [],
            name: options?.name || options?.as || "",
            where: options?.where || null,
            meta: options?.meta || null,
        };

        this._groupStack.push(attrs);
        try {
            callback(this);
        } finally {
            this._groupStack.pop();
        }

        return this;
    }

    setMiddlewareMap(map) {
        this.middlewareMap = map || Object.create(null);
        // Aliases may change -> invalidate compiled pipelines
        for (const r of this.routes) r._compiled = null;
        return this;
    }

    /**
     * Match a route without dispatching it.
     * Returns a reusable object `{ handler, params }` or null.
     * WARNING: returned object is reused internally.
     */
    match(method, url) {
        method = String(method || "").toUpperCase();

        let tree = this._trees[method];
        // Optional: HEAD fallback to GET
        if (!tree && method === "HEAD") tree = this._trees.GET;
        if (!tree) return null;

        const path = this._fastPathFromUrl(url);
        const out = tree.search(path, this._matchOut);
        if (!out) return null;

        const route = out.handler;
        const params = out.params;

        if (route && route.where) {
            for (const [key, rule] of Object.entries(route.where)) {
                const val = params ? params[key] : undefined;
                if (val == null) return null;

                if (rule instanceof RegExp) {
                    if (!rule.test(String(val))) return null;
                } else if (typeof rule === "function") {
                    if (!rule(val, params, route)) return null;
                }
            }
        }

        return out;
    }

    /**
     * Dispatch the request to the found route.
     * `onError` is an optional error handler (fast path avoids Promise/async).
     */

    dispatch(req, res, onError) {
        const method = req.method;

        const match = this.match(method, req.url);
        if (!match) {
            const raw = rawResponseOf(res);
            if (!raw || !responseWritable(res)) return;
            raw.statusCode = 404;
            return typeof res?.end === "function" ? res.end("Not Found") : raw.end("Not Found");
        }

        const route = match.handler;
        const params = match.params || EMPTY_PARAMS;
        req.params = params;
        if (req && req.raw) req.raw.params = params;

        this.runRoute(
            route,
            req,
            res,
            onError ||
                ((err) => {
                    // Default error behavior if caller didn’t pass an error handler
                    try {
                        const raw = rawResponseOf(res);
                        if (responseWritable(res)) {
                            raw.statusCode = err?.statusCode || 500;
                        }
                        res.end("Internal Server Error");
                    } catch (_) {}
                })
        );
    }

    /**
     * Express-style Router middleware signature: router.handle(req, res, next)
     *
     * - If a route matches, we execute that route's compiled pipeline (which already
     *   includes router.use() layers registered before the route, param middleware,
     *   and route/group middleware).
     * - If no route matches, we still run matching router.use() layers (by prefix)
     *   and then fall through to next()/404.
     *
     * This makes Router usable as a "mounted" unit without forcing route cloning.
     * (Prefix-stripping mounts can be added later via a small wrapper.)
     */
    handle(req, res, next) {
        const rawReq = req && req.raw ? req.raw : req;
        const method = rawReq && rawReq.method ? String(rawReq.method).toUpperCase() : "GET";
        const url = rawReq && rawReq.url ? rawReq.url : "/";

        const match = this.match(method, url);

        // Matched route fast-path
        if (match) {
            const route = match.handler;
            const params = match.params || EMPTY_PARAMS;

            // Keep params readable from both wrapper and raw
            try {
                if (req) req.params = params;
                if (rawReq) rawReq.params = params;
            } catch {}

            const errorFn = (err) => {
                if (typeof next === "function") return next(err);
                try {
                    const raw = rawResponseOf(res);
                    if (responseWritable(res)) {
                        raw.statusCode = err?.statusCode || 500;
                        res.end("Internal Server Error");
                    }
                } catch (_) {}
            };

            return this.runRoute(route, req, res, errorFn);
        }

        // No route matched: run router-level use() middleware by prefix, then fallthrough
        const path = this._fastPathFromUrl(url);

        const stack = [];
        if (this._useLayers && this._useLayers.length) {
            for (const layer of this._useLayers) {
                if (!prefixMatchesRoute(layer.prefix, path)) continue;

                for (const spec of layer.middleware) {
                    const mw = this._resolveMiddlewareRef(spec);
                    if (mw && typeof mw.handle === "function") {
                        stack.push((rq, rs, nx) => mw.handle(rq, rs, nx));
                    } else if (mw) {
                        stack.push(mw);
                    }
                }
            }
        }

        if (!stack.length) {
            if (typeof next === "function") return next();
            const raw = rawResponseOf(res);
            if (responseWritable(res)) {
                raw.statusCode = 404;
                res.end("Not Found");
            }
            return;
        }

        const runner = composeHandlers(stack);

        return runner(req, res, (err) => {
            if (err) {
                if (typeof next === "function") return next(err);
                try {
                    const raw = rawResponseOf(res);
                    if (responseWritable(res)) {
                        raw.statusCode = err?.statusCode || 500;
                        res.end("Internal Server Error");
                    }
                } catch (_) {}
                return;
            }

            if (typeof next === "function") return next();

            const raw = rawResponseOf(res);
            if (responseWritable(res)) {
                raw.statusCode = 404;
                res.end("Not Found");
            }
        });
    }

    /**
     * Execute a matched route record (the object stored in the Trie).
     * Kernel uses this to dispatch without re-matching.
     *
     * Supports:
     *  - ultra/raw routes via route._ultra (raw req/res handler, no middleware)
     *  - compiled pipeline routes via route._compiled (middleware + handler chain)
     *
     * @param {object} route
     * @param {any} req  (Request wrapper OR Node IncomingMessage)
     * @param {any} res  (Response wrapper OR Node ServerResponse)
     * @param {(err:any, req?:any, res?:any)=>void} [onError]
     */
    runRoute(route, req, res, onError) {
        const errorFn =
            typeof onError === "function"
                ? (err) => onError(err, req, res)
                : (err) => {
                      // Minimal fallback (Kernel normally provides a real onError)
                      try {
                          const raw = rawResponseOf(res);
                          if (!responseWritable(res)) return;
                          raw.statusCode = err?.statusCode || 500;
                          raw.end("Internal Server Error");
                      } catch (_) {}
                  };

        if (!route) {
            return errorFn(new Error("Router.runRoute() called without a route"));
        }

        // Publish the exact matched route record on both wrappers before any
        // middleware/controller runs. Response.render() and the canonical SDSPA
        // manager use this immutable registration metadata to guarantee that
        // direct-document and navigation responses describe the same page.
        try {
            if (req) req.route = route;
            if (req?.raw) req.raw.route = route;
            if (res) {
                if (!res.locals || typeof res.locals !== "object") res.locals = Object.create(null);
                res.locals.__rnRoute = route;
            }
        } catch {}

        // Ultra/raw fast path
        if (typeof route._ultra === "function") {
            const rawReq = req && req.raw ? req.raw : req;
            const rawRes = rawResponseOf(res);
            if (!rawRes) return;
            const app = (req && req.app) || (rawReq && rawReq.app) || null;
            const params = (req && req.params) || (rawReq && rawReq.params) || null;

            try {
                return route._ultra(rawReq, rawRes, app, params);
            } catch (e) {
                return errorFn(e);
            }
        }

        // Lazy compile the route pipeline once, then reuse
        let compiled = route._compiled;
        if (typeof compiled !== "function") {
            try {
                compiled = route._compiled = this._compileRoute(route);
            } catch (e) {
                return errorFn(e);
            }
        }

        try {
            return compiled(req, res, errorFn);
        } catch (e) {
            return errorFn(e);
        }
    }

    // ---- Internals ----
    _invalidateCompiledRoutes() {
        for (const r of this.routes) {
            r._compiled = null;
            if (r._raw) {
                r._ultra = this._compileUltra(r);
            } else {
                r._ultra = null;
            }
        }
    }

    _resolveMiddlewareRef(ref) {
        if (typeof ref === "string") {
            const parsed = normalizeMiddlewareRef(ref);
            let mw = this.middlewareMap && this.middlewareMap[parsed.exact];

            if (!mw && parsed.name !== parsed.exact) {
                mw = this.middlewareMap && this.middlewareMap[parsed.name];
                if (mw && parsed.params.length) {
                    if (typeof mw.withParameters === "function") return mw.withParameters(...parsed.params);
                    if (typeof mw.factory === "function") return mw.factory(...parsed.params);
                    if (typeof mw === "function" && mw.middlewareFactory === true) return mw(...parsed.params);
                }
            }

            if (!mw) throw new Error(`Unknown middleware alias: ${ref}`);
            return mw;
        }
        return ref;
    }

    _mount(prefix, subRouter) {
        const base = normalizeUsePrefix(prefix);

        // Merge middleware alias maps (do not overwrite existing keys)
        if (subRouter && subRouter.middlewareMap) {
            for (const [k, v] of Object.entries(subRouter.middlewareMap)) {
                if (!(k in this.middlewareMap)) this.middlewareMap[k] = v;
            }
        }

        // Copy routes (and bake sub-router use/param middleware into each copied route)
        for (const r of subRouter.routes) {
            const newPath = base === "/" ? r.path : base + (r.path === "/" ? "" : r.path);

            // Bake sub-router's `use()` middleware (registered before this route)
            const baked = [];
            if (subRouter._useLayers && subRouter._useLayers.length) {
                for (const layer of subRouter._useLayers) {
                    if (layer.order < r._order && prefixMatchesRoute(layer.prefix, r.path)) {
                        baked.push(...layer.middleware);
                    }
                }
            }

            // Bake sub-router param middleware for params in this route
            const paramNames = extractParamNames(r.path);
            if (subRouter._paramHandlers && paramNames.length) {
                for (const p of paramNames) {
                    const fns = subRouter._paramHandlers[p];
                    if (!fns || !fns.length) continue;
                    baked.push((req, res, next) => {
                        const value = req.params ? req.params[p] : undefined;
                        let i = 0;
                        const run = (err) => {
                            if (err) return next(err);
                            const fn = fns[i++];
                            if (!fn) return next();
                            try {
                                const out = fn(req, res, run, value, p);
                                if (isPromise(out)) out.catch(run);
                            } catch (e) {
                                run(e);
                            }
                        };
                        run();
                    });
                }
            }

            const clone = {
                id: ++this._routeId,
                method: r.method,
                path: newPath,
                handler: r.handler,
                middleware: baked.concat(Array.isArray(r.middleware) ? r.middleware : []),
                where: r.where ? { ...r.where } : null,
                name: r.name || null,

                _order: ++this._seq,
                _paramNames: extractParamNames(newPath),
                _compiled: null,
                _controllerInstance: null,
                _controllerInstances: null,
                _ultra: null,
                _raw: !!r._raw,
            };

            const tree = this._getTree(clone.method);
            tree.insert(newPath, clone);
            this.routes.push(clone);

            if (clone.name) this._namedRoutes.set(clone.name, clone);
        }

        this._lastRoute = null;
        this._invalidateCompiledRoutes();
        return this;
    }

    _getTree(method) {
        let t = this._trees[method];
        if (!t) t = this._trees[method] = new Trie();
        return t;
    }

     _fastPathFromUrl(url) {
        // url looks like "/path?x=1"
        const q = url.indexOf("?");
        let path = q === -1 ? url : url.slice(0, q);

        // Registration already normalizes trailing slashes, so request matching should mirror it.
        if (path.length > 1 && path.endsWith("/")) {
            path = path.replace(/\/+$/, "");
            if (!path) path = "/";
        }

        return path || "/";
    }

    

    _applyGroupPrefix(path) {
        let p = path || "/";
        if (p.charCodeAt(0) !== 47 /* '/' */) p = "/" + p;

        if (this._groupStack.length === 0) return p;

        let prefix = "";
        for (let i = 0; i < this._groupStack.length; i++) {
            const pre = this._groupStack[i].prefix;
            if (!pre) continue;
            prefix += pre.charCodeAt(0) === 47 ? pre : "/" + pre;
        }

        // Avoid double slashes at join
        if (prefix.endsWith("/") && p.startsWith("/")) prefix = prefix.slice(0, -1);

        return prefix + p;
    }

    _collectGroupMiddleware() {
        if (this._groupStack.length === 0) return null;

        let total = 0;
        for (let i = 0; i < this._groupStack.length; i++) total += this._groupStack[i].middleware.length;
        if (total === 0) return null;

        const out = new Array(total);
        let k = 0;
        for (let i = 0; i < this._groupStack.length; i++) {
            const arr = this._groupStack[i].middleware;
            for (let j = 0; j < arr.length; j++) out[k++] = arr[j];
        }
        return out;
    }

    _compileUltra(route) {
        // Only raw + no middleware + plain function handler (no controller arrays)
        if (route._raw !== true) return null;
        if (route.middleware && route.middleware.length) return null;

        const h = route.handler;
        if (typeof h !== "function") return null;
        if (Array.isArray(h)) return null;

        return (rawReq, rawRes, app, params) => {
            rawReq.app = app;
            rawReq.params = params;

            try {
                const r = h(rawReq, rawRes);
                // If user made it async / thenable, avoid unhandled rejections
                if (r && typeof r.then === "function") {
                    r.catch(() => {
                        try {
                            if (!rawRes.headersSent) {
                                rawRes.statusCode = 500;
                                rawRes.end(ULTRA_INTERNAL_ERROR);
                            }
                        } catch (_) {}
                    });
                }
            } catch (_) {
                try {
                    if (!rawRes.headersSent) {
                        rawRes.statusCode = 500;
                        rawRes.end(ULTRA_INTERNAL_ERROR);
                    }
                } catch (_) {}
            }
        };
    }
    _compileRoute(route) {
        const stack = [];

        // Router-level use() layers registered BEFORE this route (Express-like ordering)
        if (this._useLayers && this._useLayers.length) {
            for (const layer of this._useLayers) {
                if (layer.order >= route._order) continue;
                if (!prefixMatchesRoute(layer.prefix, route.path)) continue;

                for (const spec of layer.middleware) {
                    const mw = this._resolveMiddlewareRef(spec);
                    if (mw && typeof mw.handle === "function") {
                        stack.push((req, res, next) => mw.handle(req, res, next));
                    } else if (mw) {
                        stack.push(mw);
                    }
                }
            }
        }

        // Param middleware (router.param)
        if (this._paramHandlers && route._paramNames && route._paramNames.length) {
            for (const p of route._paramNames) {
                const fns = this._paramHandlers[p];
                if (!fns || !fns.length) continue;

                stack.push((req, res, next) => {
                    const value = req.params ? req.params[p] : undefined;
                    let i = 0;
                    const run = (err) => {
                        if (err) return next(err);
                        const fn = fns[i++];
                        if (!fn) return next();
                        try {
                            const out = fn(req, res, run, value, p);
                            if (isPromise(out)) out.catch(run);
                        } catch (e) {
                            run(e);
                        }
                    };
                    run();
                });
            }
        }

        // Route middleware (group + per-route)
        if (route.middleware && route.middleware.length) {
            for (const spec of flattenHandlers(route.middleware)) {
                const mw = this._resolveMiddlewareRef(spec);
                if (mw && typeof mw.handle === "function") {
                    stack.push((req, res, next) => mw.handle(req, res, next));
                } else if (mw) {
                    stack.push(mw);
                }
            }
        }

        // Route handler(s)
        stack.push(this._compileHandler(route));

        const runner = composeHandlers(stack);

        return (req, res, onError) => {
            runner(req, res, (err) => {
                if (err) return onError(err);

                // Default fallthrough (keeps existing behavior)
                // Default fallthrough (keeps existing behavior)
                const raw = rawResponseOf(res);
                if (responseWritable(res)) {
                    raw.statusCode = 404;
                    if (typeof res?.end === "function") res.end("Not Found");
                    else raw.end("Not Found");
                }
            });
        };
    }
 

        _compileHandler(route) {
        const resolveControllerDependencies = (Controller) => {
            if (Array.isArray(Controller.dependencies)) return Controller.dependencies;
            if (Array.isArray(Controller.inject)) return Controller.inject;

            // RawNode-friendly alias used by your LabController.
            if (Array.isArray(Controller.properties)) return Controller.properties;

            return null;
        };

        const makeControllerInstance = (Controller, req) => {
            const app = req?.app;
            const deps = resolveControllerDependencies(Controller);

            // Container-powered constructor injection:
            //   static properties = ['Mongo', 'storage']
            //   constructor(Mongo, storage) {}
            if (deps && deps.length) {
                if (!app || typeof app.resolve !== "function") {
                    throw new Error(
                        `Controller ${Controller?.name || "Controller"} declares dependencies, but req.app.resolve() is not available.`
                    );
                }

                const args = deps.map((key) => {
                    try {
                        return app.resolve(key);
                    } catch (error) {
                        throw new Error(
                            `Could not resolve controller dependency [${String(key)}] for ${Controller?.name || "Controller"}: ${error.message}`
                        );
                    }
                });

                return new Controller(...args);
            }

            // Preserve older RawNode convention:
            //   constructor(app) {}
            if (Controller.length > 0) {
                return new Controller(app);
            }

            return new Controller();
        };

        const compileOne = (ref, isPrimary = false) => {
            // Controller tuple: [ControllerClass, "methodName"]
            if (Array.isArray(ref) && ref.length === 2 && typeof ref[1] === "string") {
                const [Controller, action] = ref;

                return (req, res, next) => {
                    const deps = resolveControllerDependencies(Controller);

                    /**
                     * Dependency-aware controllers are created per request.
                     *
                     * This is safer because future controllers may inject request-scoped
                     * services such as request, response, auth, tenant, session, etc.
                     *
                     * Controllers without explicit dependencies keep the existing route-level
                     * cache behavior for backward compatibility.
                     */
                    let instance;

                    if (deps && deps.length) {
                        instance = makeControllerInstance(Controller, req);
                    } else if (isPrimary) {
                        if (!route._controllerInstance) {
                            route._controllerInstance = makeControllerInstance(Controller, req);
                        }
                        instance = route._controllerInstance;
                    } else {
                        if (!route._controllerInstances) route._controllerInstances = new WeakMap();
                        if (!route._controllerInstances.has(Controller)) {
                            route._controllerInstances.set(Controller, makeControllerInstance(Controller, req));
                        }
                        instance = route._controllerInstances.get(Controller);
                    }

                    if (!instance || typeof instance[action] !== "function") {
                        throw new Error(`Controller action not found: ${Controller?.name || "Controller"}.${action}()`);
                    }

                    // Enterprise controller integration. Base controllers may own
                    // action middleware, one-time boot hooks, result normalization,
                    // cancellation checks, and controller lifecycle instrumentation.
                    // Controllers that do not implement these hooks keep the exact
                    // legacy direct-dispatch behavior.
                    if (typeof instance.setApplication === "function") {
                        instance.setApplication(req?.app);
                    }

                    if (typeof instance.__callAction === "function") {
                        return instance.__callAction(action, req, res, next);
                    }

                    return instance[action](req, res, next);
                };
            }

            if (typeof ref === "function") return ref;

            throw new Error("Invalid route handler: expected function or [Controller, action]");
        };

        // Handler chain support
        if (Array.isArray(route.handler) && !(route.handler.length === 2 && typeof route.handler[1] === "string")) {
            const chain = flattenHandlers(route.handler);
            const compiled = chain.map((h) => compileOne(h, false));
            return composeHandlers(compiled);
        }

        return compileOne(route.handler, true);
    }
}
``````

**Action**: Replace it with:

**Payload**:

``````js
"use strict";

// src/http/Router.js

import { Trie } from "./routing/Trie.js";
import { RouteRegistrar } from "./routing/RouteRegistrar.js";

const EMPTY_PARAMS = Object.freeze(Object.create(null));

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"];

function isPromise(v) {
    return v && typeof v.then === "function";
}

function rawResponseOf(res) {
    if (!res) return null;
    if ("raw" in Object(res)) {
        const raw = res.raw;
        return raw && typeof raw.end === "function" ? raw : null;
    }
    return typeof res.end === "function" ? res : null;
}

function responseWritable(res) {
    const raw = rawResponseOf(res);
    return !!raw && !raw.headersSent && !raw.destroyed && !raw.closed && !raw.writableEnded && !raw.writableFinished;
}

function invokeTrackedHandler(res, invoke, onRejected) {
    const release = typeof res?._beginAsync === "function" ? res._beginAsync() : () => {};

    try {
        const value = invoke();
        if (!isPromise(value)) {
            release();
            return value;
        }

        const handled = Promise.resolve(value).catch(onRejected);
        Promise.resolve(handled).then(release, release);
        return handled;
    } catch (error) {
        release();
        return onRejected(error);
    }
}

// Flatten nested handler arrays, BUT treat controller tuples like [ControllerClass, "method"] as a single item.
function flattenHandlers(list) {
    const out = [];
    const stack = Array.isArray(list) ? list.slice() : [list];
    while (stack.length) {
        const item = stack.shift();
        if (Array.isArray(item) && !(item.length === 2 && typeof item[1] === "string")) {
            // Nested handler array: flatten
            stack.unshift(...item);
        } else if (item != null) {
            out.push(item);
        }
    }
    return out;
}

const PARAM_NAME_RE = /:([A-Za-z0-9_]+)/g;
function extractParamNames(path) {
    const names = [];
    let m;
    while ((m = PARAM_NAME_RE.exec(path))) names.push(m[1]);
    return names;
}

function normalizeUsePrefix(prefix) {
    if (!prefix) return "/";
    if (prefix === "/") return "/";
    // ensure leading slash, no trailing slash
    let p = prefix.startsWith("/") ? prefix : `/${prefix}`;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
}

function prefixMatchesRoute(prefix, routePath) {
    const p = normalizeUsePrefix(prefix);
    if (p === "/") return true;
    if (!routePath.startsWith(p)) return false;
    const nextChar = routePath.charAt(p.length);
    return nextChar === "" || nextChar === "/"; // "/api" matches "/api" and "/api/*", not "/apix"
}

function joinRouteNamePrefix(prefix, name) {
    const p = String(prefix || "");
    const n = String(name || "");
    if (!p) return n;
    if (!n) return p;
    return p.endsWith(".") || n.startsWith(".") ? p + n : p + "." + n;
}

function normalizeRoutePrefix(prefix) {
    if (!prefix) return "";
    let p = String(prefix);
    if (!p.startsWith("/")) p = "/" + p;
    return p.length > 1 ? p.replace(/\/+$/g, "") : p;
}

function methodExists(Controller, action) {
    if (!Controller) return false;
    const proto = typeof Controller === "function" ? Controller.prototype : Controller;
    return !!proto && typeof proto[action] === "function";
}

function normalizeMiddlewareRef(ref) {
    if (typeof ref !== "string") return { exact: ref, name: ref, params: [] };
    const exact = ref;
    const i = ref.indexOf(":");
    if (i === -1) return { exact, name: ref, params: [] };
    const name = ref.slice(0, i);
    const params = ref.slice(i + 1).split(",").map((x) => x.trim()).filter(Boolean);
    return { exact, name, params };
}

// Express-like handler chain composer (supports error middleware by arity 4).
function composeHandlers(handlers) {
    const fns = flattenHandlers(handlers);
    return function composed(req, res, next) {
        let idx = 0;
        const dispatch = (err) => {
            if (idx >= fns.length) return next ? next(err) : undefined;
            const fn = fns[idx++];
            try {
                if (err) {
                    if (typeof fn === "function" && fn.length === 4) {
                        invokeTrackedHandler(res, () => fn(err, req, res, dispatch), dispatch);
                    } else {
                        dispatch(err);
                    }
                    return;
                }
                if (typeof fn === "function" && fn.length === 4) return dispatch(); // skip error middleware
                invokeTrackedHandler(res, () => fn(req, res, dispatch), dispatch);
            } catch (e) {
                dispatch(e);
            }
        };
        dispatch();
    };
}

function normalizeRoutePath(path) {
    let p = String(path || "/");
    if (!p.startsWith("/")) p = "/" + p;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
}

function singularize(value) {
    const s = String(value || "id");
    if (s.endsWith("ies")) return s.slice(0, -3) + "y";
    if (s.endsWith("s") && s.length > 1) return s.slice(0, -1);
    return s || "id";
}

function isPlainRecord(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function mergeSdspaOptions(current = {}, patch = {}) {
    const output = { ...(isPlainRecord(current) ? current : {}) };
    for (const [key, value] of Object.entries(isPlainRecord(patch) ? patch : {})) {
        if (value === undefined) continue;
        if (
            isPlainRecord(value) &&
            isPlainRecord(output[key]) &&
            ["cache", "prefetch", "transition", "history", "focus", "scroll", "security", "metadata", "meta"].includes(key)
        ) {
            output[key] = { ...output[key], ...value };
            continue;
        }
        output[key] = value;
    }
    return output;
}

function sdspaMetaFromOptions(options = {}, source = null) {
    const component = source?.key || source?.componentName || source?.name || (typeof source === "string" ? source : null);
    const values = {
        sdspaComponent: component,
        sdspaApplication: options.application ?? options.appId,
        sdspaShell: options.shell,
        sdspaTarget: options.target,
        sdspaLayoutTarget: options.layoutTarget,
        sdspaLayout: options.layout,
        sdspaLayoutVersion: options.layoutVersion,
        sdspaLayoutKey: options.layoutKey ?? options.layoutCompatibilityKey,
        sdspaBuild: options.buildId,
        sdspaAssets: options.assets,
        sdspaModules: options.modules ?? options.pageModules,
        sdspaRegions: options.regions,
    };
    const meta = {
        sdspa: true,
        sdspaVersion: 3,
        live: options.live === true || options.adapter === "live",
    };
    for (const [key, value] of Object.entries(values)) {
        if (value !== undefined && value !== null) meta[key] = value;
    }
    return meta;
}

function syncSdspaRoute(route, patch = null) {
    if (!route) return null;
    if (patch) route._sdspaOptions = mergeSdspaOptions(route._sdspaOptions, patch);
    route.meta = {
        ...(route.meta || {}),
        ...sdspaMetaFromOptions(route._sdspaOptions || {}, route._sdspaSource),
    };
    return route;
}

function mergeRouteMeta(left, right) {
    const output = { ...(left || {}), ...(right || {}) };
    if (left?.sdspaDefaults || right?.sdspaDefaults) {
        output.sdspaDefaults = mergeSdspaOptions(left?.sdspaDefaults, right?.sdspaDefaults);
    }
    return output;
}

function sdspaGroupOptions(options = {}) {
    const {
        prefix,
        middleware,
        name,
        as,
        where,
        meta,
        application,
        appId,
        ...defaults
    } = options || {};
    const selectedApplication = application ?? appId ?? null;
    return {
        prefix,
        middleware,
        name,
        as,
        where,
        meta: {
            ...(meta || {}),
            ...(selectedApplication ? { sdspaApplication: selectedApplication } : {}),
            sdspaDefaults: mergeSdspaOptions(meta?.sdspaDefaults, {
                ...defaults,
                ...(selectedApplication ? { application: selectedApplication } : {}),
            }),
        },
    };
}

const ULTRA_INTERNAL_ERROR = Buffer.from("Internal Server Error");

/**
 * Ultra-fast Router:
 * - Per-method Trie (GET/POST/...)
 * - O(1) static route matches (via Trie.staticRoutes)
 * - No regex compilation in the hot path
 * - Group prefix/middleware applied at registration time (no post-mutation loop)
 * - Route pipeline compiled lazily once (first hit) and reused
 */
export class Router {
    constructor() {
        this.routes = [];
        this.middlewareMap = Object.create(null);

        this._trees = Object.create(null); // method -> Trie
        this._groupStack = [];

        // Express-like additions
        this._seq = 0; // monotonically increasing registration order
        this._routeId = 0; // internal route id counter

        this._useLayers = []; // [{ prefix, middleware[], order }]
        this._paramHandlers = Object.create(null); // { [paramName]: fn[] }
        this._namedRoutes = new Map(); // name -> route
        this._lastRoute = null;
        this._fallbackRoute = null;

        // Reusable output object to avoid per-request allocations from Trie.search()
        // NOTE: This object is reused; consumers must copy out handler/params immediately.
        this._matchOut = { handler: null, params: null };
    }

    // ---- Public API ----
    get(path, ...handlers) {
        return this.add("GET", path, ...handlers);
    }

    post(path, ...handlers) {
        return this.add("POST", path, ...handlers);
    }

    put(path, ...handlers) {
        return this.add("PUT", path, ...handlers);
    }

    patch(path, ...handlers) {
        return this.add("PATCH", path, ...handlers);
    }

    delete(path, ...handlers) {
        return this.add("DELETE", path, ...handlers);
    }

    options(path, ...handlers) {
        return this.add("OPTIONS", path, ...handlers);
    }

    head(path, ...handlers) {
        return this.add("HEAD", path, ...handlers);
    }

    /**
     * Express-style: register the same handler(s) for all HTTP methods.
     */
    all(path, ...handlers) {
        for (const method of HTTP_METHODS) {
            this.add(method, path, ...handlers);
        }
        return this;
    }

    /**
     * Express-style middleware registration.
     *
     * Note: Unlike Express, RawNode's Router is route-trie based; middleware added via `use()`
     * is applied to matching *routes* (not unmatched URLs), and ordering is respected for
     * middleware registered *before* a route is added.
     *
     * Supported:
     *   router.use(fn)
     *   router.use(fn1, fn2, ...)
     *   router.use("/prefix", fn)
     *   router.use("/prefix", fn1, fn2, ...)
     *   router.use("/prefix", otherRouter)   (mount)
     */
    use(...args) {
        if (!args.length) return this;

        let prefix = "/";
        let rest = args;

        if (typeof args[0] === "string") {
            prefix = normalizeUsePrefix(args[0]);
            rest = args.slice(1);
        }

        if (!rest.length) return this;

        // Mounting another Router
        if (rest.length === 1 && rest[0] instanceof Router) {
            return this._mount(prefix, rest[0]);
        }

        const middleware = flattenHandlers(rest);
        if (!this._useLayers) this._useLayers = [];

        this._useLayers.push({
            prefix,
            middleware,
            order: ++this._seq,
        });

        // Only routes added AFTER this use() should be affected automatically;
        // but in case there are already-compiled routes (e.g., hot reload), invalidate.
        this._invalidateCompiledRoutes();
        return this;
    }

    /**
     * Express-style param middleware: router.param("id", fn)
     * fn signature: (req, res, next, value, name)
     */
    param(name, ...fns) {
        if (!name) return this;
        const list = flattenHandlers(fns).filter((fn) => typeof fn === "function");
        if (!list.length) return this;

        if (!this._paramHandlers) this._paramHandlers = Object.create(null);
        if (!this._paramHandlers[name]) this._paramHandlers[name] = [];
        this._paramHandlers[name].push(...list);

        this._invalidateCompiledRoutes();
        return this;
    }

    /**
     * Express-style route builder: router.route("/x").get(...).post(...)
     */
    route(path) {
        const router = this;
        const builder = {
            get: (...h) => (router.get(path, ...h), builder),
            post: (...h) => (router.post(path, ...h), builder),
            put: (...h) => (router.put(path, ...h), builder),
            patch: (...h) => (router.patch(path, ...h), builder),
            delete: (...h) => (router.delete(path, ...h), builder),
            options: (...h) => (router.options(path, ...h), builder),
            head: (...h) => (router.head(path, ...h), builder),
            all: (...h) => (router.all(path, ...h), builder),
            middleware: (...m) => (router.middleware(...m), builder),
            name: (n) => (router.name(n), builder),
            where: (param, pattern) => (router.where(param, pattern), builder),
            raw: () => (router.raw(), builder),
        };
        return builder;
    }

    /**
     * Live full-page integration sugar:
     *
     * Router.live('counter', Counter, {
     *   path: '/counter-test',
     *   view: 'counter_page',
     *   props: { count: 0 },
     *   register: true,        // default true
     *   middleware: [ ... ]     // optional
     * })
     *
     * In the view, you can do:
     *   @live('counter', { count: 0 })
     * or (if you want Router to provide vars):
     *   @live(liveKey, liveProps)
     */
    live(nameOrPath, ComponentOrName, options = {}) {
        const toKebab = (s) =>
            String(s || "")
                .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
                .replace(/[_\s]+/g, "-")
                .replace(/-+/g, "-")
                .toLowerCase();

        const normalizeKey = (key) => {
            // support dot-names: "admin.userTable" -> "admin.user-table"
            const parts = String(key || "")
                .split(".")
                .map((p) => p.trim())
                .filter(Boolean);
            return parts.map(toKebab).join(".");
        };

        const isPathFirst = typeof nameOrPath === "string" && nameOrPath.trim().startsWith("/");

        let componentName = "";
        let Component = ComponentOrName;
        let path = "";

        // ------------------------------------------------------------
        // Overload support:
        //
        // 1) Existing: Router.live('counter', Counter, { path, view, key, props })
        //
        // 2) New:      Router.live('/counter', Counter, { props })
        // 3) New:      Router.live('/counter', 'Counter', { props })
        // ------------------------------------------------------------
        if (isPathFirst) {
            path = nameOrPath.trim();

            if (typeof ComponentOrName === "string") {
                componentName = normalizeKey(ComponentOrName);
                Component = null; // string means "already registered"
            } else if (typeof ComponentOrName === "function") {
                const hinted =
                    options.name || ComponentOrName.componentName || ComponentOrName.key || ComponentOrName.name;

                componentName = normalizeKey(hinted);
            } else {
                throw new Error(
                    "Router.live(path, Component) expects a component class/function or a registered name string."
                );
            }

            if (!componentName) {
                throw new Error(
                    "Router.live(path, Component) could not infer component name. Pass { name: 'counter' }."
                );
            }

            // In path-first mode, default to full-page HTML (no view file needed)
            if (options.view === undefined) options.view = false;
            if (options.page === undefined) options.page = true;
        } else {
            // Existing behavior (name-first)
            componentName = normalizeKey(nameOrPath);
            if (!componentName) throw new Error("Router.live(name, ...) missing component name.");

            const segs = componentName.split(".").filter(Boolean);
            const defaultPath = "/" + segs.join("/"); // "admin.user-table" -> "/admin/user-table"
            path = options.path || options.uri || defaultPath;
        }

        const segs = componentName.split(".").filter(Boolean);

        // Match existing defaults, but dot-safe:
        const defaultView = segs.join("_") + "_page";
        const defaultKey = segs[segs.length - 1] || "component";

        const viewName = options.view === false ? false : options.view || defaultView;

        const key = options.key || defaultKey;

        const propsFactory =
            options.props !== undefined ? options.props : options.data !== undefined ? options.data : {};

        const pageDataFactory = options.pageData || {};

        const pageEnabled = Boolean(options.page);

        // Full-page shell defaults (only used when view:false AND page:true)
        const scriptSrc = options.script || "/assets/js/live.js";
        const title = options.title || (segs[segs.length - 1] ? segs[segs.length - 1] : "Live");
        const targetSelector = options.target || "#app";

        const renderShell = async ({ html, req, res, props, pageData }) => {
            // If user provides a shell function, let them fully control HTML:
            if (typeof options.shell === "function") {
                return await options.shell({ html, req, res, props, pageData, component: componentName });
            }

            // If shell explicitly disabled, return raw component HTML only
            if (options.shell === false) return html;

            // Default minimal page shell:
            return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${String(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <main id="${targetSelector.startsWith("#") ? targetSelector.slice(1) : "app"}">${html}</main>
    <script type="module" src="${scriptSrc}"></script>
  </body>
</html>`;
        };

        return this.get(path, async (req, res) => {
            const app = res.app || req?.app;

            // Enterprise Live Pages layer. If LiveServiceProvider registered
            // `live.pages`, let it render full-page Live and Live SDSPA layouts.
            // If it returns false, preserve the original legacy Router.live behavior below.
            const livePages = (() => {
                try { return app?.resolve?.("live.pages"); } catch { return null; }
            })();

            if (livePages && livePages.isEnabled?.() !== false && typeof livePages.renderLiveRoute === "function") {
                const handled = await livePages.renderLiveRoute({
                    req,
                    res,
                    path,
                    componentName,
                    Component,
                    options,
                    viewName,
                    key,
                    propsFactory,
                    pageDataFactory,
                    pageEnabled,
                    targetSelector,
                    scriptSrc,
                    title,
                });

                if (handled) return handled;
                if (res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded) return handled;
            }

            const live = app.resolve("live");

            // Register component if provided as class/function (safe even if repeated)
            if (typeof Component === "function") {
                live.register(componentName, Component);
            }

            const props = typeof propsFactory === "function" ? await propsFactory(req, res) : propsFactory || {};

            const pageData =
                typeof pageDataFactory === "function" ? await pageDataFactory(req, res) : pageDataFactory || {};

            //const html = await live.renderComponent(componentName, props);

            // Room (optional): string OR (req,res) => string
            let room = options?.room ?? null;

            if (typeof room === "function") {
                try {
                    room = room(req, res);
                } catch {
                    room = null;
                }
            }

            room = typeof room === "string" && room.trim() ? room.trim() : null;

            // Cookie header is important for persistScope="user" during SSR
            const cookie = req?.headers?.cookie || "";

            const html = await live.renderComponent(componentName, props, {
                room,
                cookie,
            });

            // If view:false, either send raw HTML or the full page shell
            if (viewName === false) {
                if (pageEnabled) {
                    const full = await renderShell({ html, req, res, props, pageData });
                    return res.send(full);
                }
                return res.send(html);
            }

            // Otherwise render a template and inject the component html under `key`
            return res.render(viewName, { ...pageData, [key]: html });
        });
    }

    /**
     * SDSPA (Server-Driven SPA) route.
     *
     * Router.app("/counter", Counter, {
     *   layout: "layouts.app",         // string | false | (req,res)=>string|false
     *   layoutOnSpa: true,             // if false: SPA navigations return component HTML only
     *   target: "#app",                // selector to swap
     *   title: "Counter",              // string | (req,res,props)=>string
     *   titleStrategy: "server",       // server | client
     *   morph: true,                   // boolean
     *   preserveScroll: true,          // boolean
     *   props: (req) => ({}),          // object | (req,res)=>object (can be async)
     *   head: "",                      // raw HTML tags for head (recommend marking with data-rn-head)
     *   layoutData: {},                // extra vars injected into layout render
     *   room: null,                    // optional room for persistScope="room"
     *   middleware: ["auth"],          // route-level middleware (router pipeline)
     *   status: 200,
     * })
     */
    app(path, ComponentClass, options = {}) {
        const routePath = String(path || "");
        if (!routePath.startsWith("/")) {
            throw new Error("Router.app(path, ...) expects a path starting with '/'.");
        }

        const routeOptions = mergeSdspaOptions({}, options);
        const routeMiddleware = routeOptions.middleware;
        let routeRecord = null;
        const handler = async (req, res) => {
            const app = req?.app || res?.app || this.app || null;
            let manager = null;
            try { manager = app?.resolve?.("sdspa.manager") || app?.resolve?.("sdspa"); }
            catch {}

            if (!manager || typeof manager.renderRoute !== "function") {
                const error = new Error(
                    "RawNode SDSPA is not registered. Register the canonical SdspaServiceProvider before declaring Router.sdspa(), Router.spa(), or Router.liveSpa() routes.",
                );
                error.name = "SdspaConfigurationError";
                error.code = "SDSPA_MANAGER_NOT_REGISTERED";
                throw error;
            }

            const effectiveOptions = routeRecord?._sdspaOptions || routeOptions;
            const effectivePath = routeRecord?.path || routePath;
            const result = await manager.renderRoute({
                req,
                res,
                router: this,
                route: routeRecord,
                routePath: effectivePath,
                ComponentClass,
                options: effectiveOptions,
            });
            if (result != null) return result;

            if (typeof effectiveOptions.fallback === "function") {
                return await effectiveOptions.fallback(req, res, {
                    router: this,
                    route: routeRecord,
                    routePath: effectivePath,
                    ComponentClass,
                    options: effectiveOptions,
                });
            }

            const error = new Error(`RawNode SDSPA is disabled for route '${effectivePath}'.`);
            error.name = "SdspaConfigurationError";
            error.code = "SDSPA_ROUTE_DISABLED";
            throw error;
        };

        this.get(routePath, handler);
        routeRecord = this._lastRoute;
        routeRecord._sdspaOptions = routeOptions;
        routeRecord._sdspaSource = ComponentClass;
        syncSdspaRoute(routeRecord);

        if (routeMiddleware) this.middleware(routeMiddleware);
        return this;
    }

    /**
     * SDSPA aliases.
     *
     * IMPORTANT:
     * When importing Router from "#Router" (Facade), the name `.app(...)` can collide
     * with the Facade's own `.app` accessor.
     *
     * Use Router.sdspa(...) (or Router.spa(...)) from route files to avoid the collision.
     */
    sdspa(path, ComponentClass, options = {}) {
        return this.app(path, ComponentClass, options);
    }

    // Short alias
    spa(path, ComponentClass, options = {}) {
        return this.app(path, ComponentClass, options);
    }

    /**
     * Full-page Live route alias. Uses layouts.live.app when Live Pages is installed.
     *
     * Router.livePage('/counter', Counter, { title: 'Counter' })
     */
    livePage(path, ComponentClass, options = {}) {
        return this.live(path, ComponentClass, {
            page: true,
            view: false,
            livePage: true,
            fullPage: true,
            mode: 'page',
            layout: options.layout ?? 'layouts.live.app',
            ...options,
        });
    }

    /**
     * Full-page Live + Server-Driven SPA route alias.
     *
     * Router.liveSpa('/counter', Counter, { title: 'Counter' })
     */
    liveSpa(path, ComponentClass, options = {}) {
        return this.sdspa(path, ComponentClass, {
            page: true,
            view: false,
            live: true,
            adapter: "live",
            livePage: true,
            fullPage: true,
            sdspa: true,
            spa: true,
            mode: "sdspa",
            layout: options.layout ?? "layouts.live.spa",
            target: options.target ?? "#app",
            layoutTarget: options.layoutTarget ?? "#rn-layout",
            ...options,
        });
    }

    /** Alias for Router.liveSpa(...). */
    liveSdspa(path, ComponentClass, options = {}) {
        return this.liveSpa(path, ComponentClass, options);
    }

    /**
     * Debug endpoint to list registered components.
     * Enable via env:
     *   LIVE_LIST=1  (or RAWNODE_LIVE_LIST=1)
     */
    liveList(path = "/__live/list", options = {}) {
        const routePath = String(path || "/__live/list");

        const parseBool = (v, d = false) => {
            if (v === undefined || v === null) return d;
            if (typeof v === "boolean") return v;
            const s = String(v).trim().toLowerCase();
            if (!s) return d;
            return s === "1" || s === "true" || s === "yes" || s === "on";
        };

        this.get(routePath, (req, res) => {
            const app = res?.app;

            // Opt-in in production; default off unless env says otherwise
            const enabled = parseBool(process.env.LIVE_LIST ?? process.env.RAWNODE_LIVE_LIST, false);

            if (!enabled && (process.env.NODE_ENV === "production" || process.env.APP_ENV === "production")) {
                return res.status(404).send("Not Found");
            }

            const registry = app?.resolve ? app.resolve("live.registry") : null;
            const keys = registry && typeof registry.list === "function" ? registry.list() : [];

            return res.json({ count: keys.length, components: keys });
        });

        if (options.middleware) this.middleware(options.middleware);
        return this;
    }

    head(path, ...handlers) {
        return this.add("HEAD", path, ...handlers);
    }

    static precomputedText(text, options = {}) {
        const status = options.status ?? 200;
        const buf = Buffer.isBuffer(text) ? text : Buffer.from(String(text), options.encoding || "utf8");

        const headers = Object.create(null);
        const optHeaders = options.headers;
        if (optHeaders) {
            for (const k in optHeaders) headers[k] = optHeaders[k];
        }

        if (headers["Content-Type"] == null && headers["content-type"] == null) {
            headers["Content-Type"] = options.contentType || "text/plain; charset=utf-8";
        }
        if (headers["Content-Length"] == null && headers["content-length"] == null) {
            headers["Content-Length"] = String(buf.length);
        }

        Object.freeze(headers);

        return function precomputed(req, res) {
            res.writeHead(status, headers);
            if (req.method === "HEAD") return res.end();
            res.end(buf);
        };
    }

    static precomputedJson(obj, options = {}) {
        const status = options.status ?? 200;
        const json = options.stringify ? options.stringify(obj) : JSON.stringify(obj);
        const buf = Buffer.from(json);

        const headers = Object.create(null);
        const optHeaders = options.headers;
        if (optHeaders) {
            for (const k in optHeaders) headers[k] = optHeaders[k];
        }

        if (headers["Content-Type"] == null && headers["content-type"] == null) {
            headers["Content-Type"] = options.contentType || "application/json; charset=utf-8";
        }
        if (headers["Content-Length"] == null && headers["content-length"] == null) {
            headers["Content-Length"] = String(buf.length);
        }

        Object.freeze(headers);

        return function precomputed(req, res) {
            res.writeHead(status, headers);
            if (req.method === "HEAD") return res.end();
            res.end(buf);
        };
    }

    getText(path, text, options) {
        return this.add("GET", path, Router.precomputedText(text, options)).raw();
    }

    getJson(path, obj, options) {
        return this.add("GET", path, Router.precomputedJson(obj, options)).raw();
    }
    add(method, path, ...handlers) {
        method = String(method || "").toUpperCase();

        // Express compatibility: allow path arrays
        if (Array.isArray(path)) {
            for (const p of path) this.add(method, p, ...handlers);
            return this;
        }

        const handlerList = flattenHandlers(handlers);
        if (!handlerList.length) {
            throw new Error(`Route "${method} ${path}" is missing a handler`);
        }

        const handler = handlerList.length === 1 ? handlerList[0] : handlerList;

        // Apply active group prefix + middleware + metadata
        let fullPath = path;
        let middleware = [];
        let namePrefix = "";
        let groupWhere = null;
        let groupMeta = null;

        if (this._groupStack.length) {
            for (const g of this._groupStack) {
                if (g.prefix) {
                    if (!fullPath.startsWith("/")) fullPath = "/" + fullPath;
                    fullPath = g.prefix + (fullPath === "/" ? "" : fullPath);
                }
                if (g.middleware && g.middleware.length) {
                    middleware = middleware.concat(g.middleware);
                }
                if (g.name) namePrefix = joinRouteNamePrefix(namePrefix, g.name);
                if (g.where) groupWhere = { ...(groupWhere || {}), ...g.where };
                if (g.meta) groupMeta = mergeRouteMeta(groupMeta, g.meta);
            }
        }

        // Normalize path
        if (!fullPath.startsWith("/")) fullPath = "/" + fullPath;
        if (fullPath.length > 1 && fullPath.endsWith("/")) fullPath = fullPath.slice(0, -1);

        const route = {
            id: ++this._routeId,
            method,
            path: fullPath,
            handler,
            middleware,
            where: groupWhere,
            name: null,
            meta: groupMeta,
            _namePrefix: namePrefix,

            // internal
            _order: ++this._seq,
            _paramNames: extractParamNames(fullPath),
            _compiled: null,
            _controllerInstance: null,
            _controllerInstances: null,
            _ultra: null,
            _raw: false,
        };

        const tree = this._getTree(method);
        tree.insert(fullPath, route);

        this.routes.push(route);
        this._lastRoute = route;
        return this;
    }
    middleware(...middleware) {
        if (!this._lastRoute) return this;
        const list = flattenHandlers(middleware);
        if (list.length) this._lastRoute.middleware.push(...list);

        // Invalidate precompiled functions for this route
        this._lastRoute._compiled = null;
        this._lastRoute._ultra = null;
        this._lastRoute._raw = false;
        return this;
    }

    /**
     * Name the last added route (useful for URL generation).
     */
    name(name) {
        if (!this._lastRoute) return this;
        if (!name) return this;

        const fullName = joinRouteNamePrefix(this._lastRoute._namePrefix, name);
        this._lastRoute.name = fullName;
        if (this._lastRoute._sdspaOptions) {
            this._lastRoute._sdspaOptions = mergeSdspaOptions(
                this._lastRoute._sdspaOptions,
                { name: fullName },
            );
            syncSdspaRoute(this._lastRoute);
        }
        this._namedRoutes.set(fullName, this._lastRoute);
        return this;
    }

    /**
     * Merge explicit differences into the last SDSPA route.
     * Normal pages inherit shell, targets, build identity, navigation policy,
     * security, and layout data from their application and shell definitions.
     */
    sdspaOptions(options = {}) {
        if (!this._lastRoute?._sdspaOptions) return this;
        syncSdspaRoute(this._lastRoute, options);
        return this;
    }

    application(id) { return this.sdspaOptions({ application: id }); }
    shell(id) { return this.sdspaOptions({ shell: id }); }
    title(value) { return this.sdspaOptions({ title: value }); }
    description(value) { return this.sdspaOptions({ description: value }); }
    data(value) { return this.sdspaOptions({ props: value }); }
    authorize(value) { return this.sdspaOptions({ authorize: value }); }
    layout(value) { return this.sdspaOptions({ layout: value }); }
    transition(value) { return this.sdspaOptions({ transition: typeof value === "string" ? { name: value } : value }); }
    cache(value = true) { return this.sdspaOptions({ cache: typeof value === "boolean" ? { enabled: value } : value }); }
    prefetch(value = true) { return this.sdspaOptions({ prefetch: typeof value === "boolean" ? { enabled: value } : value }); }
    assets(value) { return this.sdspaOptions({ assets: value }); }
    modules(value) { return this.sdspaOptions({ modules: value }); }
    regions(value) { return this.sdspaOptions({ regions: value }); }

    /**
     * Constrain a param by regex (checked at match-time).
     */
    where(param, pattern) {
        if (!this._lastRoute) return this;
        if (!param || !pattern) return this;

        const re = pattern instanceof RegExp ? pattern : new RegExp(String(pattern));
        if (!this._lastRoute.where) this._lastRoute.where = Object.create(null);
        this._lastRoute.where[param] = re;
        return this;
    }

    /**
     * Build a URL from a named route.
     */
    url(name, params = Object.create(null), query = null) {
        const route = this._namedRoutes.get(name);
        if (!route) throw new Error(`Unknown named route: ${name}`);

        let path = route.path;
        if (route._paramNames && route._paramNames.length) {
            for (const p of route._paramNames) {
                if (!(p in params)) {
                    throw new Error(`Missing param "${p}" for route "${name}"`);
                }
                path = path.replace(`:${p}`, encodeURIComponent(String(params[p])));
            }
        }

        if (query && typeof query === "object") {
            const qs = new URLSearchParams(query).toString();
            if (qs) path += `?${qs}`;
        }

        return path;
    }
    raw() {
        const lastRoute = this._lastRoute;
        if (!lastRoute) return this;

        if (Array.isArray(lastRoute.handler)) {
            throw new Error(
                `Router.raw() only supports a single function handler (not a handler chain/controller tuple) for ${lastRoute.method} ${lastRoute.path}`
            );
        }

        lastRoute._raw = true;
        lastRoute._compiled = null;
        lastRoute._ultra = this._compileUltra(lastRoute);
        return this;
    }

    // Alias
    ultra() {
        return this.raw();
    }

    prefix(prefix) {
        return new RouteRegistrar(this, { prefix });
    }

    namePrefix(prefix) {
        return new RouteRegistrar(this, { name: prefix });
    }

    alias(name, middleware) {
        if (!name) return this;
        this.middlewareMap[String(name)] = middleware;
        this._invalidateCompiledRoutes();
        return this;
    }

    aliases(map = {}) {
        for (const [name, middleware] of Object.entries(map || {})) this.alias(name, middleware);
        return this;
    }

    has(method, path) {
        const m = String(method || "GET").toUpperCase();
        const p = normalizeRoutePath(path);
        return this.routes.some((r) => r.method === m && r.path === p);
    }

    list(options = {}) {
        const includeHandler = options.handlers === true;
        return this.routes.map((r) => ({
            id: r.id,
            method: r.method,
            path: r.path,
            name: r.name || null,
            middleware: (r.middleware || []).map((m) => typeof m === "string" ? m : (m?.name || m?.constructor?.name || "anonymous")),
            where: r.where ? Object.keys(r.where) : [],
            raw: !!r._raw,
            usesSession: r._usesSession !== false,
            meta: r.meta || null,
            handler: includeHandler ? r.handler : undefined,
        }));
    }

    fallback(...handlers) {
        this.all("/*", ...handlers);
        this._lastRoute._fallback = true;
        this._fallbackRoute = this._lastRoute;
        return this;
    }

    usesSession(value = true) {
        if (!this._lastRoute) return this;
        this._lastRoute._usesSession = value !== false;
        return this;
    }

    withoutSession() {
        return this.usesSession(false);
    }

    meta(key, value) {
        if (!this._lastRoute) return this;
        if (!this._lastRoute.meta) this._lastRoute.meta = Object.create(null);
        if (key && typeof key === "object") Object.assign(this._lastRoute.meta, key);
        else if (key) this._lastRoute.meta[key] = value;
        return this;
    }

    route(name, params = Object.create(null), query = null) {
        return this.url(name, params, query);
    }

    resource(name, Controller, options = {}) {
        const base = normalizeRoutePath(options.path || name);
        const param = options.param || singularize(String(name).split('/').filter(Boolean).pop() || 'id');
        const routeName = options.name || String(name).replace(/^\/+|\/+$/g, '').replace(/\//g, '.');
        const only = options.only ? new Set(options.only) : null;
        const except = options.except ? new Set(options.except) : null;
        const api = options.api === true;

        const allow = (action) => (!only || only.has(action)) && (!except || !except.has(action)) && (options.strict === true || methodExists(Controller, action));
        const add = (verb, uri, action, suffix) => {
            if (!allow(action)) return;
            this[verb](uri, [Controller, action]).name(suffix ? `${routeName}.${suffix}` : routeName);
            if (options.middleware) this.middleware(options.middleware);
        };

        add('get', base, 'index', 'index');
        if (!api) add('get', `${base}/create`, 'create', 'create');
        add('post', base, 'store', 'store');
        add('get', `${base}/:${param}`, 'show', 'show');
        if (!api) add('get', `${base}/:${param}/edit`, 'edit', 'edit');
        add('put', `${base}/:${param}`, 'update', 'update');
        add('patch', `${base}/:${param}`, 'update', 'update');
        add('delete', `${base}/:${param}`, 'destroy', 'destroy');
        return this;
    }

    apiResource(name, Controller, options = {}) {
        return this.resource(name, Controller, { ...options, api: true });
    }

    group(options, callback) {
        const attrs = {
            prefix: normalizeRoutePrefix(options?.prefix || ""),
            middleware: options?.middleware
                ? Array.isArray(options.middleware)
                    ? options.middleware
                    : [options.middleware]
                : [],
            name: options?.name || options?.as || "",
            where: options?.where || null,
            meta: options?.meta || null,
        };

        this._groupStack.push(attrs);
        try {
            callback(this);
        } finally {
            this._groupStack.pop();
        }

        return this;
    }

    /**
     * Application-aware route group. Shared SDSPA defaults compile once into
     * every child route while individual pages declare only their differences.
     *
     * Router.sdspaGroup('docs', { prefix: '/docs', shell: 'docs' }, (router) => {
     *   router.sdspa('/about', 'about').title('About');
     * });
     */
    sdspaGroup(application, options, callback) {
        if (isPlainRecord(application)) {
            callback = options;
            options = application;
            application = options.application || options.appId || null;
        } else if (typeof options === "function") {
            callback = options;
            options = {};
        }
        if (typeof callback !== "function") {
            throw new TypeError("Router.sdspaGroup(application, options, callback) requires a callback.");
        }
        return this.group(
            sdspaGroupOptions({ ...(options || {}), application }),
            callback,
        );
    }

    setMiddlewareMap(map) {
        this.middlewareMap = map || Object.create(null);
        // Aliases may change -> invalidate compiled pipelines
        for (const r of this.routes) r._compiled = null;
        return this;
    }

    /**
     * Match a route without dispatching it.
     * Returns a reusable object `{ handler, params }` or null.
     * WARNING: returned object is reused internally.
     */
    match(method, url) {
        method = String(method || "").toUpperCase();

        let tree = this._trees[method];
        // Optional: HEAD fallback to GET
        if (!tree && method === "HEAD") tree = this._trees.GET;
        if (!tree) return null;

        const path = this._fastPathFromUrl(url);
        const out = tree.search(path, this._matchOut);
        if (!out) return null;

        const route = out.handler;
        const params = out.params;

        if (route && route.where) {
            for (const [key, rule] of Object.entries(route.where)) {
                const val = params ? params[key] : undefined;
                if (val == null) return null;

                if (rule instanceof RegExp) {
                    if (!rule.test(String(val))) return null;
                } else if (typeof rule === "function") {
                    if (!rule(val, params, route)) return null;
                }
            }
        }

        return out;
    }

    /**
     * Dispatch the request to the found route.
     * `onError` is an optional error handler (fast path avoids Promise/async).
     */

    dispatch(req, res, onError) {
        const method = req.method;

        const match = this.match(method, req.url);
        if (!match) {
            const raw = rawResponseOf(res);
            if (!raw || !responseWritable(res)) return;
            raw.statusCode = 404;
            return typeof res?.end === "function" ? res.end("Not Found") : raw.end("Not Found");
        }

        const route = match.handler;
        const params = match.params || EMPTY_PARAMS;
        req.params = params;
        if (req && req.raw) req.raw.params = params;

        this.runRoute(
            route,
            req,
            res,
            onError ||
                ((err) => {
                    // Default error behavior if caller didn’t pass an error handler
                    try {
                        const raw = rawResponseOf(res);
                        if (responseWritable(res)) {
                            raw.statusCode = err?.statusCode || 500;
                        }
                        res.end("Internal Server Error");
                    } catch (_) {}
                })
        );
    }

    /**
     * Express-style Router middleware signature: router.handle(req, res, next)
     *
     * - If a route matches, we execute that route's compiled pipeline (which already
     *   includes router.use() layers registered before the route, param middleware,
     *   and route/group middleware).
     * - If no route matches, we still run matching router.use() layers (by prefix)
     *   and then fall through to next()/404.
     *
     * This makes Router usable as a "mounted" unit without forcing route cloning.
     * (Prefix-stripping mounts can be added later via a small wrapper.)
     */
    handle(req, res, next) {
        const rawReq = req && req.raw ? req.raw : req;
        const method = rawReq && rawReq.method ? String(rawReq.method).toUpperCase() : "GET";
        const url = rawReq && rawReq.url ? rawReq.url : "/";

        const match = this.match(method, url);

        // Matched route fast-path
        if (match) {
            const route = match.handler;
            const params = match.params || EMPTY_PARAMS;

            // Keep params readable from both wrapper and raw
            try {
                if (req) req.params = params;
                if (rawReq) rawReq.params = params;
            } catch {}

            const errorFn = (err) => {
                if (typeof next === "function") return next(err);
                try {
                    const raw = rawResponseOf(res);
                    if (responseWritable(res)) {
                        raw.statusCode = err?.statusCode || 500;
                        res.end("Internal Server Error");
                    }
                } catch (_) {}
            };

            return this.runRoute(route, req, res, errorFn);
        }

        // No route matched: run router-level use() middleware by prefix, then fallthrough
        const path = this._fastPathFromUrl(url);

        const stack = [];
        if (this._useLayers && this._useLayers.length) {
            for (const layer of this._useLayers) {
                if (!prefixMatchesRoute(layer.prefix, path)) continue;

                for (const spec of layer.middleware) {
                    const mw = this._resolveMiddlewareRef(spec);
                    if (mw && typeof mw.handle === "function") {
                        stack.push((rq, rs, nx) => mw.handle(rq, rs, nx));
                    } else if (mw) {
                        stack.push(mw);
                    }
                }
            }
        }

        if (!stack.length) {
            if (typeof next === "function") return next();
            const raw = rawResponseOf(res);
            if (responseWritable(res)) {
                raw.statusCode = 404;
                res.end("Not Found");
            }
            return;
        }

        const runner = composeHandlers(stack);

        return runner(req, res, (err) => {
            if (err) {
                if (typeof next === "function") return next(err);
                try {
                    const raw = rawResponseOf(res);
                    if (responseWritable(res)) {
                        raw.statusCode = err?.statusCode || 500;
                        res.end("Internal Server Error");
                    }
                } catch (_) {}
                return;
            }

            if (typeof next === "function") return next();

            const raw = rawResponseOf(res);
            if (responseWritable(res)) {
                raw.statusCode = 404;
                res.end("Not Found");
            }
        });
    }

    /**
     * Execute a matched route record (the object stored in the Trie).
     * Kernel uses this to dispatch without re-matching.
     *
     * Supports:
     *  - ultra/raw routes via route._ultra (raw req/res handler, no middleware)
     *  - compiled pipeline routes via route._compiled (middleware + handler chain)
     *
     * @param {object} route
     * @param {any} req  (Request wrapper OR Node IncomingMessage)
     * @param {any} res  (Response wrapper OR Node ServerResponse)
     * @param {(err:any, req?:any, res?:any)=>void} [onError]
     */
    runRoute(route, req, res, onError) {
        const errorFn =
            typeof onError === "function"
                ? (err) => onError(err, req, res)
                : (err) => {
                      // Minimal fallback (Kernel normally provides a real onError)
                      try {
                          const raw = rawResponseOf(res);
                          if (!responseWritable(res)) return;
                          raw.statusCode = err?.statusCode || 500;
                          raw.end("Internal Server Error");
                      } catch (_) {}
                  };

        if (!route) {
            return errorFn(new Error("Router.runRoute() called without a route"));
        }

        // Publish the exact matched route record on both wrappers before any
        // middleware/controller runs. Response.render() and the canonical SDSPA
        // manager use this immutable registration metadata to guarantee that
        // direct-document and navigation responses describe the same page.
        try {
            if (req) req.route = route;
            if (req?.raw) req.raw.route = route;
            if (res) {
                if (!res.locals || typeof res.locals !== "object") res.locals = Object.create(null);
                res.locals.__rnRoute = route;
            }
        } catch {}

        // Ultra/raw fast path
        if (typeof route._ultra === "function") {
            const rawReq = req && req.raw ? req.raw : req;
            const rawRes = rawResponseOf(res);
            if (!rawRes) return;
            const app = (req && req.app) || (rawReq && rawReq.app) || null;
            const params = (req && req.params) || (rawReq && rawReq.params) || null;

            try {
                return route._ultra(rawReq, rawRes, app, params);
            } catch (e) {
                return errorFn(e);
            }
        }

        // Lazy compile the route pipeline once, then reuse
        let compiled = route._compiled;
        if (typeof compiled !== "function") {
            try {
                compiled = route._compiled = this._compileRoute(route);
            } catch (e) {
                return errorFn(e);
            }
        }

        try {
            return compiled(req, res, errorFn);
        } catch (e) {
            return errorFn(e);
        }
    }

    // ---- Internals ----
    _invalidateCompiledRoutes() {
        for (const r of this.routes) {
            r._compiled = null;
            if (r._raw) {
                r._ultra = this._compileUltra(r);
            } else {
                r._ultra = null;
            }
        }
    }

    _resolveMiddlewareRef(ref) {
        if (typeof ref === "string") {
            const parsed = normalizeMiddlewareRef(ref);
            let mw = this.middlewareMap && this.middlewareMap[parsed.exact];

            if (!mw && parsed.name !== parsed.exact) {
                mw = this.middlewareMap && this.middlewareMap[parsed.name];
                if (mw && parsed.params.length) {
                    if (typeof mw.withParameters === "function") return mw.withParameters(...parsed.params);
                    if (typeof mw.factory === "function") return mw.factory(...parsed.params);
                    if (typeof mw === "function" && mw.middlewareFactory === true) return mw(...parsed.params);
                }
            }

            if (!mw) throw new Error(`Unknown middleware alias: ${ref}`);
            return mw;
        }
        return ref;
    }

    _mount(prefix, subRouter) {
        const base = normalizeUsePrefix(prefix);

        // Merge middleware alias maps (do not overwrite existing keys)
        if (subRouter && subRouter.middlewareMap) {
            for (const [k, v] of Object.entries(subRouter.middlewareMap)) {
                if (!(k in this.middlewareMap)) this.middlewareMap[k] = v;
            }
        }

        // Copy routes (and bake sub-router use/param middleware into each copied route)
        for (const r of subRouter.routes) {
            const newPath = base === "/" ? r.path : base + (r.path === "/" ? "" : r.path);

            // Bake sub-router's `use()` middleware (registered before this route)
            const baked = [];
            if (subRouter._useLayers && subRouter._useLayers.length) {
                for (const layer of subRouter._useLayers) {
                    if (layer.order < r._order && prefixMatchesRoute(layer.prefix, r.path)) {
                        baked.push(...layer.middleware);
                    }
                }
            }

            // Bake sub-router param middleware for params in this route
            const paramNames = extractParamNames(r.path);
            if (subRouter._paramHandlers && paramNames.length) {
                for (const p of paramNames) {
                    const fns = subRouter._paramHandlers[p];
                    if (!fns || !fns.length) continue;
                    baked.push((req, res, next) => {
                        const value = req.params ? req.params[p] : undefined;
                        let i = 0;
                        const run = (err) => {
                            if (err) return next(err);
                            const fn = fns[i++];
                            if (!fn) return next();
                            try {
                                const out = fn(req, res, run, value, p);
                                if (isPromise(out)) out.catch(run);
                            } catch (e) {
                                run(e);
                            }
                        };
                        run();
                    });
                }
            }

            const clone = {
                id: ++this._routeId,
                method: r.method,
                path: newPath,
                handler: r.handler,
                middleware: baked.concat(Array.isArray(r.middleware) ? r.middleware : []),
                where: r.where ? { ...r.where } : null,
                name: r.name || null,

                _order: ++this._seq,
                _paramNames: extractParamNames(newPath),
                _compiled: null,
                _controllerInstance: null,
                _controllerInstances: null,
                _ultra: null,
                _raw: !!r._raw,
            };

            const tree = this._getTree(clone.method);
            tree.insert(newPath, clone);
            this.routes.push(clone);

            if (clone.name) this._namedRoutes.set(clone.name, clone);
        }

        this._lastRoute = null;
        this._invalidateCompiledRoutes();
        return this;
    }

    _getTree(method) {
        let t = this._trees[method];
        if (!t) t = this._trees[method] = new Trie();
        return t;
    }

     _fastPathFromUrl(url) {
        // url looks like "/path?x=1"
        const q = url.indexOf("?");
        let path = q === -1 ? url : url.slice(0, q);

        // Registration already normalizes trailing slashes, so request matching should mirror it.
        if (path.length > 1 && path.endsWith("/")) {
            path = path.replace(/\/+$/, "");
            if (!path) path = "/";
        }

        return path || "/";
    }

    

    _applyGroupPrefix(path) {
        let p = path || "/";
        if (p.charCodeAt(0) !== 47 /* '/' */) p = "/" + p;

        if (this._groupStack.length === 0) return p;

        let prefix = "";
        for (let i = 0; i < this._groupStack.length; i++) {
            const pre = this._groupStack[i].prefix;
            if (!pre) continue;
            prefix += pre.charCodeAt(0) === 47 ? pre : "/" + pre;
        }

        // Avoid double slashes at join
        if (prefix.endsWith("/") && p.startsWith("/")) prefix = prefix.slice(0, -1);

        return prefix + p;
    }

    _collectGroupMiddleware() {
        if (this._groupStack.length === 0) return null;

        let total = 0;
        for (let i = 0; i < this._groupStack.length; i++) total += this._groupStack[i].middleware.length;
        if (total === 0) return null;

        const out = new Array(total);
        let k = 0;
        for (let i = 0; i < this._groupStack.length; i++) {
            const arr = this._groupStack[i].middleware;
            for (let j = 0; j < arr.length; j++) out[k++] = arr[j];
        }
        return out;
    }

    _compileUltra(route) {
        // Only raw + no middleware + plain function handler (no controller arrays)
        if (route._raw !== true) return null;
        if (route.middleware && route.middleware.length) return null;

        const h = route.handler;
        if (typeof h !== "function") return null;
        if (Array.isArray(h)) return null;

        return (rawReq, rawRes, app, params) => {
            rawReq.app = app;
            rawReq.params = params;

            try {
                const r = h(rawReq, rawRes);
                // If user made it async / thenable, avoid unhandled rejections
                if (r && typeof r.then === "function") {
                    r.catch(() => {
                        try {
                            if (!rawRes.headersSent) {
                                rawRes.statusCode = 500;
                                rawRes.end(ULTRA_INTERNAL_ERROR);
                            }
                        } catch (_) {}
                    });
                }
            } catch (_) {
                try {
                    if (!rawRes.headersSent) {
                        rawRes.statusCode = 500;
                        rawRes.end(ULTRA_INTERNAL_ERROR);
                    }
                } catch (_) {}
            }
        };
    }
    _compileRoute(route) {
        const stack = [];

        // Router-level use() layers registered BEFORE this route (Express-like ordering)
        if (this._useLayers && this._useLayers.length) {
            for (const layer of this._useLayers) {
                if (layer.order >= route._order) continue;
                if (!prefixMatchesRoute(layer.prefix, route.path)) continue;

                for (const spec of layer.middleware) {
                    const mw = this._resolveMiddlewareRef(spec);
                    if (mw && typeof mw.handle === "function") {
                        stack.push((req, res, next) => mw.handle(req, res, next));
                    } else if (mw) {
                        stack.push(mw);
                    }
                }
            }
        }

        // Param middleware (router.param)
        if (this._paramHandlers && route._paramNames && route._paramNames.length) {
            for (const p of route._paramNames) {
                const fns = this._paramHandlers[p];
                if (!fns || !fns.length) continue;

                stack.push((req, res, next) => {
                    const value = req.params ? req.params[p] : undefined;
                    let i = 0;
                    const run = (err) => {
                        if (err) return next(err);
                        const fn = fns[i++];
                        if (!fn) return next();
                        try {
                            const out = fn(req, res, run, value, p);
                            if (isPromise(out)) out.catch(run);
                        } catch (e) {
                            run(e);
                        }
                    };
                    run();
                });
            }
        }

        // Route middleware (group + per-route)
        if (route.middleware && route.middleware.length) {
            for (const spec of flattenHandlers(route.middleware)) {
                const mw = this._resolveMiddlewareRef(spec);
                if (mw && typeof mw.handle === "function") {
                    stack.push((req, res, next) => mw.handle(req, res, next));
                } else if (mw) {
                    stack.push(mw);
                }
            }
        }

        // Route handler(s)
        stack.push(this._compileHandler(route));

        const runner = composeHandlers(stack);

        return (req, res, onError) => {
            runner(req, res, (err) => {
                if (err) return onError(err);

                // Default fallthrough (keeps existing behavior)
                // Default fallthrough (keeps existing behavior)
                const raw = rawResponseOf(res);
                if (responseWritable(res)) {
                    raw.statusCode = 404;
                    if (typeof res?.end === "function") res.end("Not Found");
                    else raw.end("Not Found");
                }
            });
        };
    }
 

        _compileHandler(route) {
        const resolveControllerDependencies = (Controller) => {
            if (Array.isArray(Controller.dependencies)) return Controller.dependencies;
            if (Array.isArray(Controller.inject)) return Controller.inject;

            // RawNode-friendly alias used by your LabController.
            if (Array.isArray(Controller.properties)) return Controller.properties;

            return null;
        };

        const makeControllerInstance = (Controller, req) => {
            const app = req?.app;
            const deps = resolveControllerDependencies(Controller);

            // Container-powered constructor injection:
            //   static properties = ['Mongo', 'storage']
            //   constructor(Mongo, storage) {}
            if (deps && deps.length) {
                if (!app || typeof app.resolve !== "function") {
                    throw new Error(
                        `Controller ${Controller?.name || "Controller"} declares dependencies, but req.app.resolve() is not available.`
                    );
                }

                const args = deps.map((key) => {
                    try {
                        return app.resolve(key);
                    } catch (error) {
                        throw new Error(
                            `Could not resolve controller dependency [${String(key)}] for ${Controller?.name || "Controller"}: ${error.message}`
                        );
                    }
                });

                return new Controller(...args);
            }

            // Preserve older RawNode convention:
            //   constructor(app) {}
            if (Controller.length > 0) {
                return new Controller(app);
            }

            return new Controller();
        };

        const compileOne = (ref, isPrimary = false) => {
            // Controller tuple: [ControllerClass, "methodName"]
            if (Array.isArray(ref) && ref.length === 2 && typeof ref[1] === "string") {
                const [Controller, action] = ref;

                return (req, res, next) => {
                    const deps = resolveControllerDependencies(Controller);

                    /**
                     * Dependency-aware controllers are created per request.
                     *
                     * This is safer because future controllers may inject request-scoped
                     * services such as request, response, auth, tenant, session, etc.
                     *
                     * Controllers without explicit dependencies keep the existing route-level
                     * cache behavior for backward compatibility.
                     */
                    let instance;

                    if (deps && deps.length) {
                        instance = makeControllerInstance(Controller, req);
                    } else if (isPrimary) {
                        if (!route._controllerInstance) {
                            route._controllerInstance = makeControllerInstance(Controller, req);
                        }
                        instance = route._controllerInstance;
                    } else {
                        if (!route._controllerInstances) route._controllerInstances = new WeakMap();
                        if (!route._controllerInstances.has(Controller)) {
                            route._controllerInstances.set(Controller, makeControllerInstance(Controller, req));
                        }
                        instance = route._controllerInstances.get(Controller);
                    }

                    if (!instance || typeof instance[action] !== "function") {
                        throw new Error(`Controller action not found: ${Controller?.name || "Controller"}.${action}()`);
                    }

                    // Enterprise controller integration. Base controllers may own
                    // action middleware, one-time boot hooks, result normalization,
                    // cancellation checks, and controller lifecycle instrumentation.
                    // Controllers that do not implement these hooks keep the exact
                    // legacy direct-dispatch behavior.
                    if (typeof instance.setApplication === "function") {
                        instance.setApplication(req?.app);
                    }

                    if (typeof instance.__callAction === "function") {
                        return instance.__callAction(action, req, res, next);
                    }

                    return instance[action](req, res, next);
                };
            }

            if (typeof ref === "function") return ref;

            throw new Error("Invalid route handler: expected function or [Controller, action]");
        };

        // Handler chain support
        if (Array.isArray(route.handler) && !(route.handler.length === 2 && typeof route.handler[1] === "string")) {
            const chain = flattenHandlers(route.handler);
            const compiled = chain.map((h) => compileOne(h, false));
            return composeHandlers(compiled);
        }

        return compileOne(route.handler, true);
    }
}
``````

## src/routes/http/routing/RouteRegistrar.js

**File**: `src/routes/http/routing/RouteRegistrar.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

export class RouteRegistrar {
  constructor(router, attributes = {}) {
    this.router = router;
    this.attributes = normalize(attributes);
  }

  prefix(prefix) {
    return new RouteRegistrar(this.router, { ...this.attributes, prefix: joinPrefix(this.attributes.prefix, prefix) });
  }

  name(prefix) {
    return new RouteRegistrar(this.router, { ...this.attributes, name: joinName(this.attributes.name, prefix) });
  }

  middleware(...middleware) {
    return new RouteRegistrar(this.router, { ...this.attributes, middleware: this.attributes.middleware.concat(flat(middleware)) });
  }

  where(param, pattern) {
    return new RouteRegistrar(this.router, { ...this.attributes, where: { ...(this.attributes.where || {}), [param]: pattern } });
  }

  meta(key, value) {
    const meta = { ...(this.attributes.meta || {}) };
    if (key && typeof key === 'object') Object.assign(meta, key);
    else meta[key] = value;
    return new RouteRegistrar(this.router, { ...this.attributes, meta });
  }

  version(version) {
    const v = String(version || '').replace(/^\/+|\/+$/g, '');
    return this.prefix(v ? `/${v}` : '').meta('version', v);
  }

  group(callback) {
    return this.router.group(this.attributes, callback);
  }

  get(path, ...handlers) { return this._add('get', path, handlers); }
  post(path, ...handlers) { return this._add('post', path, handlers); }
  put(path, ...handlers) { return this._add('put', path, handlers); }
  patch(path, ...handlers) { return this._add('patch', path, handlers); }
  delete(path, ...handlers) { return this._add('delete', path, handlers); }
  options(path, ...handlers) { return this._add('options', path, handlers); }
  head(path, ...handlers) { return this._add('head', path, handlers); }
  all(path, ...handlers) { return this._add('all', path, handlers); }
  resource(name, controller, options = {}) { return this.group((r) => r.resource(name, controller, options)); }
  apiResource(name, controller, options = {}) { return this.group((r) => r.apiResource(name, controller, options)); }
  fallback(...handlers) { return this.group((r) => r.fallback(...handlers)); }

  _add(method, path, handlers) {
    return this.group((r) => r[method](path, ...handlers));
  }
}

function normalize(attrs) {
  return {
    prefix: attrs.prefix || '',
    name: attrs.name || attrs.as || '',
    middleware: flat(attrs.middleware || []),
    where: attrs.where || null,
    meta: attrs.meta || null,
  };
}

function flat(value) {
  const out = [];
  const stack = Array.isArray(value) ? value.slice() : [value];
  while (stack.length) {
    const item = stack.shift();
    if (Array.isArray(item)) stack.unshift(...item);
    else if (item != null) out.push(item);
  }
  return out;
}

function joinPrefix(a, b) {
  const left = String(a || '').replace(/\/+$/g, '');
  const right = String(b || '').replace(/^\/+|\/+$/g, '');
  if (!left && !right) return '';
  if (!left) return '/' + right;
  if (!right) return left;
  return left + '/' + right;
}

function joinName(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left) return right;
  if (!right) return left;
  return left.endsWith('.') || right.startsWith('.') ? left + right : left + '.' + right;
}
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

export class RouteRegistrar {
  constructor(router, attributes = {}) {
    this.router = router;
    this.attributes = normalize(attributes);
  }

  prefix(prefix) {
    return new RouteRegistrar(this.router, { ...this.attributes, prefix: joinPrefix(this.attributes.prefix, prefix) });
  }

  name(prefix) {
    return new RouteRegistrar(this.router, { ...this.attributes, name: joinName(this.attributes.name, prefix) });
  }

  middleware(...middleware) {
    return new RouteRegistrar(this.router, { ...this.attributes, middleware: this.attributes.middleware.concat(flat(middleware)) });
  }

  where(param, pattern) {
    return new RouteRegistrar(this.router, { ...this.attributes, where: { ...(this.attributes.where || {}), [param]: pattern } });
  }

  meta(key, value) {
    const meta = { ...(this.attributes.meta || {}) };
    if (key && typeof key === 'object') Object.assign(meta, key);
    else meta[key] = value;
    return new RouteRegistrar(this.router, { ...this.attributes, meta });
  }

  version(version) {
    const v = String(version || '').replace(/^\/+|\/+$/g, '');
    return this.prefix(v ? `/${v}` : '').meta('version', v);
  }

  group(callback) {
    return this.router.group(this.attributes, callback);
  }

  get(path, ...handlers) { return this._add('get', path, handlers); }
  post(path, ...handlers) { return this._add('post', path, handlers); }
  put(path, ...handlers) { return this._add('put', path, handlers); }
  patch(path, ...handlers) { return this._add('patch', path, handlers); }
  delete(path, ...handlers) { return this._add('delete', path, handlers); }
  options(path, ...handlers) { return this._add('options', path, handlers); }
  head(path, ...handlers) { return this._add('head', path, handlers); }
  all(path, ...handlers) { return this._add('all', path, handlers); }
  app(path, source, options = {}) { return this.group((r) => r.app(path, source, options)); }
  sdspa(path, source, options = {}) { return this.group((r) => r.sdspa(path, source, options)); }
  spa(path, source, options = {}) { return this.group((r) => r.spa(path, source, options)); }
  liveSpa(path, source, options = {}) { return this.group((r) => r.liveSpa(path, source, options)); }
  liveSdspa(path, source, options = {}) { return this.group((r) => r.liveSdspa(path, source, options)); }
  sdspaGroup(application, options, callback) {
    return this.group((router) => router.sdspaGroup(application, options, callback));
  }
  resource(name, controller, options = {}) { return this.group((r) => r.resource(name, controller, options)); }
  apiResource(name, controller, options = {}) { return this.group((r) => r.apiResource(name, controller, options)); }
  fallback(...handlers) { return this.group((r) => r.fallback(...handlers)); }

  _add(method, path, handlers) {
    return this.group((r) => r[method](path, ...handlers));
  }
}

function normalize(attrs) {
  return {
    prefix: attrs.prefix || '',
    name: attrs.name || attrs.as || '',
    middleware: flat(attrs.middleware || []),
    where: attrs.where || null,
    meta: attrs.meta || null,
  };
}

function flat(value) {
  const out = [];
  const stack = Array.isArray(value) ? value.slice() : [value];
  while (stack.length) {
    const item = stack.shift();
    if (Array.isArray(item)) stack.unshift(...item);
    else if (item != null) out.push(item);
  }
  return out;
}

function joinPrefix(a, b) {
  const left = String(a || '').replace(/\/+$/g, '');
  const right = String(b || '').replace(/^\/+|\/+$/g, '');
  if (!left && !right) return '';
  if (!left) return '/' + right;
  if (!right) return left;
  return left + '/' + right;
}

function joinName(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left) return right;
  if (!right) return left;
  return left.endsWith('.') || right.startsWith('.') ? left + right : left + '.' + right;
}
``````

## src/sdspa/application/SdspaApplicationDefinition.js

**File**: `src/sdspa/application/SdspaApplicationDefinition.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  declaredValue,
  deepFreeze,
  fingerprint,
  normalizeBasePath,
  normalizeIdentity,
  serializeFunction,
  staticValue,
  strings,
} from './support.js';

export class SdspaApplicationDefinition {
  static kind = 'application';

  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const identity = normalizeIdentity(source, Target, 'application');
    const declared = Object.create(null);
    const read = (key, fallback) => {
      const entry = declaredValue(source, Target, key);
      if (entry.declared) declared[key] = entry.value;
      return entry.declared ? entry.value : fallback;
    };

    this.id = identity.id;
    this.name = identity.name;
    this.version = identity.version;
    this.kind = 'application';
    this.description = String(read('description', '') || '');
    this.tags = deepFreeze(strings(read('tags', [])));
    this.enabled = read('enabled', true) !== false;
    this.basePath = normalizeBasePath(read('basePath', '/'));
    this.preset = String(read('preset', 'blank'));
    this.namespace = String(read('namespace', this.id)).replace(/^\.+|\.+$/g, '');
    this.viewRoot = String(read('viewRoot', 'sdspa.pages')).replace(/\.+$/g, '');
    this.routeNamePrefix = String(read('routeNamePrefix', this.id)).replace(/\.+$/g, '');
    this.shell = read('shell', read('layout', null));
    this.pages = deepFreeze(strings(read('pages', [])));
    this.layouts = deepFreeze(strings(read('layouts', this.shell ? [String(this.shell)] : [])));
    this.regions = deepFreeze(strings(read('regions', [])));
    this.modules = deepFreeze(strings(read('modules', [])));
    this.integrations = deepFreeze(strings(read('integrations', [])));
    this.middleware = deepFreeze(strings(read('middleware', [])));
    this.defaults = deepFreeze({ ...(read('defaults', {}) || {}) });
    this.data = read('data', null);
    this.layoutData = read('layoutData', null);
    this.menu = read('menu', null);
    this.authorize = read('authorize', null);
    this.discovery = deepFreeze({
      enabled: true,
      autoRoutes: true,
      ...(read('discovery', {}) || {}),
    });
    this.security = deepFreeze({
      sameOrigin: true,
      ...(read('security', {}) || {}),
    });
    this.metadata = deepFreeze({
      ...(staticValue(Target, 'metadata', {}) || {}),
      ...(source.metadata || source.meta || {}),
    });
    this.declared = deepFreeze({ ...declared });
    this.fingerprint = fingerprint(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  toJSON(options = {}) {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      description: this.description,
      tags: this.tags,
      enabled: this.enabled,
      basePath: this.basePath,
      preset: this.preset,
      namespace: this.namespace,
      viewRoot: this.viewRoot,
      routeNamePrefix: this.routeNamePrefix,
      shell: this.shell,
      pages: this.pages,
      layouts: this.layouts,
      regions: this.regions,
      modules: this.modules,
      integrations: this.integrations,
      middleware: this.middleware,
      defaults: this.defaults,
      data: serializeFunction(this.data),
      layoutData: serializeFunction(this.layoutData),
      menu: serializeFunction(this.menu),
      authorize: serializeFunction(this.authorize),
      discovery: this.discovery,
      security: this.security,
      metadata: this.metadata,
    };
    if (options.declared === true) value.declared = this.declared;
    if (options.fingerprint !== false) value.fingerprint = this.fingerprint;
    return value;
  }

  toManifest() {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      ...this.declared,
    };
    if (this.basePath !== undefined && this.basePath !== null) value.basePath = this.basePath;
    if (this.namespace !== undefined && this.namespace !== null) value.namespace = this.namespace;
    if (this.viewRoot !== undefined && this.viewRoot !== null) value.viewRoot = this.viewRoot;
    if (this.routeNamePrefix !== undefined && this.routeNamePrefix !== null) value.routeNamePrefix = this.routeNamePrefix;
    if (this.shell !== undefined && this.shell !== null) value.shell = this.shell;
    return value;
  }

  static from(value) {
    if (value instanceof this) return value;
    if (typeof value === 'function') return new this({}, value);
    return new this(value || {}, value?.constructor);
  }
}

export default SdspaApplicationDefinition;
``````

## src/sdspa/application/SdspaApplicationRegistry.js

**File**: `src/sdspa/application/SdspaApplicationRegistry.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  deepFreeze,
  normalizeRoutePath,
} from './support.js';
import { SdspaAuthoringError } from './SdspaAuthoringError.js';
import { SdspaApplicationDefinition } from './SdspaApplicationDefinition.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';

export class SdspaApplicationRegistry {
  constructor(options = {}) {
    this.options = {
      maxApplications: Number(options.maxApplications || 256),
      maxShells: Number(options.maxShells || 1_024),
      maxPages: Number(options.maxPages || 50_000),
    };
    this.applications = new Map();
    this.shells = new Map();
    this.pages = new Map();
    this.paths = new Map();
    this.frozen = false;
  }

  registerApplication(value, options = {}) {
    this._assertMutable();
    const definition = SdspaApplicationDefinition.from(value);
    this._register(this.applications, definition.id, definition, 'application', this.options.maxApplications, options);
    return definition;
  }

  registerShell(value, options = {}) {
    this._assertMutable();
    const definition = SdspaShellDefinition.from(value);
    this._register(this.shells, definition.id, definition, 'shell', this.options.maxShells, options);
    this._register(this.shells, definition.view, definition, 'shell', this.options.maxShells, { ...options, alias: true });
    return definition;
  }

  registerPage(value, options = {}) {
    this._assertMutable();
    const definition = SdspaPageDefinition.from(value);
    this._register(this.pages, definition.id, definition, 'page', this.options.maxPages, options);
    const path = normalizeRoutePath(definition.path);
    const existing = this.paths.get(path);
    if (existing && existing.id !== definition.id && options.replace !== true) {
      throw new SdspaAuthoringError(
        `SDSPA page path '${path}' is already owned by '${existing.id}'.`,
        {
          code: 'SDSPA_PAGE_PATH_COLLISION',
          page: definition.id,
          path,
          details: { current: existing.id, incoming: definition.id },
          fix: 'Give one page a different path or use replace:true intentionally.',
        },
      );
    }
    this.paths.set(path, definition);
    return definition;
  }

  application(id) {
    return this.applications.get(String(id || '')) || null;
  }

  shell(id) {
    return this.shells.get(String(id || '')) || null;
  }

  page(id) {
    return this.pages.get(String(id || '')) || null;
  }

  pageForPath(value) {
    return this.paths.get(normalizeRoutePath(value)) || null;
  }

  applicationForPath(value) {
    const path = normalizeRoutePath(value);
    let selected = null;
    for (const application of new Set(this.applications.values())) {
      if (!application.enabled) continue;
      const base = application.basePath;
      if (base !== '/' && path !== base && !path.startsWith(`${base}/`)) continue;
      if (!selected || base.length > selected.basePath.length) selected = application;
    }
    return selected;
  }

  pagesForApplication(id) {
    const key = String(id || '');
    return [...new Set(this.pages.values())]
      .filter((page) => page.application === key)
      .sort((left, right) => left.path.localeCompare(right.path));
  }

  freeze() {
    this.frozen = true;
    return this;
  }

  snapshot() {
    const applications = [...new Set(this.applications.values())]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((entry) => entry.toJSON());
    const shells = [...new Set(this.shells.values())]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((entry) => entry.toJSON());
    const pages = [...new Set(this.pages.values())]
      .sort((left, right) => left.path.localeCompare(right.path))
      .map((entry) => entry.toJSON());
    return deepFreeze({
      frozen: this.frozen,
      counts: {
        applications: applications.length,
        shells: shells.length,
        pages: pages.length,
      },
      applications,
      shells,
      pages,
    });
  }

  _register(map, key, value, kind, maximum, options) {
    const normalized = String(key || '').trim();
    if (!normalized) throw new SdspaAuthoringError(`SDSPA ${kind} ID is required.`, { code: `SDSPA_${kind.toUpperCase()}_ID_REQUIRED` });
    const current = map.get(normalized);
    if (!current && map.size >= maximum) {
      throw new SdspaAuthoringError(`SDSPA ${kind} registry exceeds ${maximum} entries.`, { code: `SDSPA_${kind.toUpperCase()}_LIMIT` });
    }
    if (current && current.fingerprint !== value.fingerprint && options.replace !== true && options.alias !== true) {
      throw new SdspaAuthoringError(`Conflicting SDSPA ${kind} '${normalized}'.`, {
        code: `SDSPA_${kind.toUpperCase()}_CONFLICT`,
        details: { current: current.fingerprint, incoming: value.fingerprint },
      });
    }
    map.set(normalized, value);
  }

  _assertMutable() {
    if (this.frozen) {
      throw new SdspaAuthoringError('SDSPA application registry is frozen.', {
        code: 'SDSPA_APPLICATION_REGISTRY_FROZEN',
        fix: 'Compile the production manifest before boot or register definitions before provider boot.',
      });
    }
  }
}

export default SdspaApplicationRegistry;
``````

## src/sdspa/application/SdspaAuthoringError.js

**File**: `src/sdspa/application/SdspaAuthoringError.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

export class SdspaAuthoringError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode SDSPA authoring error.'), {
      cause: options.cause,
    });
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'SDSPA_AUTHORING_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
    this.fix = options.fix || null;
    this.path = options.path || null;
    this.application = options.application || null;
    this.page = options.page || null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      details: this.details,
      fix: this.fix,
      path: this.path,
      application: this.application,
      page: this.page,
    };
  }
}

export class SdspaConventionError extends SdspaAuthoringError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'SdspaConventionError',
      code: options.code || 'SDSPA_CONVENTION_ERROR',
    });
  }
}

export class SdspaAuthorizationError extends SdspaAuthoringError {
  constructor(message = 'This SDSPA page is not authorized.', options = {}) {
    super(message, {
      ...options,
      name: 'SdspaAuthorizationError',
      code: options.code || 'SDSPA_PAGE_FORBIDDEN',
      status: options.status || 403,
    });
  }
}

export default SdspaAuthoringError;
``````

## src/sdspa/application/SdspaConventionResolver.js

**File**: `src/sdspa/application/SdspaConventionResolver.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  kebab,
  normalizeRoutePath,
  routeNameFromPath,
  viewNameFromPath,
} from './support.js';
import { SdspaConventionError } from './SdspaAuthoringError.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';

export class SdspaConventionResolver {
  constructor(options = {}) {
    this.viewRoot = String(options.viewRoot || 'sdspa.pages');
    this.defaultApplication = String(options.defaultApplication || 'default');
  }

  page(input = {}) {
    const source = input.source ?? input.ComponentClass ?? input.view ?? null;
    const application = input.application || null;
    const path = normalizeRoutePath(input.path || input.routePath || source?.path || '/');
    const explicit = input.definition || input.pageDefinition || input.options?.pageDefinition || null;
    if (explicit) return SdspaPageDefinition.from(explicit);
    if (source instanceof SdspaPageDefinition) return source;
    if (typeof source === 'function' && isDefinitionClass(source)) return SdspaPageDefinition.from(source);

    const options = input.options || {};
    const relativeNamespace = application?.namespace || application?.id || this.defaultApplication;
    const view = typeof source === 'string'
      ? source
      : options.view || viewNameFromPath(path, {
        basePath: application?.basePath || '/',
        namespace: relativeNamespace,
        viewRoot: application?.viewRoot || this.viewRoot,
      });
    const id = String(
      options.pageId
        || options.id
        || kebab(options.name || routeNameFromPath(path, application?.routeNamePrefix || ''))
        || 'page',
    );

    if (!view) {
      throw new SdspaConventionError(
        `Unable to infer a View for SDSPA page '${path}'.`,
        {
          code: 'SDSPA_VIEW_INFERENCE_FAILED',
          path,
          fix: 'Pass a view string to Router.sdspa(path, view), set static view on the page class, or configure application.viewRoot.',
        },
      );
    }

    return new SdspaPageDefinition({
      id,
      application: application?.id || options.application || null,
      path,
      routeName: options.name || routeNameFromPath(path, application?.routeNamePrefix || ''),
      view,
      title: options.title ?? null,
      description: options.description || '',
      metadata: {
        convention: true,
        inferredFrom: typeof source === 'string' ? 'view-string' : 'route-path',
      },
    });
  }
}

function isDefinitionClass(Target) {
  if (!Target || typeof Target !== 'function') return false;
  return Target === SdspaPageDefinition
    || Target.prototype instanceof SdspaPageDefinition
    || Target.kind === 'page'
    || Object.prototype.hasOwnProperty.call(Target, 'path')
    || Object.prototype.hasOwnProperty.call(Target, 'view');
}

export default SdspaConventionResolver;
``````

## src/sdspa/application/SdspaDescriptorCompiler.js

**File**: `src/sdspa/application/SdspaDescriptorCompiler.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  clone,
  isPlainObject,
  normalizeRoutePath,
  resolveProvider,
  safeResolve,
  sanitizeForInspection,
} from './support.js';
import { mergeDescriptorLayers } from './merge.js';
import { SdspaPageContext } from './SdspaPageContext.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';
import { SdspaEffectiveDescriptor } from './SdspaEffectiveDescriptor.js';
import { SdspaAuthorizationError, SdspaAuthoringError } from './SdspaAuthoringError.js';

export class SdspaDescriptorCompiler {
  constructor(options = {}) {
    this.app = options.app || null;
    this.configuration = options.configuration || null;
    this.registry = options.registry || null;
    this.conventions = options.conventions || null;
    this.exposeOrigins = options.exposeOrigins === true;
  }

  async compile(input = {}) {
    const req = input.req || null;
    const res = input.res || null;
    const route = input.route || req?.route || null;
    const routePath = normalizeRoutePath(input.routePath || route?.path || req?.url || '/');
    const explicitOptions = isPlainObject(input.options) ? input.options : {};
    const application = this._application(input, routePath, route, explicitOptions);
    const page = this._page(input, routePath, application, explicitOptions);
    const shell = this._shell(input, application, page, explicitOptions);
    let context = SdspaPageContext.create({
      app: req?.app || res?.app || this.app,
      req,
      res,
      route,
      routeName: explicitOptions.name || route?.name || page.routeName || null,
      path: routePath,
      application,
      shell,
      page,
      metadata: {
        source: input.mode || 'route',
      },
    });

    await this._authorize(application.authorize, context, 'application');
    await this._authorize(page.authorize, context, 'page');
    await this._authorize(explicitOptions.authorize, context, 'route');

    const globalLayer = globalOptions(this.configuration?.value || this.configuration || {});
    const applicationLayer = {
      ...application.defaults,
      middleware: application.middleware,
      security: application.security,
      application: application.id,
    };
    const shellLayer = {
      ...shell.defaults,
      layout: shell.view,
      target: shell.pageTarget,
      layoutTarget: shell.target,
      layoutVersion: shell.version,
      layoutKey: shell.compatibilityKey,
      buildId: shell.buildId,
      importMapBuildId: shell.importMapBuildId,
      importMapHash: shell.importMapHash,
      ...(shell.assets.length ? { layoutAssets: shell.assets } : {}),
      ...(shell.modules.length ? { modules: shell.modules } : {}),
      ...(shell.regions.length ? { regions: shell.regions } : {}),
      security: shell.security,
      shell: shell.id,
    };
    const groupLayer = route?.meta?.sdspaDefaults || explicitOptions.__sdspaGroupDefaults || {};
    const pageLayer = declaredPageLayer(page);
    const requestLayer = explicitOptions.requestOverrides || req?.sdspaOverrides || res?.locals?.sdspaOverrides || {};
    const routeLayer = omitInternal(explicitOptions);
    const merged = mergeDescriptorLayers([
      { name: 'global', value: globalLayer, precedence: 10 },
      { name: `application:${application.id}`, value: applicationLayer, precedence: 20 },
      { name: `shell:${shell.id}`, value: shellLayer, precedence: 30 },
      { name: 'route-group', value: groupLayer, precedence: 40 },
      { name: `page:${page.id}`, value: pageLayer, precedence: 50 },
      { name: 'route', value: routeLayer, precedence: 60 },
      { name: 'request', value: requestLayer, precedence: 70 },
    ]);

    const applicationData = object(await resolveProvider(application.data, context, {}));
    context = context.with({ data: applicationData });
    const applicationLayoutData = object(await resolveProvider(application.layoutData, context, {}));
    const shellData = object(await resolveProvider(shell.layoutData ?? shell.data, context, {}));
    const pageData = object(await page.resolveData(context));
    const pageLayoutData = object(await page.resolveLayoutData(context));
    const routeProps = object(await resolveLegacyProvider(explicitOptions.props, req, res, context, {}));
    const routeLayoutData = object(await resolveLegacyProvider(explicitOptions.layoutData, req, res, context, {}));
    const menuProvider = explicitOptions.menu ?? page.metadata?.menu ?? shell.menu ?? application.menu;
    const menu = await resolveProvider(menuProvider, context, null);
    const title = await resolveTitle(explicitOptions, page, context);
    const description = explicitOptions.description ?? merged.value.description ?? page.description ?? '';
    const head = await resolveHead(explicitOptions, page, context);

    const options = {
      ...merged.value,
      name: merged.value.name || page.routeName || route?.name || page.id,
      pageId: merged.value.pageId || page.id,
      application: application.id,
      shell: shell.id,
      view: merged.value.view || page.view,
      title,
      head,
      props: {
        ...clone(applicationData),
        ...clone(pageData),
        ...clone(routeProps),
        title,
        description,
        pageContext: context,
        $pageContext: context,
      },
      layoutData: {
        ...clone(applicationData),
        ...clone(applicationLayoutData),
        ...clone(shellData),
        ...clone(pageLayoutData),
        ...clone(routeLayoutData),
        ...(menu == null ? {} : {
          navigation: clone(menu),
          menu: clone(menu),
          appMenu: clone(menu),
        }),
        title,
        description,
        pageContext: context,
        $pageContext: context,
        currentPath: context.currentPath,
        currentRouteName: context.routeName,
      },
      meta: {
        ...(isPlainObject(merged.value.meta) ? merged.value.meta : {}),
        ...(isPlainObject(merged.value.metadata) ? merged.value.metadata : {}),
        sdspa: {
          application: application.id,
          shell: shell.id,
          page: page.id,
          fingerprint: null,
        },
      },
    };

    delete options.requestOverrides;
    delete options.authorize;
    delete options.menu;
    delete options.metadata;
    delete options.__sdspaGroupDefaults;

    const effective = new SdspaEffectiveDescriptor({
      application,
      shell,
      page,
      context,
      options,
      origins: merged.origins,
      layers: merged.layers,
    });
    options.meta.sdspa.fingerprint = effective.fingerprint;
    if (this.exposeOrigins || this.configuration?.value?.diagnostics?.enabled === true) {
      options.meta.sdspa.origins = sanitizeForInspection(effective.origins);
    }
    Object.defineProperty(options, '__sdspaEffective', {
      value: effective,
      enumerable: false,
      configurable: false,
      writable: false,
    });

    return effective;
  }

  _application(input, routePath, route, options) {
    const requested = options.application
      || options.appId
      || route?.meta?.sdspaApplication
      || input.application
      || input.pageDefinition?.application
      || input.definition?.application;
    const application = requested
      ? this.registry?.application(requested)
      : this.registry?.applicationForPath(routePath)
        || this.registry?.application(this.configuration?.value?.authoring?.defaultApplication || 'default');
    if (!application) {
      throw new SdspaAuthoringError(`No SDSPA application owns '${routePath}'.`, {
        code: 'SDSPA_APPLICATION_NOT_RESOLVED',
        path: routePath,
        fix: 'Register an SdspaApplicationDefinition, set route.application(id), or configure sdspa.authoring.defaultApplication.',
      });
    }
    return application;
  }

  _page(input, routePath, application, options) {
    const requestedPage = typeof options.pageId === 'string'
      ? options.pageId
      : typeof options.page === 'string'
        ? options.page
        : null;
    return this.registry?.page(requestedPage)
      || this.registry?.pageForPath(routePath)
      || this.conventions?.page({
        source: input.ComponentClass || input.source || options.view,
        definition: options.pageDefinition || input.pageDefinition,
        routePath,
        path: routePath,
        application,
        options,
      });
  }

  _shell(input, application, page, options) {
    const requested = options.shell
      || options.layout
      || page.declared?.shell
      || page.declared?.layout
      || application.shell
      || application.layouts?.[0]
      || this.configuration?.value?.layout;
    const shell = this.registry?.shell(requested);
    if (shell) return shell;
    if (typeof requested === 'string' && requested.trim()) {
      return new SdspaShellDefinition({
        id: requested,
        view: requested,
        target: options.layoutTarget || this.configuration?.value?.layoutTarget || '#rn-layout',
        pageTarget: options.target || this.configuration?.value?.target || '#app',
        version: options.layoutVersion || '1',
        compatibilityKey: options.layoutKey || options.layoutCompatibilityKey || null,
        buildId: options.buildId || null,
      });
    }
    throw new SdspaAuthoringError(`No SDSPA shell is configured for page '${page.id}'.`, {
      code: 'SDSPA_SHELL_NOT_RESOLVED',
      page: page.id,
      application: application.id,
      fix: 'Set application.shell, register an SdspaShellDefinition, or pass route.layout(view).',
    });
  }

  async _authorize(authorizer, context, source) {
    if (authorizer == null || authorizer === true) return;
    if (authorizer === false) {
      throw new SdspaAuthorizationError('This SDSPA page is disabled by its authorization contract.', {
        details: { source },
      });
    }
    if (typeof authorizer === 'function') {
      const result = await authorizer(context);
      if (result === true || result?.allowed === true || result?.ok === true) return;
      throw new SdspaAuthorizationError(result?.message || 'This SDSPA page is not authorized.', {
        code: result?.code,
        status: result?.status,
        details: { source, result: sanitizeForInspection(result) },
      });
    }
    const ability = String(authorizer).trim();
    if (!ability) return;
    const authContext = context.auth;
    if (typeof authContext?.authorize === 'function') {
      await authContext.authorize(ability);
      return;
    }
    const auth = safeResolve(context.app, ['auth'], null);
    if (typeof auth?.authorize === 'function') {
      await auth.authorize(ability, context.user, context);
      return;
    }
    const gate = safeResolve(context.app, ['gate', 'auth.gate'], null) || auth?.gate?.();
    if (typeof gate?.authorize === 'function') {
      await gate.authorize(ability, context.user, context);
      return;
    }
    if (typeof gate?.allows === 'function') {
      const allowed = await gate.allows(ability, context.user, context);
      if (allowed) return;
      throw new SdspaAuthorizationError('This action is unauthorized.', {
        details: { source, ability },
      });
    }
    throw new SdspaAuthoringError(
      `Authorization ability '${ability}' cannot be evaluated because no Auth/Gate service is available.`,
      {
        code: 'SDSPA_AUTHORIZER_UNAVAILABLE',
        fix: 'Register RawNode Auth/Access, or use a function authorizer for this page.',
      },
    );
  }
}

function object(value) {
  return isPlainObject(value) ? value : {};
}

async function resolveLegacyProvider(provider, req, res, context, fallback) {
  if (provider === undefined) return fallback;
  if (typeof provider !== 'function') return provider;
  return await provider(req, res, context);
}

async function resolveTitle(options, page, context) {
  if (options.title !== undefined) return await resolveLegacyProvider(options.title, context.req, context.res, context, null);
  return await page.resolveTitle(context);
}

async function resolveHead(options, page, context) {
  if (options.head !== undefined) return await resolveLegacyProvider(options.head, context.req, context.res, context, {});
  return await page.resolveHead(context);
}

function declaredPageLayer(page) {
  const output = Object.create(null);
  for (const [key, value] of Object.entries(page.declared || {})) {
    if (key === 'application' || key === 'path' || key === 'routeName' || key === 'autoRoute') continue;
    if (key === 'pageModules') output.modules = value;
    else output[key] = value;
  }
  output.view = page.view;
  output.pageId = page.id;
  if (page.routeName) output.name = page.routeName;
  return output;
}

function globalOptions(configuration) {
  return {
    layout: configuration.layout,
    target: configuration.target,
    layoutTarget: configuration.layoutTarget,
    layoutOnSpa: configuration.layoutOnSpa,
    morph: configuration.morph,
    preserveScroll: configuration.preserveScroll,
    titleStrategy: configuration.titleStrategy,
    regions: configuration.regions,
    middleware: configuration.middleware,
    cache: configuration.cache,
    prefetch: configuration.prefetch,
    history: configuration.history,
    focus: configuration.focus,
    scroll: configuration.scroll,
    security: configuration.security,
  };
}

function omitInternal(value) {
  const output = Object.create(null);
  for (const [key, child] of Object.entries(value || {})) {
    if (['pageDefinition', 'requestOverrides', '__sdspaGroupDefaults', 'application', 'appId', 'shell'].includes(key)) continue;
    output[key] = child;
  }
  return output;
}

export default SdspaDescriptorCompiler;
``````

## src/sdspa/application/SdspaEffectiveDescriptor.js

**File**: `src/sdspa/application/SdspaEffectiveDescriptor.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  deepFreeze,
  fingerprint,
  sanitizeForInspection,
} from './support.js';

export class SdspaEffectiveDescriptor {
  constructor(input = {}) {
    this.application = input.application || null;
    this.shell = input.shell || null;
    this.page = input.page || null;
    this.context = input.context || null;
    // Options intentionally remain shallow-frozen: pageContext contains live
    // request/response references that must never be recursively frozen.
    this.options = Object.freeze({ ...(input.options || {}) });
    this.origins = deepFreeze({ ...(input.origins || {}) });
    this.layers = deepFreeze([...(input.layers || [])]);
    this.fingerprint = fingerprint({
      application: this.application?.id || null,
      shell: this.shell?.id || null,
      page: this.page?.id || null,
      options: this.options,
      origins: this.origins,
    });
    Object.freeze(this);
  }

  origin(path) {
    return this.origins[String(path)] || null;
  }

  explain(path = null) {
    if (path) {
      return deepFreeze({
        path: String(path),
        value: getPath(this.options, path),
        origin: this.origin(path),
      });
    }
    return this.toJSON({ context: true, origins: true });
  }

  toJSON(options = {}) {
    return deepFreeze(sanitizeForInspection({
      application: this.application?.toJSON?.() || this.application,
      shell: this.shell?.toJSON?.() || this.shell,
      page: this.page?.toJSON?.() || this.page,
      context: options.context === true ? this.context?.inspect?.() || null : undefined,
      options: this.options,
      origins: options.origins === false ? undefined : this.origins,
      layers: this.layers,
      fingerprint: this.fingerprint,
    }));
  }
}

function getPath(value, path) {
  let cursor = value;
  for (const segment of String(path || '').split('.').filter(Boolean)) {
    if (cursor == null) return undefined;
    cursor = cursor[segment];
  }
  return cursor;
}

export default SdspaEffectiveDescriptor;
``````

## src/sdspa/application/SdspaExperienceManager.js

**File**: `src/sdspa/application/SdspaExperienceManager.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  access,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

import {
  appRoot,
  deepFreeze,
  isPlainObject,
  normalizeRoutePath,
  safeResolve,
  sanitizeForInspection,
} from './support.js';
import { SdspaAuthoringError } from './SdspaAuthoringError.js';
import { SdspaApplicationDefinition } from './SdspaApplicationDefinition.js';
import { SdspaApplicationRegistry } from './SdspaApplicationRegistry.js';
import { SdspaConventionResolver } from './SdspaConventionResolver.js';
import { SdspaDescriptorCompiler } from './SdspaDescriptorCompiler.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';

export class SdspaExperienceManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.configuration = options.configuration || null;
    this.options = normalizeOptions(this.configuration?.value || this.configuration || {}, options);
    this.registry = options.registry || new SdspaApplicationRegistry(this.options.limits);
    this.conventions = options.conventions || new SdspaConventionResolver({
      viewRoot: this.options.viewRoot,
      defaultApplication: this.options.defaultApplication,
    });
    this.compiler = options.compiler || new SdspaDescriptorCompiler({
      app: this.app,
      configuration: this.configuration,
      registry: this.registry,
      conventions: this.conventions,
      exposeOrigins: this.options.exposeOrigins,
    });
    this.root = appRoot(this.app);
    this.booted = false;
    this.discoveredFiles = [];
    this.discoveredDefinitions = [];
    this.discoveredKeys = new Set();
    this.lastError = null;
    this._registerConfigurationDefaults();
  }

  registerApplication(value, options = {}) {
    return this.registry.registerApplication(value, options);
  }

  registerShell(value, options = {}) {
    return this.registry.registerShell(value, options);
  }

  registerPage(value, options = {}) {
    return this.registry.registerPage(value, options);
  }

  async boot(options = {}) {
    if (this.booted || this.options.enabled === false) return this;
    try {
      if (this.options.manifest.enabled !== false) {
        const loaded = await this.loadManifest({ required: this.options.manifest.required });
        if (!loaded && this.options.discovery.enabled) await this.discover();
      } else if (this.options.discovery.enabled) await this.discover();

      this.registerConventionRoutes(options.router || safeResolve(this.app, 'router'));
      if (this.options.freezeOnBoot) this.registry.freeze();
      this.booted = true;
      return this;
    } catch (error) {
      this.lastError = {
        at: Date.now(),
        code: error?.code || null,
        message: error?.message || String(error),
      };
      throw error;
    }
  }

  async prepareRoute(input = {}) {
    if (this.options.enabled === false) return null;
    const effective = await this.compiler.compile({ ...input, mode: 'route' });
    const route = input.route || input.req?.route || null;
    if (route) {
      route._sdspaEffective = effective;
      route._sdspaOptions = effective.options;
    }
    if (input.res) {
      if (!input.res.locals || typeof input.res.locals !== 'object') input.res.locals = Object.create(null);
      input.res.locals.__rnSdspaEffective = effective;
      input.res.locals.pageContext = effective.context;
    }
    return {
      routePath: effective.context.currentPath || input.routePath,
      ComponentClass: resolveSource(input.ComponentClass, effective.page),
      options: effective.options,
      effective,
      context: effective.context,
    };
  }

  async prepareDocument(input = {}) {
    if (this.options.enabled === false) return null;
    const route = input.route || input.req?.route || null;
    const currentPath = normalizeRoutePath(input.routePath || route?.path || input.req?.url || '/');
    const existing = input.res?.locals?.__rnSdspaEffective || null;
    if (
      existing?.context?.currentPath === currentPath &&
      input.options?.forceRecompile !== true
    ) {
      return { options: existing.options, effective: existing, context: existing.context, reused: true };
    }
    const source = input.source || input.options?.view || route?._sdspaSource || null;
    const effective = await this.compiler.compile({
      ...input,
      route,
      ComponentClass: source,
      mode: 'document',
    });
    if (input.res) {
      if (!input.res.locals || typeof input.res.locals !== 'object') input.res.locals = Object.create(null);
      input.res.locals.__rnSdspaEffective = effective;
      input.res.locals.pageContext = effective.context;
    }
    return { options: effective.options, effective, context: effective.context };
  }

  async prepareView(input = {}) {
    const prepared = await this.prepareDocument(input);
    if (!prepared) {
      return {
        options: input.options || {},
        data: isPlainObject(input.data) ? input.data : {},
        effective: null,
        context: null,
      };
    }

    const options = prepared.options || {};
    const supplied = isPlainObject(input.data) ? input.data : {};
    const layoutData = isPlainObject(options.layoutData) ? options.layoutData : {};
    const props = isPlainObject(options.props) ? options.props : {};
    const context = prepared.context || options.__sdspaEffective?.context || null;

    return {
      ...prepared,
      options,
      data: {
        ...layoutData,
        ...props,
        ...supplied,
        __rnSdspaOptions: options,
        ...(context ? {
          pageContext: supplied.pageContext || context,
          $pageContext: supplied.$pageContext || context,
        } : {}),
      },
    };
  }

  async explain(input = {}) {
    const route = typeof input === 'string'
      ? findRoute(safeResolve(this.app, 'router'), input)
      : input.route || null;
    const routePath = input.path || route?.path || (typeof input === 'string' ? input : '/');
    const options = route?._sdspaOptions || input.options || {};
    const source = route?._sdspaSource || input.source || options.view || null;
    const effective = route?._sdspaEffective || await this.compiler.compile({
      route,
      routePath,
      ComponentClass: source,
      options,
      mode: 'explain',
    });
    return effective.toJSON({ context: true, origins: true });
  }

  registerConventionRoutes(router) {
    if (!router?.sdspa) return 0;
    let count = 0;
    for (const page of [...new Set(this.registry.pages.values())].sort((left, right) => left.path.localeCompare(right.path))) {
      if (!page.enabled || page.autoRoute === false || router.has?.('GET', page.path)) continue;
      const source = page.source || page.view;
      router.sdspa(page.path, source, {
        application: page.application,
        pageDefinition: page,
      });
      if (page.routeName) router.name(page.routeName);
      count++;
    }
    return count;
  }

  async discover() {
    if (!this.options.discovery.enabled) return [];
    const discovered = [];
    for (const [kind, relative] of Object.entries(this.options.discovery.paths)) {
      const root = path.resolve(this.root, relative);
      if (!isWithin(this.root, root)) throw new SdspaAuthoringError(`Discovery path '${relative}' escapes the application root.`, { code: 'SDSPA_DISCOVERY_PATH_ESCAPE' });
      const files = await walk(root, this.options.discovery.maxFiles);
      for (const file of files) {
        const target = await realpath(file).catch(() => file);
        if (!isWithin(root, target)) throw new SdspaAuthoringError(`Discovered definition '${file}' escapes its configured root.`, { code: 'SDSPA_DISCOVERY_SYMLINK_ESCAPE' });
        const imported = await import(`${pathToFileURL(target).href}?sdspa=${encodeURIComponent(String((await stat(target)).mtimeMs))}`);
        let exportName = 'default';
        let definition = imported.default;
        if (!definition) {
          exportName = Object.keys(imported).find((key) => /Definition$|Application$|Page$|Layout$|Shell$/.test(key)) || '';
          definition = exportName ? imported[exportName] : null;
        }
        if (!definition) continue;
        const registered = this._registerDiscovered(kind, definition);
        const module = path.relative(this.root, target).split(path.sep).join('/');
        const record = deepFreeze({
          kind: normalizeDefinitionKind(kind),
          id: registered.id,
          module,
          export: exportName,
          fingerprint: registered.fingerprint,
        });
        const key = definitionKey(record.kind, record.id);
        if (!this.discoveredKeys.has(key)) {
          this.discoveredKeys.add(key);
          this.discoveredDefinitions.push(record);
        }
        discovered.push(module);
      }
    }
    this.discoveredFiles = discovered;
    return discovered;
  }

  async loadManifest(options = {}) {
    const file = path.resolve(this.root, this.options.manifest.path);
    try {
      const source = await readFile(file, 'utf8');
      const manifest = JSON.parse(source);
      if (![1, 2].includes(Number(manifest.schemaVersion || 1))) {
        throw new SdspaAuthoringError(`Unsupported SDSPA application manifest schema '${manifest.schemaVersion}'.`, {
          code: 'SDSPA_APPLICATION_MANIFEST_SCHEMA_UNSUPPORTED',
          fix: 'Recompile the manifest with node raw sdspa:compile.',
        });
      }
      for (const record of manifest.definitions || []) await this._loadManifestDefinition(record);
      for (const application of manifest.applications || []) this.registerApplication(application, { replace: true });
      for (const shell of manifest.shells || manifest.layouts || []) this.registerShell(shell, { replace: true });
      for (const page of manifest.pages || []) this.registerPage(page, { replace: true });
      return manifest;
    } catch (error) {
      if (error.code === 'ENOENT' && options.required !== true) return null;
      if (error.code === 'ENOENT') {
        throw new SdspaAuthoringError(`Required SDSPA application manifest is missing: ${this.options.manifest.path}`, {
          code: 'SDSPA_APPLICATION_MANIFEST_REQUIRED',
          fix: 'Run node raw sdspa:compile before production deployment.',
        });
      }
      throw error;
    }
  }

  async compileManifest(options = {}) {
    const target = path.resolve(this.root, options.path || this.options.manifest.path);
    if (!isWithin(this.root, target)) throw new SdspaAuthoringError('SDSPA manifest path escapes application root.', { code: 'SDSPA_MANIFEST_PATH_ESCAPE' });

    const inline = {
      applications: inlineDefinitions(this.registry.applications, 'application', this.discoveredKeys),
      shells: inlineDefinitions(this.registry.shells, 'layout', this.discoveredKeys),
      pages: inlineDefinitions(this.registry.pages, 'page', this.discoveredKeys),
    };
    for (const [kind, entries] of Object.entries(inline)) {
      for (const entry of entries) assertManifestSerializable(entry, kind);
    }

    const manifest = deepFreeze({
      schemaVersion: 2,
      protocolVersion: 3,
      generatedAt: new Date().toISOString(),
      generatedBy: 'rawnode-sdspa-experience',
      definitions: [...this.discoveredDefinitions]
        .sort((left, right) => `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`)),
      ...inline,
      counts: {
        definitions: this.discoveredDefinitions.length,
        applications: inline.applications.length,
        shells: inline.shells.length,
        pages: inline.pages.length,
      },
    });
    if (options.write !== false) await atomicJson(target, manifest);
    return deepFreeze({ file: target, manifest });
  }

  snapshot() {
    return deepFreeze({
      enabled: this.options.enabled,
      booted: this.booted,
      root: this.root,
      options: sanitizeForInspection(this.options),
      registry: this.registry.snapshot(),
      discoveredFiles: [...this.discoveredFiles],
      discoveredDefinitions: [...this.discoveredDefinitions],
      lastError: this.lastError,
    });
  }

  _registerConfigurationDefaults() {
    const configuration = this.configuration?.value || this.configuration || {};
    const defaultShell = new SdspaShellDefinition({
      id: this.options.defaultShell,
      view: configuration.layout || 'layouts.app',
      target: configuration.layoutTarget || '#rn-layout',
      pageTarget: configuration.target || '#app',
      version: '1',
      compatibilityKey: this.options.defaultShellKey || null,
      buildId: process.env.RAWNODE_BUILD_ID || process.env.APP_BUILD_ID || null,
      defaults: {
        morph: configuration.morph,
        preserveScroll: configuration.preserveScroll,
        titleStrategy: configuration.titleStrategy,
        cache: configuration.cache,
        prefetch: configuration.prefetch,
        history: configuration.history,
        focus: configuration.focus,
        scroll: configuration.scroll,
      },
    });
    this.registerShell(defaultShell, { replace: true });
    this.registerApplication(new SdspaApplicationDefinition({
      id: this.options.defaultApplication,
      name: 'Default SDSPA Application',
      basePath: '/',
      shell: defaultShell.id,
      layouts: [defaultShell.id],
      defaults: {},
      discovery: { autoRoutes: false },
    }), { replace: true });

    for (const shell of this.options.shells) this.registerShell(shell, { replace: true });
    for (const application of this.options.applications) this.registerApplication(application, { replace: true });
    for (const page of this.options.pages) this.registerPage(page, { replace: true });
  }

  _registerDiscovered(kind, definition) {
    if (kind === 'applications') return this.registerApplication(definition, { replace: false });
    if (kind === 'shells' || kind === 'layouts') return this.registerShell(definition, { replace: false });
    if (kind === 'pages') return this.registerPage(definition, { replace: false });
    throw new SdspaAuthoringError(`Unsupported discovered SDSPA definition kind '${kind}'.`, {
      code: 'SDSPA_DISCOVERY_KIND_UNSUPPORTED',
    });
  }

  async _loadManifestDefinition(record = {}) {
    const kind = normalizeDefinitionKind(record.kind);
    const relative = String(record.module || '').trim().replaceAll('\\', '/');
    if (!relative || relative.startsWith('/') || relative.split('/').includes('..')) {
      throw new SdspaAuthoringError(`Unsafe SDSPA manifest module '${relative}'.`, {
        code: 'SDSPA_MANIFEST_MODULE_UNSAFE',
      });
    }
    const configuredRoot = discoveryRootForKind(this.options.discovery.paths, kind);
    const allowedRoot = path.resolve(this.root, configuredRoot);
    const target = path.resolve(this.root, relative);
    if (!isWithin(this.root, target) || !isWithin(allowedRoot, target)) {
      throw new SdspaAuthoringError(`SDSPA manifest module '${relative}' is outside its configured definition root.`, {
        code: 'SDSPA_MANIFEST_MODULE_OUTSIDE_ROOT',
        details: { kind, configuredRoot },
      });
    }
    await access(target);
    const canonical = await realpath(target);
    if (!isWithin(allowedRoot, canonical)) {
      throw new SdspaAuthoringError(`SDSPA manifest module '${relative}' resolves outside its configured definition root.`, {
        code: 'SDSPA_MANIFEST_MODULE_SYMLINK_ESCAPE',
      });
    }
    const imported = await import(pathToFileURL(canonical).href);
    const exportName = String(record.export || 'default');
    const definition = exportName === 'default' ? imported.default : imported[exportName];
    if (!definition) {
      throw new SdspaAuthoringError(`SDSPA manifest export '${exportName}' was not found in '${relative}'.`, {
        code: 'SDSPA_MANIFEST_EXPORT_MISSING',
      });
    }
    const registered = this._registerDiscovered(kindPlural(kind), definition);
    if (record.id && registered.id !== String(record.id)) {
      throw new SdspaAuthoringError(`SDSPA manifest identity mismatch for '${relative}'.`, {
        code: 'SDSPA_MANIFEST_IDENTITY_MISMATCH',
        details: { expected: record.id, actual: registered.id },
      });
    }
    if (record.fingerprint && registered.fingerprint !== record.fingerprint) {
      throw new SdspaAuthoringError(`SDSPA manifest fingerprint mismatch for '${relative}'.`, {
        code: 'SDSPA_MANIFEST_FINGERPRINT_MISMATCH',
        fix: 'Recompile the SDSPA manifest after changing a definition.',
        details: { expected: record.fingerprint, actual: registered.fingerprint },
      });
    }
    return registered;
  }
}

function normalizeOptions(configuration, options) {
  const source = configuration.authoring || configuration.experience?.authoring || {};
  const production = ['production', 'prod'].includes(String(process.env.NODE_ENV || process.env.APP_ENV || '').toLowerCase());
  return {
    enabled: source.enabled !== false,
    defaultApplication: String(source.defaultApplication || 'default'),
    defaultShell: String(source.defaultShell || 'default'),
    defaultShellKey: source.defaultShellKey || null,
    viewRoot: String(source.viewRoot || 'sdspa.pages'),
    exposeOrigins: source.exposeOrigins === true,
    freezeOnBoot: source.freezeOnBoot ?? production,
    applications: Array.isArray(source.applications) ? source.applications : [],
    shells: Array.isArray(source.shells) ? source.shells : [],
    pages: Array.isArray(source.pages) ? source.pages : [],
    discovery: {
      enabled: source.discovery?.enabled ?? !production,
      maxFiles: Math.max(1, Number(source.discovery?.maxFiles || 10_000)),
      paths: {
        applications: source.discovery?.paths?.applications || 'app/Sdspa/Applications',
        shells: source.discovery?.paths?.shells || source.discovery?.paths?.layouts || 'app/Sdspa/Layouts',
        pages: source.discovery?.paths?.pages || 'app/Sdspa/Pages',
      },
    },
    manifest: {
      enabled: source.manifest?.enabled !== false,
      required: source.manifest?.required ?? production,
      path: source.manifest?.path || 'storage/framework/sdspa/application-manifest.json',
    },
    limits: {
      maxApplications: source.limits?.maxApplications || 256,
      maxShells: source.limits?.maxShells || 1_024,
      maxPages: source.limits?.maxPages || 50_000,
    },
    ...options,
  };
}

function resolveSource(source, page) {
  if (source && typeof source !== 'string') return source;
  return page?.source || page?.view || source;
}

function findRoute(router, value) {
  if (!router) return null;
  const text = String(value || '');
  return router.routes?.find?.((route) => route.name === text || route.path === normalizeRoutePath(text)) || null;
}

async function walk(root, maximum, output = []) {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return output;
    throw error;
  }
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (output.length >= maximum) throw new SdspaAuthoringError(`SDSPA discovery exceeds ${maximum} files.`, { code: 'SDSPA_DISCOVERY_LIMIT' });
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(file, maximum, output);
    else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) output.push(file);
  }
  return output;
}

function isWithin(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function atomicJson(target, value) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o644 });
  await rename(temporary, target);
}


function normalizeDefinitionKind(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['application', 'applications'].includes(normalized)) return 'application';
  if (['layout', 'layouts', 'shell', 'shells'].includes(normalized)) return 'layout';
  if (['page', 'pages'].includes(normalized)) return 'page';
  throw new SdspaAuthoringError(`Unsupported SDSPA definition kind '${value}'.`, {
    code: 'SDSPA_DEFINITION_KIND_UNSUPPORTED',
  });
}

function kindPlural(kind) {
  if (kind === 'application') return 'applications';
  if (kind === 'layout') return 'shells';
  return 'pages';
}

function definitionKey(kind, id) {
  return `${normalizeDefinitionKind(kind)}:${String(id || '')}`;
}

function discoveryRootForKind(paths, kind) {
  if (kind === 'application') return paths.applications;
  if (kind === 'layout') return paths.shells || paths.layouts;
  return paths.pages;
}

function inlineDefinitions(map, kind, discoveredKeys) {
  return [...new Set(map.values())]
    .filter((definition) => !discoveredKeys.has(definitionKey(kind, definition.id)))
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((definition) => definition.toManifest?.() || definition.toJSON?.({ fingerprint: false }) || definition);
}

function assertManifestSerializable(value, label, seen = new WeakSet()) {
  if (typeof value === 'function') {
    throw new SdspaAuthoringError(`SDSPA ${label} manifest contains a function that has no module identity.`, {
      code: 'SDSPA_MANIFEST_FUNCTION_REQUIRES_MODULE',
      fix: 'Move the definition to its convention directory and recompile the manifest.',
    });
  }
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) {
    throw new SdspaAuthoringError(`SDSPA ${label} manifest contains a circular value.`, {
      code: 'SDSPA_MANIFEST_CIRCULAR_VALUE',
    });
  }
  seen.add(value);
  try {
    for (const child of Object.values(value)) assertManifestSerializable(child, label, seen);
  } finally {
    seen.delete(value);
  }
}

export default SdspaExperienceManager;
``````

## src/sdspa/application/SdspaPageContext.js

**File**: `src/sdspa/application/SdspaPageContext.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  deepFreeze,
  requestUrl,
  safeResolve,
  sanitizeForInspection,
} from './support.js';

export class SdspaPageContext {
  constructor(input = {}) {
    const req = input.req || input.request || null;
    const res = input.res || input.response || null;
    const url = input.url instanceof URL
      ? input.url
      : requestUrl(req, input.path || '/');
    const route = input.route || req?.route || null;
    const auth = input.auth || req?.auth || null;
    const user = input.user ?? req?.user ?? req?.context?.user ?? null;
    const tenant = input.tenant ?? req?.tenant ?? req?.context?.tenant ?? null;

    this.app = input.app || req?.app || res?.app || null;
    this.config = input.config || safeResolve(this.app, 'config', null);
    this.req = req;
    this.res = res;
    this.request = req;
    this.response = res;
    this.route = route;
    this.routeName = input.routeName || route?.name || req?.routeName || null;
    this.path = url.pathname;
    this.currentPath = url.pathname;
    this.url = url.href;
    this.method = String(req?.method || input.method || 'GET').toUpperCase();
    this.params = deepFreeze({ ...(req?.params || input.params || {}) });
    this.query = deepFreeze(Object.fromEntries(url.searchParams));
    this.user = user;
    this.auth = auth;
    this.tenant = tenant;
    this.session = input.session ?? req?.session ?? null;
    this.locale = input.locale ?? req?.locale ?? req?.context?.locale ?? null;
    this.signal = input.signal || req?.signal || req?.context?.signal || null;
    this.requestId = input.requestId || req?.id || req?.requestId || req?.context?.requestId || null;
    this.traceId = input.traceId || req?.traceId || req?.context?.traceId || this.requestId || null;
    this.isSdspaNavigation = input.isSdspaNavigation ?? detectsSdspaNavigation(req);
    this.isInitialRequest = input.isInitialRequest ?? !this.isSdspaNavigation;
    this.application = input.application || null;
    this.shell = input.shell || null;
    this.layout = input.layout || this.shell;
    this.page = input.page || null;
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.data = deepFreeze({ ...(input.data || {}) });
    Object.freeze(this);
  }

  with(input = {}) {
    return new SdspaPageContext({
      ...this,
      ...input,
      req: input.req || this.req,
      res: input.res || this.res,
    });
  }

  resolve(key, fallback = null) {
    return safeResolve(this.app, key, fallback);
  }

  routeIs(...patterns) {
    const name = String(this.routeName || '');
    const path = String(this.currentPath || '/');
    return patterns.flat(Infinity).some((pattern) => {
      if (pattern instanceof RegExp) return pattern.test(name) || pattern.test(path);
      const value = String(pattern || '').trim();
      if (!value) return false;
      if (value === name || value === path) return true;
      if (!value.includes('*')) return false;
      const expression = new RegExp(`^${escapeRegExp(value).replace(/\\\*/g, '.*')}$`);
      return expression.test(name) || expression.test(path);
    });
  }

  urlFor(name, params = {}, query = null) {
    const router = this.resolve('router');
    if (!router || typeof router.url !== 'function') {
      const error = new Error('RawNode Router.url() is unavailable in the current SDSPA page context.');
      error.code = 'SDSPA_CONTEXT_ROUTER_UNAVAILABLE';
      throw error;
    }
    return router.url(String(name), params || Object.create(null), query || null);
  }

  throwIfAborted(message = 'SDSPA page work was aborted.') {
    if (!this.signal?.aborted) return this;
    const reason = this.signal.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error(String(reason || message));
    error.name = 'AbortError';
    error.code = 'SDSPA_PAGE_ABORTED';
    throw error;
  }

  inspect() {
    return deepFreeze(sanitizeForInspection({
      routeName: this.routeName,
      path: this.path,
      url: this.url,
      method: this.method,
      requestId: this.requestId,
      traceId: this.traceId,
      isInitialRequest: this.isInitialRequest,
      isSdspaNavigation: this.isSdspaNavigation,
      params: this.params,
      query: this.query,
      locale: this.locale,
      application: this.application?.id || this.application || null,
      shell: this.shell?.id || this.shell || null,
      page: this.page?.id || this.page || null,
      tenant: this.tenant?.id || this.tenant?.key || this.tenant || null,
      user: this.user?.id || this.user?._id || null,
      metadata: this.metadata,
    }));
  }

  static create(input = {}) {
    return input instanceof this ? input : new this(input);
  }
}

function detectsSdspaNavigation(req) {
  const headers = req?.headers || {};
  for (const name of ['x-rawnode-sdspa', 'x-rawnode-spa', 'x-rawpress-spa', 'x-rn-sdspa']) {
    const value = headers[name] ?? headers[name.toUpperCase()];
    if (value === true || value === 1 || ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase())) return true;
  }
  try {
    const url = requestUrl(req, '/');
    for (const key of ['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode']) {
      if (url.searchParams.has(key)) return true;
    }
  } catch {}
  return false;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default SdspaPageContext;
``````

## src/sdspa/application/SdspaPageDefinition.js

**File**: `src/sdspa/application/SdspaPageDefinition.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  declaredValue,
  deepFreeze,
  fingerprint,
  normalizeIdentity,
  normalizeRoutePath,
  serializeFunction,
  staticValue,
  strings,
} from './support.js';

export class SdspaPageDefinition {
  static kind = 'page';

  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const identity = normalizeIdentity(source, Target, 'page');
    const declared = Object.create(null);
    const read = (key, fallback) => {
      const entry = declaredValue(source, Target, key);
      if (entry.declared) declared[key] = entry.value;
      return entry.declared ? entry.value : fallback;
    };

    this.id = identity.id;
    this.name = identity.name;
    this.version = identity.version;
    this.kind = 'page';
    this.description = String(read('description', '') || '');
    this.tags = deepFreeze(strings(read('tags', [])));
    this.enabled = read('enabled', true) !== false;
    this.application = read('application', null);
    this.path = normalizeRoutePath(read('path', `/${this.id}`));
    this.methods = deepFreeze(strings(read('methods', ['GET'])).map((entry) => entry.toUpperCase()));
    this.routeName = read('routeName', null);
    this.view = read('view', `sdspa.pages.${this.id}`);
    this.layout = read('layout', 'layouts.sdspa.app');
    this.shell = read('shell', null);
    this.target = String(read('target', '#app'));
    this.layoutTarget = String(read('layoutTarget', '#rn-layout'));
    this.layoutVersion = read('layoutVersion', null);
    this.layoutKey = read('layoutKey', read('layoutCompatibilityKey', null));
    this.buildId = read('buildId', null);
    this.middleware = deepFreeze(strings(read('middleware', [])));
    this.assets = deepFreeze(arrayOf(read('assets', [])));
    this.modules = deepFreeze(arrayOf(read('modules', read('pageModules', []))));
    this.regions = deepFreeze(arrayOf(read('regions', [])));
    this.variables = deepFreeze({ ...(read('variables', {}) || {}) });
    this.cache = deepFreeze({ ...(read('cache', {}) || {}) });
    this.prefetch = deepFreeze({ ...(read('prefetch', {}) || {}) });
    this.hydration = deepFreeze({ ...(read('hydration', {}) || {}) });
    this.transition = normalizeTransition(read('transition', {}));
    this.focus = deepFreeze({ ...(read('focus', {}) || {}) });
    this.scroll = deepFreeze({ ...(read('scroll', {}) || {}) });
    this.security = deepFreeze({
      sameOrigin: true,
      allowInlineScripts: false,
      allowedModulePrefixes: ['#', '/assets/js/'],
      ...(read('security', {}) || {}),
    });
    this.morph = read('morph', true);
    this.preserveScroll = read('preserveScroll', true);
    this.titleStrategy = String(read('titleStrategy', 'server'));
    this.shellMode = String(read('shellMode', 'preserve'));
    this.data = read('data', null);
    this.layoutData = read('layoutData', null);
    this.props = read('props', null);
    this.authorize = read('authorize', null);
    this.title = read('title', null);
    this.head = read('head', null);
    this.status = read('status', 200);
    this.autoRoute = read('autoRoute', true) !== false;
    this.metadata = deepFreeze({
      ...(staticValue(Target, 'metadata', {}) || {}),
      ...(source.metadata || source.meta || {}),
    });
    this.source = Target && Target !== SdspaPageDefinition ? Target : null;
    this.declared = deepFreeze({ ...declared });
    this.fingerprint = fingerprint(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  async resolveData(context = {}) {
    return typeof this.data === 'function' ? await this.data(context) : (this.data || {});
  }

  async resolveLayoutData(context = {}) {
    return typeof this.layoutData === 'function' ? await this.layoutData(context) : (this.layoutData || {});
  }

  async resolveTitle(context = {}) {
    return typeof this.title === 'function' ? await this.title(context) : this.title;
  }

  async resolveHead(context = {}) {
    return typeof this.head === 'function' ? await this.head(context) : (this.head || {});
  }

  toJSON(options = {}) {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      description: this.description,
      tags: this.tags,
      enabled: this.enabled,
      application: this.application,
      path: this.path,
      methods: this.methods,
      routeName: this.routeName,
      view: this.view,
      layout: this.layout,
      shell: this.shell,
      target: this.target,
      layoutTarget: this.layoutTarget,
      layoutVersion: this.layoutVersion,
      layoutKey: this.layoutKey,
      buildId: this.buildId,
      middleware: this.middleware,
      assets: this.assets,
      modules: this.modules,
      regions: this.regions,
      variables: this.variables,
      cache: this.cache,
      prefetch: this.prefetch,
      hydration: this.hydration,
      transition: this.transition,
      focus: this.focus,
      scroll: this.scroll,
      security: this.security,
      morph: this.morph,
      preserveScroll: this.preserveScroll,
      titleStrategy: this.titleStrategy,
      shellMode: this.shellMode,
      data: serializeFunction(this.data),
      layoutData: serializeFunction(this.layoutData),
      props: serializeFunction(this.props),
      authorize: serializeFunction(this.authorize),
      title: serializeFunction(this.title),
      head: serializeFunction(this.head),
      status: this.status,
      autoRoute: this.autoRoute,
      metadata: this.metadata,
    };
    if (options.declared === true) value.declared = this.declared;
    if (options.fingerprint !== false) value.fingerprint = this.fingerprint;
    return value;
  }

  toManifest() {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      ...this.declared,
    };
    if (this.application !== undefined && this.application !== null) value.application = this.application;
    if (this.path !== undefined && this.path !== null) value.path = this.path;
    if (this.routeName !== undefined && this.routeName !== null) value.routeName = this.routeName;
    if (this.view !== undefined && this.view !== null) value.view = this.view;
    return value;
  }

  static from(value) {
    if (value instanceof this) return value;
    if (typeof value === 'function') return new this({}, value);
    return new this(value || {}, value?.constructor);
  }
}

function arrayOf(value) {
  return value == null ? [] : Array.isArray(value) ? value.slice() : [value];
}

function normalizeTransition(value) {
  if (typeof value === 'string') return deepFreeze({ name: value });
  return deepFreeze({ ...(value || {}) });
}

export default SdspaPageDefinition;
``````

## src/sdspa/application/SdspaShellDefinition.js

**File**: `src/sdspa/application/SdspaShellDefinition.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  declaredValue,
  deepFreeze,
  fingerprint,
  normalizeIdentity,
  serializeFunction,
  staticValue,
  strings,
} from './support.js';

export class SdspaShellDefinition {
  static kind = 'layout';

  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const identity = normalizeIdentity(source, Target, 'layout');
    const declared = Object.create(null);
    const read = (key, fallback) => {
      const entry = declaredValue(source, Target, key);
      if (entry.declared) declared[key] = entry.value;
      return entry.declared ? entry.value : fallback;
    };

    this.id = identity.id;
    this.name = identity.name;
    this.version = identity.version;
    this.kind = 'layout';
    this.description = String(read('description', '') || '');
    this.tags = deepFreeze(strings(read('tags', [])));
    this.enabled = read('enabled', true) !== false;
    this.view = String(read('view', `layouts.sdspa.${this.id}`));
    this.target = String(read('target', '#rn-layout'));
    this.pageTarget = String(read('pageTarget', '#app'));
    this.compatibilityKey = read('compatibilityKey', read('key', null));
    this.buildId = read('buildId', null);
    this.importMapBuildId = read('importMapBuildId', null);
    this.importMapHash = read('importMapHash', null);
    this.assets = deepFreeze(strings(read('assets', [])));
    this.modules = deepFreeze(arrayOf(read('modules', [])));
    this.regions = deepFreeze(arrayOf(read('regions', [])));
    this.defaults = deepFreeze({ ...(read('defaults', {}) || {}) });
    this.layoutData = read('layoutData', read('data', null));
    this.data = this.layoutData;
    this.menu = read('menu', null);
    this.security = deepFreeze({
      sameOrigin: true,
      allowInlineScripts: false,
      ...(read('security', {}) || {}),
    });
    this.metadata = deepFreeze({
      ...(staticValue(Target, 'metadata', {}) || {}),
      ...(source.metadata || source.meta || {}),
    });
    this.declared = deepFreeze({ ...declared });
    this.fingerprint = fingerprint(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  toJSON(options = {}) {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      description: this.description,
      tags: this.tags,
      enabled: this.enabled,
      view: this.view,
      target: this.target,
      pageTarget: this.pageTarget,
      compatibilityKey: this.compatibilityKey,
      buildId: this.buildId,
      importMapBuildId: this.importMapBuildId,
      importMapHash: this.importMapHash,
      assets: this.assets,
      modules: this.modules,
      regions: this.regions,
      defaults: this.defaults,
      layoutData: serializeFunction(this.layoutData),
      data: serializeFunction(this.data),
      menu: serializeFunction(this.menu),
      security: this.security,
      metadata: this.metadata,
    };
    if (options.declared === true) value.declared = this.declared;
    if (options.fingerprint !== false) value.fingerprint = this.fingerprint;
    return value;
  }

  toManifest() {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      ...this.declared,
    };
    if (this.view !== undefined && this.view !== null) value.view = this.view;
    if (this.target !== undefined && this.target !== null) value.target = this.target;
    if (this.pageTarget !== undefined && this.pageTarget !== null) value.pageTarget = this.pageTarget;
    if (this.compatibilityKey !== undefined && this.compatibilityKey !== null) value.compatibilityKey = this.compatibilityKey;
    if (this.buildId !== undefined && this.buildId !== null) value.buildId = this.buildId;
    if (this.importMapBuildId !== undefined && this.importMapBuildId !== null) value.importMapBuildId = this.importMapBuildId;
    if (this.importMapHash !== undefined && this.importMapHash !== null) value.importMapHash = this.importMapHash;
    return value;
  }

  static from(value) {
    if (value instanceof this) return value;
    if (typeof value === 'function') return new this({}, value);
    return new this(value || {}, value?.constructor);
  }
}

export const SdspaLayoutDefinition = SdspaShellDefinition;

function arrayOf(value) {
  return value == null ? [] : Array.isArray(value) ? value.slice() : [value];
}

export default SdspaShellDefinition;
``````

## src/sdspa/application/define.js

**File**: `src/sdspa/application/define.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { SdspaApplicationDefinition } from './SdspaApplicationDefinition.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';

export function defineSdspaApplication(value = {}) {
  return SdspaApplicationDefinition.from(value);
}

export function defineSdspaShell(value = {}) {
  return SdspaShellDefinition.from(value);
}

export function defineSdspaPage(value = {}) {
  return SdspaPageDefinition.from(value);
}

export const defineApplication = defineSdspaApplication;
export const defineShell = defineSdspaShell;
export const defineLayout = defineSdspaShell;
export const definePage = defineSdspaPage;
``````

## src/sdspa/application/index.js

**File**: `src/sdspa/application/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

export * from './SdspaAuthoringError.js';
export * from './support.js';
export * from './merge.js';
export * from './SdspaPageContext.js';
export * from './SdspaApplicationDefinition.js';
export * from './SdspaShellDefinition.js';
export * from './SdspaPageDefinition.js';
export * from './SdspaEffectiveDescriptor.js';
export * from './SdspaConventionResolver.js';
export * from './SdspaApplicationRegistry.js';
export * from './SdspaDescriptorCompiler.js';
export * from './SdspaExperienceManager.js';
export * from './define.js';
``````

## src/sdspa/application/merge.js

**File**: `src/sdspa/application/merge.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  BLOCKED_KEYS,
  clone,
  deepFreeze,
  isPlainObject,
  uniqueByIdentity,
} from './support.js';

export const SDSPA_CLEAR = Symbol.for('RawNode.SDSPA.Clear');

export function clearSdspa() {
  return Object.freeze({ __rawnodeSdspaClear: true });
}

export function isSdspaClear(value) {
  return value === SDSPA_CLEAR
    || (isPlainObject(value) && value.__rawnodeSdspaClear === true);
}

const DEFAULT_APPEND_PATHS = Object.freeze([
  'middleware',
  'assets',
  'modules',
  'regions',
  'tags',
  'integrations',
  'layoutAssets',
]);

export function mergeDescriptorLayers(layers = [], options = {}) {
  const appendPaths = new Set([
    ...DEFAULT_APPEND_PATHS,
    ...(options.appendPaths || []),
  ]);
  const value = Object.create(null);
  const origins = Object.create(null);
  const appliedLayers = [];

  for (const entry of layers) {
    if (!entry || !isPlainObject(entry.value)) continue;
    const source = String(entry.name || `layer-${appliedLayers.length + 1}`);
    applyObject(value, entry.value, '', source, origins, appendPaths);
    appliedLayers.push(Object.freeze({
      name: source,
      precedence: Number(entry.precedence || appliedLayers.length),
    }));
  }

  return deepFreeze({
    value,
    origins,
    layers: appliedLayers,
  });
}

function applyObject(target, source, parentPath, sourceName, origins, appendPaths) {
  for (const [key, incoming] of Object.entries(source)) {
    if (BLOCKED_KEYS.has(key) || incoming === undefined) continue;
    const fieldPath = parentPath ? `${parentPath}.${key}` : key;

    if (isSdspaClear(incoming)) {
      target[key] = null;
      origins[fieldPath] = origin(sourceName, 'clear', null);
      continue;
    }

    if (Array.isArray(incoming)) {
      if (appendPaths.has(fieldPath) || appendPaths.has(key)) {
        const previous = Array.isArray(target[key]) ? target[key] : [];
        target[key] = uniqueByIdentity([...previous, ...incoming.map(clone)]);
        origins[fieldPath] = origin(sourceName, 'append', target[key]);
      } else {
        target[key] = incoming.map(clone);
        origins[fieldPath] = origin(sourceName, 'replace', target[key]);
      }
      continue;
    }

    if (isPlainObject(incoming)) {
      if (!isPlainObject(target[key])) target[key] = Object.create(null);
      applyObject(target[key], incoming, fieldPath, sourceName, origins, appendPaths);
      if (!origins[fieldPath]) origins[fieldPath] = origin(sourceName, 'merge', target[key]);
      continue;
    }

    target[key] = incoming;
    origins[fieldPath] = origin(sourceName, 'replace', incoming);
  }
}

function origin(source, action, value) {
  return Object.freeze({ source, action, value: clone(value) });
}

export default mergeDescriptorLayers;
``````

## src/sdspa/application/support.js

**File**: `src/sdspa/application/support.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { createHash } from 'node:crypto';
import path from 'node:path';

export const BLOCKED_KEYS = new Set([
  '__proto__',
  'prototype',
  'constructor',
]);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function array(value) {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}

export function strings(value, maximum = 10_000) {
  const output = [];
  const seen = new Set();
  for (const entry of array(value).flat(Infinity)) {
    const normalized = String(entry ?? '').trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    output.push(normalized);
    if (output.length >= maximum) break;
  }
  return output;
}

export function kebab(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function pascal(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((entry) => entry[0].toUpperCase() + entry.slice(1))
    .join('');
}

export function normalizeRoutePath(value = '/') {
  let output = String(value || '/').trim() || '/';
  if (!output.startsWith('/')) output = `/${output}`;
  output = output.replace(/\/{2,}/g, '/');
  return output.length > 1 ? output.replace(/\/+$/g, '') : '/';
}

export function normalizeBasePath(value = '/') {
  return normalizeRoutePath(value);
}

export function joinRoutePath(base, child) {
  const left = normalizeBasePath(base);
  const right = String(child || '').trim();
  if (!right || right === '/') return left;
  return normalizeRoutePath(`${left === '/' ? '' : left}/${right.replace(/^\/+/, '')}`);
}

export function routeNameFromPath(value, prefix = '') {
  const pathName = normalizeRoutePath(value);
  const route = pathName === '/'
    ? 'index'
    : pathName.replace(/^\/+/, '').replace(/[:*]/g, '').replace(/\/+|[^A-Za-z0-9_.-]+/g, '.').replace(/\.+/g, '.').replace(/^\.|\.$/g, '');
  const cleanPrefix = String(prefix || '').trim().replace(/\.+$/g, '');
  return cleanPrefix ? `${cleanPrefix}.${route || 'index'}` : route || 'index';
}

export function viewNameFromPath(value, options = {}) {
  const basePath = normalizeBasePath(options.basePath || '/');
  const fullPath = normalizeRoutePath(value);
  let relative = fullPath;
  if (basePath !== '/' && (fullPath === basePath || fullPath.startsWith(`${basePath}/`))) {
    relative = fullPath.slice(basePath.length) || '/';
  }
  const segments = relative.split('/').filter(Boolean).map((entry) => kebab(entry.replace(/^:/, ''))).filter(Boolean);
  const suffix = segments.length ? segments.join('.') : 'index';
  const root = String(options.viewRoot || 'sdspa.pages').replace(/\.+$/g, '');
  const namespace = String(options.namespace || '').trim().replace(/^\.+|\.+$/g, '');
  return [root, namespace, suffix].filter(Boolean).join('.');
}

export function staticValue(Target, key, fallback = undefined) {
  try {
    return Target?.[key] === undefined ? fallback : Target[key];
  } catch {
    return fallback;
  }
}

export function declaredValue(source, Target, key) {
  if (isPlainObject(source) && Object.prototype.hasOwnProperty.call(source, key)) {
    return { declared: true, value: source[key] };
  }
  try {
    if (Target && Object.prototype.hasOwnProperty.call(Target, key)) {
      return { declared: true, value: Target[key] };
    }
  } catch {}
  return { declared: false, value: undefined };
}

export function normalizeIdentity(source, Target, kind) {
  const name = String(
    source?.name
      || staticValue(Target, 'displayName')
      || staticValue(Target, 'name')
      || Target?.name
      || kind,
  );
  const id = String(
    source?.id
      || staticValue(Target, 'id')
      || kebab(name.replace(new RegExp(`${kind}$`, 'i'), ''))
      || kind,
  );
  return {
    id,
    name,
    version: String(source?.version || staticValue(Target, 'version') || '1.0.0'),
  };
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    if (Array.isArray(value)) return value.map(clone);
    const output = Object.create(null);
    for (const [key, child] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key)) continue;
      output[key] = clone(child);
    }
    return output;
  }
}

function stableValue(value, seen = new WeakSet()) {
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (typeof value === 'symbol') return `[symbol:${value.description || ''}]`;
  if (typeof value === 'bigint') return String(value);
  if (value == null || typeof value !== 'object') {
    return typeof value === 'number' && !Number.isFinite(value) ? null : value;
  }
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return value.toString('base64');
    if (typeof value.toJSON === 'function') return stableValue(value.toJSON(), seen);
    const output = Object.create(null);
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key) || value[key] === undefined) continue;
      output[key] = stableValue(value[key], seen);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableJson(value, space = 0) {
  return JSON.stringify(stableValue(value), null, space);
}

export function fingerprint(value) {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

export function serializeFunction(value) {
  return typeof value === 'function' ? `[function:${value.name || 'anonymous'}]` : value;
}

export async function resolveProvider(provider, context, fallback = undefined) {
  if (provider === undefined) return fallback;
  return typeof provider === 'function' ? await provider(context) : provider;
}

export function safeResolve(app, names, fallback = null) {
  const list = Array.isArray(names) ? names : [names];
  for (const name of list) {
    for (const target of [app, app?.container].filter(Boolean)) {
      for (const method of ['resolve', 'make', 'get']) {
        try {
          if (typeof target?.[method] !== 'function') continue;
          const value = target[method](name);
          if (value != null) return value;
        } catch {}
      }
    }
  }
  return fallback;
}

export function appRoot(app = null) {
  for (const value of [app?.rootPath, app?.basePath, app?.path, process.cwd()]) {
    try {
      const resolved = typeof value === 'function' ? value.call(app) : value;
      if (typeof resolved === 'string' && resolved.trim()) return path.resolve(resolved);
    } catch {}
  }
  return path.resolve(process.cwd());
}

export function requestUrl(req, fallback = '/') {
  const raw = String(req?.url || req?.raw?.url || fallback || '/');
  const headers = req?.headers || {};
  const forwardedProto = String(headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (req?.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = String(headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || headers.host || 'rawnode.local';
  try {
    return new URL(raw, `${protocol}://${host}/`);
  } catch {
    return new URL(normalizeRoutePath(fallback), 'http://rawnode.local/');
  }
}

export function uniqueByIdentity(values) {
  const output = [];
  const seen = new Set();
  for (const value of values) {
    const key = typeof value === 'string'
      ? `string:${value}`
      : `object:${value?.id || value?.specifier || value?.url || stableJson(value)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(value);
  }
  return output;
}

export function sanitizeForInspection(value, options = {}, seen = new WeakSet(), depth = 0) {
  const maxDepth = Number(options.maxDepth || 20);
  const maxArray = Number(options.maxArray || 2_048);
  const maxKeys = Number(options.maxKeys || 8_192);
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (typeof value === 'symbol') return `[symbol:${value.description || ''}]`;
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (depth > maxDepth) return '[truncated]';
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.slice(0, maxArray).map((entry) => sanitizeForInspection(entry, options, seen, depth + 1));
    const output = Object.create(null);
    let count = 0;
    for (const [key, child] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key) || ++count > maxKeys) break;
      output[key] = sanitizeForInspection(child, options, seen, depth + 1);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}
``````

## src/sdspa/console/SdspaApplicationsCommand.js

**File**: `src/sdspa/console/SdspaApplicationsCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { resolveService, write } from './support.js';

export class SdspaApplicationsCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:applications {--json : Emit JSON}';
  static command = 'sdspa:applications';
  static description = 'List compiled SDSPA applications, shells, and page counts.';
  signature = SdspaApplicationsCommand.signature;
  description = SdspaApplicationsCommand.description;

  async handle() {
    const registry = resolveService(this, 'sdspa.applications');
    const snapshot = registry?.snapshot?.() || { applications: [], shells: [], pages: [] };
    write(this, {
      ok: !!registry,
      counts: snapshot.counts || {},
      applications: (snapshot.applications || []).map((application) => ({
        id: application.id,
        basePath: application.basePath,
        shell: application.shell,
        pages: (snapshot.pages || []).filter((page) => page.application === application.id).length,
      })),
      shells: (snapshot.shells || []).map((shell) => ({
        id: shell.id,
        view: shell.view,
        target: shell.target,
        pageTarget: shell.pageTarget,
        version: shell.version,
      })),
    });
    return registry ? 0 : 1;
  }
}

export default SdspaApplicationsCommand;
``````

## src/sdspa/console/SdspaCompileCommand.js

**File**: `src/sdspa/console/SdspaCompileCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { option, resolveService, write } from './support.js';

export class SdspaCompileCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:compile {--path= : Override manifest path} {--dry-run : Do not write} {--json : Emit JSON}';
  static command = 'sdspa:compile';
  static description = 'Compile application, shell, and page definitions into the bounded production SDSPA manifest.';
  signature = SdspaCompileCommand.signature;
  description = SdspaCompileCommand.description;

  async handle() {
    const experience = resolveService(this, 'sdspa.experience');
    if (!experience?.compileManifest) {
      write(this, { ok: false, code: 'SDSPA_EXPERIENCE_MISSING' });
      return 1;
    }
    const path = option(this, 'path', undefined);
    const dryRun = option(this, 'dry-run', false) === true;
    const result = await experience.compileManifest({ path, write: !dryRun });
    write(this, {
      ok: true,
      dryRun,
      file: result.file,
      counts: result.manifest.counts,
      generatedAt: result.manifest.generatedAt,
    });
    return 0;
  }
}

export default SdspaCompileCommand;
``````

## src/sdspa/console/SdspaExplainCommand.js

**File**: `src/sdspa/console/SdspaExplainCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { option, resolveService, write } from './support.js';

export class SdspaExplainCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:explain {page} {--field= : Explain one effective field} {--json : Emit JSON}';
  static command = 'sdspa:explain';
  static description = 'Explain a page effective descriptor and the origin of every inherited SDSPA field.';
  signature = SdspaExplainCommand.signature;
  description = SdspaExplainCommand.description;

  async handle() {
    const experience = resolveService(this, 'sdspa.experience');
    if (!experience?.explain) {
      write(this, { ok: false, code: 'SDSPA_EXPERIENCE_MISSING', message: 'sdspa.experience is not registered.' });
      return 1;
    }
    const page = this.argument?.('page') || this.args?.page || '/';
    const field = option(this, 'field', null);
    const result = await experience.explain(String(page));
    write(this, field ? {
      page,
      field,
      value: getPath(result.options, field),
      origin: result.origins?.[field] || null,
      layers: result.layers,
      fingerprint: result.fingerprint,
    } : result);
    return 0;
  }
}

function getPath(value, path) {
  let cursor = value;
  for (const segment of String(path || '').split('.').filter(Boolean)) {
    if (cursor == null) return undefined;
    cursor = cursor[segment];
  }
  return cursor;
}

export default SdspaExplainCommand;
``````

## src/sdspa/console/SdspaMigrateScanCommand.js

**File**: `src/sdspa/console/SdspaMigrateScanCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { option, write } from './support.js';

const REPEATED = Object.freeze([
  'layout',
  'target',
  'layoutTarget',
  'layoutVersion',
  'layoutKey',
  'buildId',
  'titleStrategy',
  'morph',
  'preserveScroll',
]);

export class SdspaMigrateScanCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:migrate:scan {--path=routes : Source path} {--json : Emit JSON}';
  static command = 'sdspa:migrate:scan';
  static description = 'Scan application sources for repeated SDSPA shell boilerplate without rewriting files.';
  signature = SdspaMigrateScanCommand.signature;
  description = SdspaMigrateScanCommand.description;

  async handle() {
    const root = path.resolve(this.app?.rootPath || this.app?.basePath || process.cwd());
    const relative = String(option(this, 'path', 'routes'));
    const target = path.resolve(root, relative);
    const files = await walk(target);
    const findings = [];
    for (const file of files) {
      const source = await readFile(file, 'utf8');
      const fields = REPEATED.filter((field) => new RegExp(`\\b${field}\\s*:`).test(source));
      if (fields.length < 3) continue;
      findings.push({
        file: path.relative(root, file).split(path.sep).join('/'),
        fields,
        recommendation: fields.length >= 6
          ? 'Move shared values into an SdspaApplicationDefinition/SdspaShellDefinition.'
          : 'Replace repeated values with an application or page definition.',
      });
    }
    write(this, { ok: true, root: relative, scanned: files.length, findings });
    return findings.length ? 2 : 0;
  }
}

async function walk(root, output = []) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return output; throw error; }
  for (const entry of entries) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(file, output);
    else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) output.push(file);
  }
  return output;
}

export default SdspaMigrateScanCommand;
``````

## src/sdspa/console/SdspaPagesCommand.js

**File**: `src/sdspa/console/SdspaPagesCommand.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { option, resolveService, write } from './support.js';

export class SdspaPagesCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:pages {--application= : Filter by application} {--json : Emit JSON}';
  static command = 'sdspa:pages';
  static description = 'List convention, manifest, and explicit SDSPA pages.';
  signature = SdspaPagesCommand.signature;
  description = SdspaPagesCommand.description;

  async handle() {
    const registry = resolveService(this, 'sdspa.applications');
    const application = option(this, 'application', null);
    const pages = registry?.snapshot?.().pages || [];
    const filtered = application
      ? pages.filter((page) => page.application === application)
      : pages;
    write(this, {
      ok: !!registry,
      count: filtered.length,
      pages: filtered.map((page) => ({
        id: page.id,
        application: page.application,
        path: page.path,
        routeName: page.routeName,
        view: page.view,
        autoRoute: page.autoRoute,
      })),
    });
    return registry ? 0 : 1;
  }
}

export default SdspaPagesCommand;
``````

## src/sdspa/console/index.js

**File**: `src/sdspa/console/index.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';
import { SdspaDoctorCommand } from './SdspaDoctorCommand.js';
import { SdspaManifestCommand } from './SdspaManifestCommand.js';
import { SdspaStatusCommand } from './SdspaStatusCommand.js';
import { SdspaTraceCommand } from './SdspaTraceCommand.js';

export { SdspaDoctorCommand, SdspaManifestCommand, SdspaStatusCommand, SdspaTraceCommand };
export const SDSPA_COMMANDS = Object.freeze([
  SdspaDoctorCommand,
  SdspaManifestCommand,
  SdspaStatusCommand,
  SdspaTraceCommand,
]);
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';
import { SdspaDoctorCommand } from './SdspaDoctorCommand.js';
import { SdspaManifestCommand } from './SdspaManifestCommand.js';
import { SdspaStatusCommand } from './SdspaStatusCommand.js';
import { SdspaTraceCommand } from './SdspaTraceCommand.js';
import { SdspaExplainCommand } from './SdspaExplainCommand.js';
import { SdspaApplicationsCommand } from './SdspaApplicationsCommand.js';
import { SdspaPagesCommand } from './SdspaPagesCommand.js';
import { SdspaCompileCommand } from './SdspaCompileCommand.js';
import { SdspaMigrateScanCommand } from './SdspaMigrateScanCommand.js';

export {
  SdspaDoctorCommand,
  SdspaManifestCommand,
  SdspaStatusCommand,
  SdspaTraceCommand,
  SdspaExplainCommand,
  SdspaApplicationsCommand,
  SdspaPagesCommand,
  SdspaCompileCommand,
  SdspaMigrateScanCommand,
};

export const SDSPA_COMMANDS = Object.freeze([
  SdspaDoctorCommand,
  SdspaManifestCommand,
  SdspaStatusCommand,
  SdspaTraceCommand,
  SdspaExplainCommand,
  SdspaApplicationsCommand,
  SdspaPagesCommand,
  SdspaCompileCommand,
  SdspaMigrateScanCommand,
]);
``````

## src/sdspa/core/SdspaConfiguration.js

**File**: `src/sdspa/core/SdspaConfiguration.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

import {
  deepFreeze,
  isPlainObject,
  normalizeBoolean,
  normalizeDuration,
  normalizeList,
  positiveInteger,
} from './support.js';
import { SdspaConfigurationError } from './errors.js';
import { resolveSdspaCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';

const DEFAULTS = Object.freeze({
  enabled: true,
  profile: 'enterprise',
  layout: 'layouts.app',
  target: '#app',
  layoutTarget: '#rn-layout',
  layoutOnSpa: true,
  morph: true,
  preserveScroll: true,
  titleStrategy: 'server',
  regions: Object.freeze([]),
  middleware: Object.freeze([]),
  protocol: Object.freeze({
    version: 3,
    acceptedVersions: Object.freeze([3, 2]),
    requestHeaders: Object.freeze(['X-RawNode-SDSPA', 'X-RawNode-SPA', 'X-RawPress-SPA', 'X-RN-SDSPA']),
    queryKeys: Object.freeze(['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode']),
    html: true,
    json: true,
    navigationResponse: 'json',
    maxManifestBytes: 512 * 1024,
    maxHeaderBytes: 16 * 1024,
  }),
  head: Object.freeze({
    enabled: true,
    managedAttribute: 'data-rn-head-key',
    shellAttribute: 'data-rn-head-shell',
    allowInlineScripts: false,
    allowJsonLd: true,
  }),
  navigation: Object.freeze({
    enabled: true,
    sameOrigin: true,
    interceptLinks: true,
    interceptForms: true,
    interceptMultipart: false,
    interceptUnsafeForms: false,
    timeoutMs: 30_000,
    allowedPrefixes: Object.freeze(['/']),
    deny: Object.freeze([]),
    allowedModulePathPrefixes: Object.freeze(['/assets/js/']),
    allowedAssetPathPrefixes: Object.freeze(['/assets/']),
    redirectLimit: 10,
    fallback: 'reload',
  }),
  history: Object.freeze({ enabled: true, restoreOnPop: true, stateBytes: 64 * 1024 }),
  scroll: Object.freeze({ restore: true, topOnNavigate: true, preserveContainers: true }),
  focus: Object.freeze({ restore: true, target: null, announce: true }),
  client: Object.freeze({ enabled: true, scriptPath: '/assets/js/rawnode-sdspa.js', autoStart: true, exposeGlobal: true }),
  lifecycle: Object.freeze({ modulesRequired: true, unmountTimeoutMs: 5_000, mountTimeoutMs: 15_000, hydrationTimeoutMs: 15_000, liveTimeoutMs: 10_000, editorTimeoutMs: 15_000 }),
  assets: Object.freeze({
    waitForStyles: true,
    waitForCriticalImages: true,
    styleTimeoutMs: 10_000,
    scriptTimeoutMs: 15_000,
    imageTimeoutMs: 10_000,
    failFast: true,
    allowInlineScripts: false,
    allowClassicScripts: false,
    allowInlineStyles: false,
    maxRecords: 10_000,
    maxPerPage: 512,
    allowedModulePrefixes: Object.freeze(['#', '/assets/js/', './', '../']),
    allowedOrigins: Object.freeze([]),
  }),
  prefetch: Object.freeze({ enabled: true, mode: 'intent', intent: true, maxConcurrent: 2, maxEntries: 64, maxBytes: 8 * 1024 * 1024, ttlMs: 30_000, hoverDelayMs: 75 }),
  cache: Object.freeze({ enabled: true, maxEntries: 64, maxBytes: 16 * 1024 * 1024, ttlMs: 30_000, offline: 'last-success' }),
  security: Object.freeze({ sameOrigin: true, allowedOrigins: Object.freeze([]), allowedRedirectOrigins: Object.freeze([]), requireNonceForScripts: false, failOnCrossOrigin: false, rejectInlineScripts: true, redact: true }),
  diagnostics: Object.freeze({ enabled: true, internalRoutes: false, authorize: null, basePath: '/__rawnode/sdspa' }),
  metrics: Object.freeze({ enabled: true, prefix: 'rawnode_sdspa', historyLimit: 256 }),
  trace: Object.freeze({ enabled: false, console: false, historyLimit: 100, redact: true }),
  middlewareLayer: Object.freeze({ enabled: true, global: true, allowedMethods: Object.freeze(['GET', 'HEAD']), markAccepted: true }),
  manifest: Object.freeze({ maxRoutes: 10_000, maxAssets: 10_000, strict: false }),
  limits: Object.freeze({ maxHtmlBytes: 4 * 1024 * 1024, maxAssets: 512, maxRegions: 128, maxStateBytes: 512 * 1024, maxTitleBytes: 8 * 1024 }),
  compatibility: Object.freeze({ profile: 'enterprise' }),
});

export class SdspaConfiguration {
  constructor(input = {}) {
    const supplied = input instanceof SdspaConfiguration ? input.value : input;
    const profileName = supplied?.compatibility?.profile || supplied?.profile || DEFAULTS.profile;
    const compatibility = resolveSdspaCompatibilityProfile(profileName, supplied?.compatibility || {});
    this.value = deepFreeze(normalizeConfiguration(deepMerge(DEFAULTS, compatibility.defaults || {}, supplied || {}), compatibility));
    this.profile = compatibility;
    Object.freeze(this);
  }

  static from(input = {}) {
    return input instanceof SdspaConfiguration ? input : new SdspaConfiguration(input);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const segment of String(path).split('.')) {
      if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, segment)) return fallback;
      cursor = cursor[segment];
    }
    return cursor === undefined ? fallback : cursor;
  }

  toJSON() { return cloneValue(this.value); }
}

export const SDSPA_CONFIGURATION_DEFAULTS = DEFAULTS;

function normalizeConfiguration(source, compatibility) {
  const output = deepMerge(DEFAULTS, source);
  output.enabled = normalizeBoolean(output.enabled, true);
  output.profile = String(output.profile || compatibility.name || 'enterprise');
  output.layout = output.layout === false ? false : normalizeNonEmpty(output.layout, 'layouts.app');
  output.target = normalizeSelector(output.target, '#app', 'target');
  output.layoutTarget = normalizeSelector(output.layoutTarget, '#rn-layout', 'layoutTarget');
  output.layoutOnSpa = normalizeBoolean(output.layoutOnSpa, true);
  output.morph = normalizeBoolean(output.morph, true);
  output.preserveScroll = normalizeBoolean(output.preserveScroll, true);
  output.titleStrategy = ['server', 'client', 'preserve'].includes(String(output.titleStrategy)) ? String(output.titleStrategy) : 'server';
  output.regions = normalizeList(output.regions).slice(0, 128);
  output.middleware = normalizeList(output.middleware).slice(0, 128);

  output.protocol.version = positiveInteger(output.protocol.version, 3, 2, 3);
  output.protocol.acceptedVersions = [...new Set((Array.isArray(output.protocol.acceptedVersions) ? output.protocol.acceptedVersions : [3, 2]).map(Number).filter((value) => Number.isInteger(value) && value >= 2 && value <= 3))];
  if (!output.protocol.acceptedVersions.includes(output.protocol.version)) output.protocol.acceptedVersions.unshift(output.protocol.version);
  output.protocol.requestHeaders = normalizeList(output.protocol.requestHeaders, DEFAULTS.protocol.requestHeaders).slice(0, 32);
  output.protocol.queryKeys = normalizeList(output.protocol.queryKeys, DEFAULTS.protocol.queryKeys).slice(0, 32);
  output.protocol.html = normalizeBoolean(output.protocol.html, true);
  output.protocol.json = normalizeBoolean(output.protocol.json, true);
  output.protocol.navigationResponse = output.protocol.navigationResponse === 'html' ? 'html' : 'json';
  output.protocol.maxManifestBytes = positiveInteger(output.protocol.maxManifestBytes, DEFAULTS.protocol.maxManifestBytes, 1024, 16 * 1024 * 1024);
  output.protocol.maxHeaderBytes = positiveInteger(output.protocol.maxHeaderBytes, DEFAULTS.protocol.maxHeaderBytes, 1024, 128 * 1024);

  output.navigation.timeoutMs = normalizeDuration(output.navigation.timeoutMs, 30_000);
  output.navigation.allowedPrefixes = normalizeList(output.navigation.allowedPrefixes, ['/']);
  output.navigation.deny = normalizeList(output.navigation.deny);
  output.navigation.allowedModulePathPrefixes = normalizeList(output.navigation.allowedModulePathPrefixes, ['/assets/js/']);
  output.navigation.allowedAssetPathPrefixes = normalizeList(output.navigation.allowedAssetPathPrefixes, ['/assets/']);
  output.navigation.redirectLimit = positiveInteger(output.navigation.redirectLimit, 10, 0, 50);
  output.navigation.fallback = ['reload', 'error', 'none'].includes(output.navigation.fallback) ? output.navigation.fallback : 'reload';
  for (const key of ['enabled', 'sameOrigin', 'interceptLinks', 'interceptForms', 'interceptMultipart', 'interceptUnsafeForms']) output.navigation[key] = normalizeBoolean(output.navigation[key], DEFAULTS.navigation[key]);

  output.history.stateBytes = positiveInteger(output.history.stateBytes, DEFAULTS.history.stateBytes, 1024, 4 * 1024 * 1024);
  output.history.enabled = normalizeBoolean(output.history.enabled, true);
  output.history.restoreOnPop = normalizeBoolean(output.history.restoreOnPop, true);
  output.scroll.restore = normalizeBoolean(output.scroll.restore, true);
  output.scroll.topOnNavigate = normalizeBoolean(output.scroll.topOnNavigate, true);
  output.scroll.preserveContainers = normalizeBoolean(output.scroll.preserveContainers, true);
  output.focus.restore = normalizeBoolean(output.focus.restore, true);
  output.focus.announce = normalizeBoolean(output.focus.announce, true);

  output.client.enabled = normalizeBoolean(output.client.enabled, true);
  output.client.autoStart = normalizeBoolean(output.client.autoStart, true);
  output.client.exposeGlobal = normalizeBoolean(output.client.exposeGlobal, true);
  output.client.scriptPath = normalizeNonEmpty(output.client.scriptPath, DEFAULTS.client.scriptPath);

  for (const key of ['unmountTimeoutMs', 'mountTimeoutMs', 'hydrationTimeoutMs', 'liveTimeoutMs', 'editorTimeoutMs']) output.lifecycle[key] = normalizeDuration(output.lifecycle[key], DEFAULTS.lifecycle[key]);
  output.lifecycle.modulesRequired = normalizeBoolean(output.lifecycle.modulesRequired, true);

  for (const key of ['styleTimeoutMs', 'scriptTimeoutMs', 'imageTimeoutMs']) output.assets[key] = normalizeDuration(output.assets[key], DEFAULTS.assets[key]);
  for (const key of ['waitForStyles', 'waitForCriticalImages', 'failFast', 'allowInlineScripts', 'allowClassicScripts', 'allowInlineStyles']) output.assets[key] = normalizeBoolean(output.assets[key], DEFAULTS.assets[key]);
  output.assets.maxRecords = positiveInteger(output.assets.maxRecords, DEFAULTS.assets.maxRecords, 32, 100_000);
  output.assets.maxPerPage = positiveInteger(output.assets.maxPerPage, DEFAULTS.assets.maxPerPage, 1, 10_000);
  output.assets.allowedModulePrefixes = normalizeList(output.assets.allowedModulePrefixes, DEFAULTS.assets.allowedModulePrefixes);
  output.assets.allowedOrigins = normalizeList(output.assets.allowedOrigins);

  normalizeBoundedCache(output.prefetch, DEFAULTS.prefetch);
  output.prefetch.enabled = normalizeBoolean(output.prefetch.enabled, true);
  output.prefetch.intent = normalizeBoolean(output.prefetch.intent, true);
  output.prefetch.maxConcurrent = positiveInteger(output.prefetch.maxConcurrent, 2, 1, 32);
  output.prefetch.hoverDelayMs = normalizeDuration(output.prefetch.hoverDelayMs, 75);
  normalizeBoundedCache(output.cache, DEFAULTS.cache);
  output.cache.enabled = normalizeBoolean(output.cache.enabled, true);

  output.security.sameOrigin = normalizeBoolean(output.security.sameOrigin, true);
  output.security.allowedOrigins = normalizeList(output.security.allowedOrigins);
  output.security.allowedRedirectOrigins = normalizeList(output.security.allowedRedirectOrigins);
  for (const key of ['requireNonceForScripts', 'failOnCrossOrigin', 'rejectInlineScripts', 'redact']) output.security[key] = normalizeBoolean(output.security[key], DEFAULTS.security[key]);
  if (output.security.rejectInlineScripts) output.assets.allowInlineScripts = false;

  output.diagnostics.enabled = normalizeBoolean(output.diagnostics.enabled, true);
  output.diagnostics.internalRoutes = normalizeBoolean(output.diagnostics.internalRoutes, false);
  output.diagnostics.basePath = normalizePath(output.diagnostics.basePath, DEFAULTS.diagnostics.basePath);
  output.metrics.enabled = normalizeBoolean(output.metrics.enabled, true);
  output.metrics.historyLimit = positiveInteger(output.metrics.historyLimit, 256, 1, 100_000);
  output.metrics.prefix = normalizeMetricPrefix(output.metrics.prefix);
  output.trace.enabled = normalizeBoolean(output.trace.enabled, false);
  output.trace.console = normalizeBoolean(output.trace.console, false);
  output.trace.redact = normalizeBoolean(output.trace.redact, true);
  output.trace.historyLimit = positiveInteger(output.trace.historyLimit, 100, 1, 100_000);

  output.middlewareLayer.enabled = normalizeBoolean(output.middlewareLayer.enabled, true);
  output.middlewareLayer.global = normalizeBoolean(output.middlewareLayer.global, true);
  output.middlewareLayer.markAccepted = normalizeBoolean(output.middlewareLayer.markAccepted, true);
  output.middlewareLayer.allowedMethods = normalizeList(output.middlewareLayer.allowedMethods, ['GET', 'HEAD']).map((method) => method.toUpperCase());
  output.manifest.maxRoutes = positiveInteger(output.manifest.maxRoutes, 10_000, 1, 100_000);
  output.manifest.maxAssets = positiveInteger(output.manifest.maxAssets, 10_000, 1, 100_000);
  output.manifest.strict = normalizeBoolean(output.manifest.strict, false);
  for (const [key, fallback] of Object.entries(DEFAULTS.limits)) output.limits[key] = positiveInteger(output.limits[key], fallback, 1, 64 * 1024 * 1024);
  output.compatibility = { ...output.compatibility, name: compatibility.name, profile: compatibility.name };
  return output;
}

function normalizeBoundedCache(target, defaults) {
  target.maxEntries = positiveInteger(target.maxEntries, defaults.maxEntries, 1, 10_000);
  target.maxBytes = positiveInteger(target.maxBytes, defaults.maxBytes, 1024, 1024 * 1024 * 1024);
  target.ttlMs = normalizeDuration(target.ttlMs, defaults.ttlMs);
}

function normalizeSelector(value, fallback, name) {
  const text = String(value || fallback).trim();
  if (!text || text.length > 1024 || /[\0\r\n]/.test(text)) throw new SdspaConfigurationError(`Invalid SDSPA ${name} selector.`, { code: 'SDSPA_SELECTOR_INVALID', details: { name } });
  return text;
}
function normalizeNonEmpty(value, fallback) { const text = String(value ?? '').trim(); return text || fallback; }
function normalizePath(value, fallback) { const text = String(value || fallback).trim(); return text.startsWith('/') ? text.replace(/\/+$/, '') || '/' : fallback; }
function normalizeMetricPrefix(value) { const text = String(value || 'rawnode_sdspa').trim(); return /^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(text) ? text : 'rawnode_sdspa'; }
function cloneValue(value) { return JSON.parse(JSON.stringify(value)); }
function deepMerge(...values) {
  const output = Object.create(null);
  for (const value of values) {
    if (!isPlainObject(value)) continue;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) continue;
      output[key] = isPlainObject(child) ? deepMerge(isPlainObject(output[key]) ? output[key] : {}, child) : Array.isArray(child) ? child.slice() : child;
    }
  }
  return output;
}

export default SdspaConfiguration;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

import {
  deepFreeze,
  isPlainObject,
  normalizeBoolean,
  normalizeDuration,
  normalizeList,
  positiveInteger,
} from './support.js';
import { SdspaConfigurationError } from './errors.js';
import { resolveSdspaCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';

const DEFAULTS = Object.freeze({
  enabled: true,
  profile: 'enterprise',
  layout: 'layouts.app',
  target: '#app',
  layoutTarget: '#rn-layout',
  layoutOnSpa: true,
  morph: true,
  preserveScroll: true,
  titleStrategy: 'server',
  regions: Object.freeze([]),
  middleware: Object.freeze([]),
  protocol: Object.freeze({
    version: 3,
    acceptedVersions: Object.freeze([3, 2]),
    requestHeaders: Object.freeze(['X-RawNode-SDSPA', 'X-RawNode-SPA', 'X-RawPress-SPA', 'X-RN-SDSPA']),
    queryKeys: Object.freeze(['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode']),
    html: true,
    json: true,
    navigationResponse: 'json',
    maxManifestBytes: 512 * 1024,
    maxHeaderBytes: 16 * 1024,
  }),
  head: Object.freeze({
    enabled: true,
    managedAttribute: 'data-rn-head-key',
    shellAttribute: 'data-rn-head-shell',
    allowInlineScripts: false,
    allowJsonLd: true,
  }),
  navigation: Object.freeze({
    enabled: true,
    sameOrigin: true,
    interceptLinks: true,
    interceptForms: true,
    interceptMultipart: false,
    interceptUnsafeForms: false,
    timeoutMs: 30_000,
    allowedPrefixes: Object.freeze(['/']),
    deny: Object.freeze([]),
    allowedModulePathPrefixes: Object.freeze(['/assets/js/']),
    allowedAssetPathPrefixes: Object.freeze(['/assets/']),
    redirectLimit: 10,
    fallback: 'reload',
  }),
  history: Object.freeze({ enabled: true, restoreOnPop: true, stateBytes: 64 * 1024 }),
  scroll: Object.freeze({ restore: true, topOnNavigate: true, preserveContainers: true }),
  focus: Object.freeze({ restore: true, target: null, announce: true }),
  client: Object.freeze({ enabled: true, scriptPath: '/assets/js/rawnode-sdspa.js', autoStart: true, exposeGlobal: true }),
  lifecycle: Object.freeze({ modulesRequired: true, unmountTimeoutMs: 5_000, mountTimeoutMs: 15_000, hydrationTimeoutMs: 15_000, liveTimeoutMs: 10_000, editorTimeoutMs: 15_000 }),
  assets: Object.freeze({
    waitForStyles: true,
    waitForCriticalImages: true,
    styleTimeoutMs: 10_000,
    scriptTimeoutMs: 15_000,
    imageTimeoutMs: 10_000,
    failFast: true,
    allowInlineScripts: false,
    allowClassicScripts: false,
    allowInlineStyles: false,
    maxRecords: 10_000,
    maxPerPage: 512,
    allowedModulePrefixes: Object.freeze(['#', '/assets/js/', './', '../']),
    allowedOrigins: Object.freeze([]),
  }),
  prefetch: Object.freeze({ enabled: true, mode: 'intent', intent: true, maxConcurrent: 2, maxEntries: 64, maxBytes: 8 * 1024 * 1024, ttlMs: 30_000, hoverDelayMs: 75 }),
  cache: Object.freeze({ enabled: true, maxEntries: 64, maxBytes: 16 * 1024 * 1024, ttlMs: 30_000, offline: 'last-success' }),
  security: Object.freeze({ sameOrigin: true, allowedOrigins: Object.freeze([]), allowedRedirectOrigins: Object.freeze([]), requireNonceForScripts: false, failOnCrossOrigin: false, rejectInlineScripts: true, redact: true }),
  diagnostics: Object.freeze({ enabled: true, internalRoutes: false, authorize: null, basePath: '/__rawnode/sdspa' }),
  metrics: Object.freeze({ enabled: true, prefix: 'rawnode_sdspa', historyLimit: 256 }),
  trace: Object.freeze({ enabled: false, console: false, historyLimit: 100, redact: true }),
  middlewareLayer: Object.freeze({ enabled: true, global: true, allowedMethods: Object.freeze(['GET', 'HEAD']), markAccepted: true }),
  manifest: Object.freeze({ maxRoutes: 10_000, maxAssets: 10_000, strict: false }),
  limits: Object.freeze({ maxHtmlBytes: 4 * 1024 * 1024, maxAssets: 512, maxRegions: 128, maxStateBytes: 512 * 1024, maxTitleBytes: 8 * 1024 }),
  authoring: Object.freeze({
    enabled: true,
    defaultApplication: 'default',
    defaultShell: 'default',
    defaultShellKey: null,
    viewRoot: 'sdspa.pages',
    exposeOrigins: false,
    freezeOnBoot: false,
    applications: Object.freeze([]),
    shells: Object.freeze([]),
    pages: Object.freeze([]),
    discovery: Object.freeze({
      enabled: true,
      maxFiles: 10_000,
      paths: Object.freeze({
        applications: 'app/Sdspa/Applications',
        shells: 'app/Sdspa/Layouts',
        pages: 'app/Sdspa/Pages',
      }),
    }),
    manifest: Object.freeze({
      enabled: true,
      required: false,
      path: 'storage/framework/sdspa/application-manifest.json',
    }),
    limits: Object.freeze({
      maxApplications: 256,
      maxShells: 1_024,
      maxPages: 50_000,
    }),
  }),
  experience: Object.freeze({
    feedback: Object.freeze({
      enabled: true,
      delayMs: 120,
      minimumVisibleMs: 180,
      progressSelector: '#rn-sdspa-progress,[data-rn-sdspa-progress]',
      announce: true,
      errorUi: true,
    }),
    duplicateWindowMs: 750,
    dirtyForms: Object.freeze({
      enabled: true,
      message: 'You have unsaved changes. Leave this page?',
    }),
  }),
  compatibility: Object.freeze({ profile: 'enterprise' }),
});

export class SdspaConfiguration {
  constructor(input = {}) {
    const supplied = input instanceof SdspaConfiguration ? input.value : input;
    const profileName = supplied?.compatibility?.profile || supplied?.profile || DEFAULTS.profile;
    const compatibility = resolveSdspaCompatibilityProfile(profileName, supplied?.compatibility || {});
    this.value = deepFreeze(normalizeConfiguration(deepMerge(DEFAULTS, compatibility.defaults || {}, supplied || {}), compatibility));
    this.profile = compatibility;
    Object.freeze(this);
  }

  static from(input = {}) {
    return input instanceof SdspaConfiguration ? input : new SdspaConfiguration(input);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const segment of String(path).split('.')) {
      if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, segment)) return fallback;
      cursor = cursor[segment];
    }
    return cursor === undefined ? fallback : cursor;
  }

  toJSON() { return cloneValue(this.value); }
}

export const SDSPA_CONFIGURATION_DEFAULTS = DEFAULTS;

function normalizeConfiguration(source, compatibility) {
  const output = deepMerge(DEFAULTS, source);
  output.enabled = normalizeBoolean(output.enabled, true);
  output.profile = String(output.profile || compatibility.name || 'enterprise');
  output.layout = output.layout === false ? false : normalizeNonEmpty(output.layout, 'layouts.app');
  output.target = normalizeSelector(output.target, '#app', 'target');
  output.layoutTarget = normalizeSelector(output.layoutTarget, '#rn-layout', 'layoutTarget');
  output.layoutOnSpa = normalizeBoolean(output.layoutOnSpa, true);
  output.morph = normalizeBoolean(output.morph, true);
  output.preserveScroll = normalizeBoolean(output.preserveScroll, true);
  output.titleStrategy = ['server', 'client', 'preserve'].includes(String(output.titleStrategy)) ? String(output.titleStrategy) : 'server';
  output.regions = normalizeList(output.regions).slice(0, 128);
  output.middleware = normalizeList(output.middleware).slice(0, 128);

  output.protocol.version = positiveInteger(output.protocol.version, 3, 2, 3);
  output.protocol.acceptedVersions = [...new Set((Array.isArray(output.protocol.acceptedVersions) ? output.protocol.acceptedVersions : [3, 2]).map(Number).filter((value) => Number.isInteger(value) && value >= 2 && value <= 3))];
  if (!output.protocol.acceptedVersions.includes(output.protocol.version)) output.protocol.acceptedVersions.unshift(output.protocol.version);
  output.protocol.requestHeaders = normalizeList(output.protocol.requestHeaders, DEFAULTS.protocol.requestHeaders).slice(0, 32);
  output.protocol.queryKeys = normalizeList(output.protocol.queryKeys, DEFAULTS.protocol.queryKeys).slice(0, 32);
  output.protocol.html = normalizeBoolean(output.protocol.html, true);
  output.protocol.json = normalizeBoolean(output.protocol.json, true);
  output.protocol.navigationResponse = output.protocol.navigationResponse === 'html' ? 'html' : 'json';
  output.protocol.maxManifestBytes = positiveInteger(output.protocol.maxManifestBytes, DEFAULTS.protocol.maxManifestBytes, 1024, 16 * 1024 * 1024);
  output.protocol.maxHeaderBytes = positiveInteger(output.protocol.maxHeaderBytes, DEFAULTS.protocol.maxHeaderBytes, 1024, 128 * 1024);

  output.navigation.timeoutMs = normalizeDuration(output.navigation.timeoutMs, 30_000);
  output.navigation.allowedPrefixes = normalizeList(output.navigation.allowedPrefixes, ['/']);
  output.navigation.deny = normalizeList(output.navigation.deny);
  output.navigation.allowedModulePathPrefixes = normalizeList(output.navigation.allowedModulePathPrefixes, ['/assets/js/']);
  output.navigation.allowedAssetPathPrefixes = normalizeList(output.navigation.allowedAssetPathPrefixes, ['/assets/']);
  output.navigation.redirectLimit = positiveInteger(output.navigation.redirectLimit, 10, 0, 50);
  output.navigation.fallback = ['reload', 'error', 'none'].includes(output.navigation.fallback) ? output.navigation.fallback : 'reload';
  for (const key of ['enabled', 'sameOrigin', 'interceptLinks', 'interceptForms', 'interceptMultipart', 'interceptUnsafeForms']) output.navigation[key] = normalizeBoolean(output.navigation[key], DEFAULTS.navigation[key]);

  output.history.stateBytes = positiveInteger(output.history.stateBytes, DEFAULTS.history.stateBytes, 1024, 4 * 1024 * 1024);
  output.history.enabled = normalizeBoolean(output.history.enabled, true);
  output.history.restoreOnPop = normalizeBoolean(output.history.restoreOnPop, true);
  output.scroll.restore = normalizeBoolean(output.scroll.restore, true);
  output.scroll.topOnNavigate = normalizeBoolean(output.scroll.topOnNavigate, true);
  output.scroll.preserveContainers = normalizeBoolean(output.scroll.preserveContainers, true);
  output.focus.restore = normalizeBoolean(output.focus.restore, true);
  output.focus.announce = normalizeBoolean(output.focus.announce, true);

  output.client.enabled = normalizeBoolean(output.client.enabled, true);
  output.client.autoStart = normalizeBoolean(output.client.autoStart, true);
  output.client.exposeGlobal = normalizeBoolean(output.client.exposeGlobal, true);
  output.client.scriptPath = normalizeNonEmpty(output.client.scriptPath, DEFAULTS.client.scriptPath);

  for (const key of ['unmountTimeoutMs', 'mountTimeoutMs', 'hydrationTimeoutMs', 'liveTimeoutMs', 'editorTimeoutMs']) output.lifecycle[key] = normalizeDuration(output.lifecycle[key], DEFAULTS.lifecycle[key]);
  output.lifecycle.modulesRequired = normalizeBoolean(output.lifecycle.modulesRequired, true);

  for (const key of ['styleTimeoutMs', 'scriptTimeoutMs', 'imageTimeoutMs']) output.assets[key] = normalizeDuration(output.assets[key], DEFAULTS.assets[key]);
  for (const key of ['waitForStyles', 'waitForCriticalImages', 'failFast', 'allowInlineScripts', 'allowClassicScripts', 'allowInlineStyles']) output.assets[key] = normalizeBoolean(output.assets[key], DEFAULTS.assets[key]);
  output.assets.maxRecords = positiveInteger(output.assets.maxRecords, DEFAULTS.assets.maxRecords, 32, 100_000);
  output.assets.maxPerPage = positiveInteger(output.assets.maxPerPage, DEFAULTS.assets.maxPerPage, 1, 10_000);
  output.assets.allowedModulePrefixes = normalizeList(output.assets.allowedModulePrefixes, DEFAULTS.assets.allowedModulePrefixes);
  output.assets.allowedOrigins = normalizeList(output.assets.allowedOrigins);

  normalizeBoundedCache(output.prefetch, DEFAULTS.prefetch);
  output.prefetch.enabled = normalizeBoolean(output.prefetch.enabled, true);
  output.prefetch.intent = normalizeBoolean(output.prefetch.intent, true);
  output.prefetch.maxConcurrent = positiveInteger(output.prefetch.maxConcurrent, 2, 1, 32);
  output.prefetch.hoverDelayMs = normalizeDuration(output.prefetch.hoverDelayMs, 75);
  normalizeBoundedCache(output.cache, DEFAULTS.cache);
  output.cache.enabled = normalizeBoolean(output.cache.enabled, true);

  output.security.sameOrigin = normalizeBoolean(output.security.sameOrigin, true);
  output.security.allowedOrigins = normalizeList(output.security.allowedOrigins);
  output.security.allowedRedirectOrigins = normalizeList(output.security.allowedRedirectOrigins);
  for (const key of ['requireNonceForScripts', 'failOnCrossOrigin', 'rejectInlineScripts', 'redact']) output.security[key] = normalizeBoolean(output.security[key], DEFAULTS.security[key]);
  if (output.security.rejectInlineScripts) output.assets.allowInlineScripts = false;

  output.diagnostics.enabled = normalizeBoolean(output.diagnostics.enabled, true);
  output.diagnostics.internalRoutes = normalizeBoolean(output.diagnostics.internalRoutes, false);
  output.diagnostics.basePath = normalizePath(output.diagnostics.basePath, DEFAULTS.diagnostics.basePath);
  output.metrics.enabled = normalizeBoolean(output.metrics.enabled, true);
  output.metrics.historyLimit = positiveInteger(output.metrics.historyLimit, 256, 1, 100_000);
  output.metrics.prefix = normalizeMetricPrefix(output.metrics.prefix);
  output.trace.enabled = normalizeBoolean(output.trace.enabled, false);
  output.trace.console = normalizeBoolean(output.trace.console, false);
  output.trace.redact = normalizeBoolean(output.trace.redact, true);
  output.trace.historyLimit = positiveInteger(output.trace.historyLimit, 100, 1, 100_000);

  output.middlewareLayer.enabled = normalizeBoolean(output.middlewareLayer.enabled, true);
  output.middlewareLayer.global = normalizeBoolean(output.middlewareLayer.global, true);
  output.middlewareLayer.markAccepted = normalizeBoolean(output.middlewareLayer.markAccepted, true);
  output.middlewareLayer.allowedMethods = normalizeList(output.middlewareLayer.allowedMethods, ['GET', 'HEAD']).map((method) => method.toUpperCase());
  output.manifest.maxRoutes = positiveInteger(output.manifest.maxRoutes, 10_000, 1, 100_000);
  output.manifest.maxAssets = positiveInteger(output.manifest.maxAssets, 10_000, 1, 100_000);
  output.manifest.strict = normalizeBoolean(output.manifest.strict, false);
  for (const [key, fallback] of Object.entries(DEFAULTS.limits)) output.limits[key] = positiveInteger(output.limits[key], fallback, 1, 64 * 1024 * 1024);

  output.authoring.enabled = normalizeBoolean(output.authoring.enabled, true);
  output.authoring.exposeOrigins = normalizeBoolean(output.authoring.exposeOrigins, false);
  output.authoring.freezeOnBoot = normalizeBoolean(output.authoring.freezeOnBoot, false);
  output.authoring.defaultApplication = normalizeNonEmpty(output.authoring.defaultApplication, 'default');
  output.authoring.defaultShell = normalizeNonEmpty(output.authoring.defaultShell, 'default');
  output.authoring.viewRoot = normalizeNonEmpty(output.authoring.viewRoot, 'sdspa.pages');
  output.authoring.applications = Array.isArray(output.authoring.applications) ? output.authoring.applications.slice(0, 256) : [];
  output.authoring.shells = Array.isArray(output.authoring.shells) ? output.authoring.shells.slice(0, 1_024) : [];
  output.authoring.pages = Array.isArray(output.authoring.pages) ? output.authoring.pages.slice(0, 50_000) : [];
  output.authoring.discovery.enabled = normalizeBoolean(output.authoring.discovery.enabled, true);
  output.authoring.discovery.maxFiles = positiveInteger(output.authoring.discovery.maxFiles, 10_000, 1, 100_000);
  output.authoring.manifest.enabled = normalizeBoolean(output.authoring.manifest.enabled, true);
  output.authoring.manifest.required = normalizeBoolean(output.authoring.manifest.required, false);
  output.authoring.manifest.path = normalizeNonEmpty(output.authoring.manifest.path, 'storage/framework/sdspa/application-manifest.json');
  output.authoring.limits.maxApplications = positiveInteger(output.authoring.limits.maxApplications, 256, 1, 10_000);
  output.authoring.limits.maxShells = positiveInteger(output.authoring.limits.maxShells, 1_024, 1, 10_000);
  output.authoring.limits.maxPages = positiveInteger(output.authoring.limits.maxPages, 50_000, 1, 100_000);

  output.experience.feedback.enabled = normalizeBoolean(output.experience.feedback.enabled, true);
  output.experience.feedback.delayMs = normalizeDuration(output.experience.feedback.delayMs, 120);
  output.experience.feedback.minimumVisibleMs = normalizeDuration(output.experience.feedback.minimumVisibleMs, 180);
  output.experience.feedback.announce = normalizeBoolean(output.experience.feedback.announce, true);
  output.experience.feedback.errorUi = normalizeBoolean(output.experience.feedback.errorUi, true);
  output.experience.feedback.progressSelector = normalizeNonEmpty(output.experience.feedback.progressSelector, '#rn-sdspa-progress,[data-rn-sdspa-progress]');
  output.experience.duplicateWindowMs = normalizeDuration(output.experience.duplicateWindowMs, 750);
  output.experience.dirtyForms.enabled = normalizeBoolean(output.experience.dirtyForms.enabled, true);
  output.experience.dirtyForms.message = normalizeNonEmpty(output.experience.dirtyForms.message, 'You have unsaved changes. Leave this page?');

  output.compatibility = { ...output.compatibility, name: compatibility.name, profile: compatibility.name };
  return output;
}

function normalizeBoundedCache(target, defaults) {
  target.maxEntries = positiveInteger(target.maxEntries, defaults.maxEntries, 1, 10_000);
  target.maxBytes = positiveInteger(target.maxBytes, defaults.maxBytes, 1024, 1024 * 1024 * 1024);
  target.ttlMs = normalizeDuration(target.ttlMs, defaults.ttlMs);
}

function normalizeSelector(value, fallback, name) {
  const text = String(value || fallback).trim();
  if (!text || text.length > 1024 || /[\0\r\n]/.test(text)) throw new SdspaConfigurationError(`Invalid SDSPA ${name} selector.`, { code: 'SDSPA_SELECTOR_INVALID', details: { name } });
  return text;
}
function normalizeNonEmpty(value, fallback) { const text = String(value ?? '').trim(); return text || fallback; }
function normalizePath(value, fallback) { const text = String(value || fallback).trim(); return text.startsWith('/') ? text.replace(/\/+$/, '') || '/' : fallback; }
function normalizeMetricPrefix(value) { const text = String(value || 'rawnode_sdspa').trim(); return /^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(text) ? text : 'rawnode_sdspa'; }
function cloneValue(value) { return JSON.parse(JSON.stringify(value)); }
function deepMerge(...values) {
  const output = Object.create(null);
  for (const value of values) {
    if (!isPlainObject(value)) continue;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) continue;
      output[key] = isPlainObject(child) ? deepMerge(isPlainObject(output[key]) ? output[key] : {}, child) : Array.isArray(child) ? child.slice() : child;
    }
  }
  return output;
}

export default SdspaConfiguration;
``````

## src/sdspa/index.js

**File**: `src/sdspa/index.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

export * from './compatibility/CompatibilityProfile.js';
export * from './core/index.js';
export * from './contracts/index.js';
export * from './errors/index.js';
export * from './protocol/index.js';
export * from './protocol/compatibility.js';
export * from './server/index.js';
export * from './assets/index.js';
export * from './security/index.js';
export * from './observability/index.js';
export * from './console/index.js';
export * from './integrations/SdspaServiceProvider.js';

export { SdspaManager as default } from './server/SdspaManager.js';
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

export * from './compatibility/CompatibilityProfile.js';
export * from './core/index.js';
export * from './contracts/index.js';
export * from './errors/index.js';
export * from './protocol/index.js';
export * from './protocol/compatibility.js';
export * from './server/index.js';
export * from './assets/index.js';
export * from './security/index.js';
export * from './observability/index.js';
export * from './console/index.js';
export * from './application/index.js';
export * from './integrations/SdspaServiceProvider.js';

export { SdspaManager as default } from './server/SdspaManager.js';
``````

## src/sdspa/integrations/SdspaServiceProvider.js

**File**: `src/sdspa/integrations/SdspaServiceProvider.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { SdspaManifest } from '../server/SdspaManifest.js';
import { SdspaMiddleware } from '../server/SdspaMiddleware.js';
import { SdspaManager } from '../server/SdspaManager.js';
import { SdspaAssetRegistry } from '../assets/SdspaAssetRegistry.js';
import { SdspaSecurityPolicy } from '../security/SdspaSecurityPolicy.js';
import { SdspaMetrics } from '../observability/SdspaMetrics.js';
import { SdspaTrace } from '../observability/SdspaTrace.js';
import { SdspaHealth } from '../observability/SdspaHealth.js';
import { SdspaDiagnostics } from '../observability/SdspaDiagnostics.js';
import { SDSPA_COMMANDS } from '../console/index.js';
import { installSdspaStudio } from '../studio/index.js';
import { configGet, safeHas, safeResolve, sanitizeObject } from '../support.js';

const COMMAND_TAG = 'console.command';
const PROVIDER_BINDINGS = Object.freeze([
  'sdspa', 'sdspa.manager', 'sdspa.config', 'sdspa.settings', 'sdspa.manifest',
  'sdspa.middleware', 'sdspa.protocol', 'sdspa.assets', 'sdspa.security',
  'sdspa.metrics', 'sdspa.trace', 'sdspa.health', 'sdspa.diagnostics',
]);

export class SdspaServiceProvider {
  static dependencies = ['app'];
  static priority = 7;

  constructor(app) { this.app = app; this.configuration = null; this.manager = null; this.booted = false; this.closed = false; }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const configured = configGet(config, 'sdspa', {});
    this.configuration = SdspaConfiguration.from(configured);

    this._singleton('sdspa.config', () => this.configuration);
    this._singleton('sdspa.settings', () => sanitizeObject(this.configuration.toJSON(), { maxDepth: 24, maxKeys: 10_000, maxArray: 10_000 }));
    this._singleton('sdspa.protocol', () => new SdspaProtocol({ configuration: this.configuration }));
    this._singleton('sdspa.manifest', () => new SdspaManifest(this.configuration.value.manifest));
    this._singleton('sdspa.assets', () => new SdspaAssetRegistry(this.configuration.value.manifest));
    this._singleton('sdspa.security', () => new SdspaSecurityPolicy({
      ...this.configuration.value.security,
      allowedModulePrefixes: this.configuration.value.assets.allowedModulePrefixes,
      assetAllowedOrigins: this.configuration.value.assets.allowedOrigins,
    }));
    this._singleton('sdspa.metrics', () => new SdspaMetrics(this.configuration.value.metrics));
    this._singleton('sdspa.trace', () => new SdspaTrace(this.configuration.value.trace));
    this._singleton('sdspa.manager', () => {
      this.manager = new SdspaManager(app, {
        configuration: this.configuration,
        protocol: safeResolve(app, 'sdspa.protocol'),
        manifest: safeResolve(app, 'sdspa.manifest'),
        assets: safeResolve(app, 'sdspa.assets'),
        security: safeResolve(app, 'sdspa.security'),
        metrics: safeResolve(app, 'sdspa.metrics'),
        trace: safeResolve(app, 'sdspa.trace'),
      });
      return this.manager;
    });
    this._singleton('sdspa', () => safeResolve(app, 'sdspa.manager'));
    this._singleton('sdspa.middleware', () => new SdspaMiddleware({
      configuration: this.configuration,
      manager: safeResolve(app, 'sdspa.manager'),
      protocol: safeResolve(app, 'sdspa.protocol'),
      metrics: safeResolve(app, 'sdspa.metrics'),
    }));
    this._singleton('middleware.sdspa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.serverSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.rawnodeSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('sdspa.health', () => new SdspaHealth({
      manager: safeResolve(app, 'sdspa.manager'),
      manifest: safeResolve(app, 'sdspa.manifest'),
      metrics: safeResolve(app, 'sdspa.metrics'),
      configuration: this.configuration,
    }));
    this._singleton('sdspa.diagnostics', () => new SdspaDiagnostics({
      app,
      manager: safeResolve(app, 'sdspa.manager'),
      configuration: this.configuration,
      health: safeResolve(app, 'sdspa.health'),
      metrics: safeResolve(app, 'sdspa.metrics'),
      trace: safeResolve(app, 'sdspa.trace'),
    }));

    this._registerCommands();
    installSdspaStudio(app, { provider: this, configuration: this.configuration });
    if (typeof app.sdspa !== 'function') app.sdspa = () => app.resolve('sdspa');
    return this;
  }

  async boot() {
    if (this.booted || this.closed || this.configuration.value.enabled === false) return this;
    this._registerRouteAliases();
    this._installGlobalMiddleware();
    this._registerDiagnosticsRoutes();
    this.booted = true;
    return this;
  }

  async teardown() {
    if (this.closed) return;
    this.closed = true;
    try { await safeResolve(this.app, 'sdspa.manager')?.close?.(); } catch {}
    this.manager = null;
    this.booted = false;
  }

  _singleton(key, factory) {
    if (safeHas(this.app, key)) return;
    if (typeof this.app?.singleton === 'function') this.app.singleton(key, factory);
    else this.app?.container?.singleton?.(key, factory);
  }

  _registerCommands() {
    const container = this.app?.container || this.app;
    for (const CommandClass of SDSPA_COMMANDS) {
      const signature = String(CommandClass.signature || new CommandClass(this.app).signature || '').split(/\s+/)[0];
      if (!signature) continue;
      const key = `command.${signature.replace(/:/g, '.')}`;
      this._singleton(key, () => new CommandClass(this.app));
      try { container?.tag?.(key, COMMAND_TAG); } catch {}
    }
  }

  _registerRouteAliases() {
    const router = safeResolve(this.app, 'router');
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    if (!router || !middleware) return;
    const aliases = { sdspa: middleware, serverSpa: middleware, rawnodeSpa: middleware };
    if (typeof router.alias === 'function') {
      for (const [name, value] of Object.entries(aliases)) if (!router.middlewareMap?.[name]) router.alias(name, value);
    } else if (typeof router.aliases === 'function') router.aliases(aliases);
  }

  _installGlobalMiddleware() {
    const settings = this.configuration.value.middlewareLayer;
    if (settings.enabled === false || settings.global === false) return;
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    const stack = safeResolve(this.app, 'kernel.global');
    if (Array.isArray(stack)) {
      if (!stack.some((entry) => entry === middleware || entry?.__rawnodeSdspaMiddleware)) stack.push(middleware);
    } else if (!safeHas(this.app, 'kernel.global')) this._singleton('kernel.global', () => [middleware]);
  }

  _registerDiagnosticsRoutes() {
    const settings = this.configuration.value.diagnostics;
    if (settings.enabled === false || settings.internalRoutes !== true) return;
    const router = safeResolve(this.app, 'router');
    if (!router?.get) return;
    const base = String(settings.basePath || '/__rawnode/sdspa').replace(/\/+$/, '');
    const authorize = typeof settings.authorize === 'function' ? settings.authorize : null;
    const add = (path, name, handler) => {
      if (router.has?.('GET', path)) return;
      router.get(path, async (req, res) => {
        if (authorize && await authorize(req, res) !== true) return res.status(404).send('Not Found');
        return await handler(req, res);
      });
      router.withoutSession?.();
      router.name?.(name);
    };
    add(base, 'diagnostics.sdspa', (_req, res) => res.json(safeResolve(this.app, 'sdspa.diagnostics')?.snapshot?.() || {}));
    add(`${base}/routes`, 'diagnostics.sdspa.routes', (_req, res) => res.json(safeResolve(this.app, 'sdspa.manifest')?.snapshot?.() || {}));
    add(`${base}/config`, 'diagnostics.sdspa.config', (_req, res) => res.json(safeResolve(this.app, 'sdspa.settings') || {}));
    add(`${base}/metrics`, 'diagnostics.sdspa.metrics', (req, res) => {
      const metrics = safeResolve(this.app, 'sdspa.metrics');
      if (String(req?.header?.('accept') || '').includes('text/plain')) return res.type('text/plain').send(metrics?.prometheus?.() || '');
      return res.json(metrics?.snapshot?.() || {});
    });
  }
}

export { PROVIDER_BINDINGS as SDSPA_PROVIDER_BINDINGS };
export default SdspaServiceProvider;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { SdspaManifest } from '../server/SdspaManifest.js';
import { SdspaMiddleware } from '../server/SdspaMiddleware.js';
import { SdspaManager } from '../server/SdspaManager.js';
import { SdspaAssetRegistry } from '../assets/SdspaAssetRegistry.js';
import { SdspaSecurityPolicy } from '../security/SdspaSecurityPolicy.js';
import { SdspaMetrics } from '../observability/SdspaMetrics.js';
import { SdspaTrace } from '../observability/SdspaTrace.js';
import { SdspaHealth } from '../observability/SdspaHealth.js';
import { SdspaDiagnostics } from '../observability/SdspaDiagnostics.js';
import { SDSPA_COMMANDS } from '../console/index.js';
import { installSdspaStudio } from '../studio/index.js';
import {
  SdspaApplicationRegistry,
  SdspaConventionResolver,
  SdspaDescriptorCompiler,
  SdspaExperienceManager,
} from '../application/index.js';
import { configGet, safeHas, safeResolve, sanitizeObject } from '../support.js';

const COMMAND_TAG = 'console.command';
const PROVIDER_BINDINGS = Object.freeze([
  'sdspa', 'sdspa.manager', 'sdspa.config', 'sdspa.settings', 'sdspa.manifest',
  'sdspa.middleware', 'sdspa.protocol', 'sdspa.assets', 'sdspa.security',
  'sdspa.metrics', 'sdspa.trace', 'sdspa.health', 'sdspa.diagnostics',
  'sdspa.applications', 'sdspa.conventions', 'sdspa.compiler', 'sdspa.experience',
]);

export class SdspaServiceProvider {
  static dependencies = ['app'];
  static priority = 7;

  constructor(app) { this.app = app; this.configuration = null; this.manager = null; this.booted = false; this.closed = false; }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const configured = configGet(config, 'sdspa', {});
    this.configuration = SdspaConfiguration.from(configured);

    this._singleton('sdspa.config', () => this.configuration);
    this._singleton('sdspa.settings', () => sanitizeObject(this.configuration.toJSON(), { maxDepth: 24, maxKeys: 10_000, maxArray: 10_000 }));
    this._singleton('sdspa.protocol', () => new SdspaProtocol({ configuration: this.configuration }));
    this._singleton('sdspa.manifest', () => new SdspaManifest(this.configuration.value.manifest));
    this._singleton('sdspa.assets', () => new SdspaAssetRegistry(this.configuration.value.manifest));
    this._singleton('sdspa.security', () => new SdspaSecurityPolicy({
      ...this.configuration.value.security,
      allowedModulePrefixes: this.configuration.value.assets.allowedModulePrefixes,
      assetAllowedOrigins: this.configuration.value.assets.allowedOrigins,
    }));
    this._singleton('sdspa.metrics', () => new SdspaMetrics(this.configuration.value.metrics));
    this._singleton('sdspa.trace', () => new SdspaTrace(this.configuration.value.trace));
    this._singleton('sdspa.applications', () => new SdspaApplicationRegistry(
      this.configuration.value.authoring?.limits || {},
    ));
    this._singleton('sdspa.conventions', () => new SdspaConventionResolver({
      viewRoot: this.configuration.value.authoring?.viewRoot,
      defaultApplication: this.configuration.value.authoring?.defaultApplication,
    }));
    this._singleton('sdspa.compiler', () => new SdspaDescriptorCompiler({
      app,
      configuration: this.configuration,
      registry: safeResolve(app, 'sdspa.applications'),
      conventions: safeResolve(app, 'sdspa.conventions'),
      exposeOrigins: this.configuration.value.authoring?.exposeOrigins === true,
    }));
    this._singleton('sdspa.experience', () => new SdspaExperienceManager({
      app,
      configuration: this.configuration,
      registry: safeResolve(app, 'sdspa.applications'),
      conventions: safeResolve(app, 'sdspa.conventions'),
      compiler: safeResolve(app, 'sdspa.compiler'),
    }));
    this._singleton('sdspa.manager', () => {
      this.manager = new SdspaManager(app, {
        configuration: this.configuration,
        protocol: safeResolve(app, 'sdspa.protocol'),
        manifest: safeResolve(app, 'sdspa.manifest'),
        assets: safeResolve(app, 'sdspa.assets'),
        security: safeResolve(app, 'sdspa.security'),
        metrics: safeResolve(app, 'sdspa.metrics'),
        trace: safeResolve(app, 'sdspa.trace'),
        experience: safeResolve(app, 'sdspa.experience'),
      });
      return this.manager;
    });
    this._singleton('sdspa', () => safeResolve(app, 'sdspa.manager'));
    this._singleton('sdspa.middleware', () => new SdspaMiddleware({
      configuration: this.configuration,
      manager: safeResolve(app, 'sdspa.manager'),
      protocol: safeResolve(app, 'sdspa.protocol'),
      metrics: safeResolve(app, 'sdspa.metrics'),
    }));
    this._singleton('middleware.sdspa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.serverSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.rawnodeSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('sdspa.health', () => new SdspaHealth({
      manager: safeResolve(app, 'sdspa.manager'),
      manifest: safeResolve(app, 'sdspa.manifest'),
      metrics: safeResolve(app, 'sdspa.metrics'),
      configuration: this.configuration,
    }));
    this._singleton('sdspa.diagnostics', () => new SdspaDiagnostics({
      app,
      manager: safeResolve(app, 'sdspa.manager'),
      configuration: this.configuration,
      health: safeResolve(app, 'sdspa.health'),
      metrics: safeResolve(app, 'sdspa.metrics'),
      trace: safeResolve(app, 'sdspa.trace'),
    }));

    this._registerCommands();
    installSdspaStudio(app, { provider: this, configuration: this.configuration });
    if (typeof app.sdspa !== 'function') app.sdspa = () => app.resolve('sdspa');
    if (typeof app.sdspaExperience !== 'function') app.sdspaExperience = () => app.resolve('sdspa.experience');
    return this;
  }

  async boot() {
    if (this.booted || this.closed || this.configuration.value.enabled === false) return this;
    await safeResolve(this.app, 'sdspa.experience')?.boot?.({
      router: safeResolve(this.app, 'router'),
    });
    this._registerRouteAliases();
    this._installGlobalMiddleware();
    this._registerDiagnosticsRoutes();
    this.booted = true;
    return this;
  }

  async teardown() {
    if (this.closed) return;
    this.closed = true;
    try { await safeResolve(this.app, 'sdspa.manager')?.close?.(); } catch {}
    this.manager = null;
    this.booted = false;
  }

  _singleton(key, factory) {
    if (safeHas(this.app, key)) return;
    if (typeof this.app?.singleton === 'function') this.app.singleton(key, factory);
    else this.app?.container?.singleton?.(key, factory);
  }

  _registerCommands() {
    const container = this.app?.container || this.app;
    for (const CommandClass of SDSPA_COMMANDS) {
      const signature = String(CommandClass.signature || new CommandClass(this.app).signature || '').split(/\s+/)[0];
      if (!signature) continue;
      const key = `command.${signature.replace(/:/g, '.')}`;
      this._singleton(key, () => new CommandClass(this.app));
      try { container?.tag?.(key, COMMAND_TAG); } catch {}
    }
  }

  _registerRouteAliases() {
    const router = safeResolve(this.app, 'router');
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    if (!router || !middleware) return;
    const aliases = { sdspa: middleware, serverSpa: middleware, rawnodeSpa: middleware };
    if (typeof router.alias === 'function') {
      for (const [name, value] of Object.entries(aliases)) if (!router.middlewareMap?.[name]) router.alias(name, value);
    } else if (typeof router.aliases === 'function') router.aliases(aliases);
  }

  _installGlobalMiddleware() {
    const settings = this.configuration.value.middlewareLayer;
    if (settings.enabled === false || settings.global === false) return;
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    const stack = safeResolve(this.app, 'kernel.global');
    if (Array.isArray(stack)) {
      if (!stack.some((entry) => entry === middleware || entry?.__rawnodeSdspaMiddleware)) stack.push(middleware);
    } else if (!safeHas(this.app, 'kernel.global')) this._singleton('kernel.global', () => [middleware]);
  }

  _registerDiagnosticsRoutes() {
    const settings = this.configuration.value.diagnostics;
    if (settings.enabled === false || settings.internalRoutes !== true) return;
    const router = safeResolve(this.app, 'router');
    if (!router?.get) return;
    const base = String(settings.basePath || '/__rawnode/sdspa').replace(/\/+$/, '');
    const authorize = typeof settings.authorize === 'function' ? settings.authorize : null;
    const add = (path, name, handler) => {
      if (router.has?.('GET', path)) return;
      router.get(path, async (req, res) => {
        if (authorize && await authorize(req, res) !== true) return res.status(404).send('Not Found');
        return await handler(req, res);
      });
      router.withoutSession?.();
      router.name?.(name);
    };
    add(base, 'diagnostics.sdspa', (_req, res) => res.json(safeResolve(this.app, 'sdspa.diagnostics')?.snapshot?.() || {}));
    add(`${base}/routes`, 'diagnostics.sdspa.routes', (_req, res) => res.json(safeResolve(this.app, 'sdspa.manifest')?.snapshot?.() || {}));
    add(`${base}/config`, 'diagnostics.sdspa.config', (_req, res) => res.json(safeResolve(this.app, 'sdspa.settings') || {}));
    add(`${base}/metrics`, 'diagnostics.sdspa.metrics', (req, res) => {
      const metrics = safeResolve(this.app, 'sdspa.metrics');
      if (String(req?.header?.('accept') || '').includes('text/plain')) return res.type('text/plain').send(metrics?.prometheus?.() || '');
      return res.json(metrics?.snapshot?.() || {});
    });
  }
}

export { PROVIDER_BINDINGS as SDSPA_PROVIDER_BINDINGS };
export default SdspaServiceProvider;
``````

## src/sdspa/server/SdspaManager.js

**File**: `src/sdspa/server/SdspaManager.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaPageDescriptor } from '../contracts/SdspaPageDescriptor.js';
import { SdspaLayoutDescriptor } from '../contracts/SdspaLayoutDescriptor.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { SdspaManifest } from './SdspaManifest.js';
import { SdspaAssetRegistry } from '../assets/SdspaAssetRegistry.js';
import { SdspaSecurityPolicy } from '../security/SdspaSecurityPolicy.js';
import { SdspaNavigationPolicy } from '../security/SdspaNavigationPolicy.js';
import { SdspaMetrics } from '../observability/SdspaMetrics.js';
import { SdspaTrace } from '../observability/SdspaTrace.js';
import { SdspaPageRenderer } from './SdspaPageRenderer.js';
import { SdspaViewAdapter } from './SdspaViewAdapter.js';
import { SdspaLiveAdapter } from './SdspaLiveAdapter.js';
import { SdspaRenderError } from '../errors/index.js';
import {
  deepMerge,
  isPlainObject,
  normalizeViewName,
  nowMs,
  resolveMaybe,
  safeResolve,
  sanitizeObject,
  uniqueStrings,
} from '../support.js';

export class SdspaManager {
  constructor(app, options = {}) {
    this.app = app || null;
    this.configuration = options.configuration instanceof SdspaConfiguration
      ? options.configuration
      : SdspaConfiguration.from(options.configuration || options);
    this.options = this.configuration.value;
    this.protocol = options.protocol || new SdspaProtocol({ configuration: this.configuration });
    this.manifest = options.manifest || new SdspaManifest(this.options.manifest);
    this.assets = options.assets || new SdspaAssetRegistry(this.options.manifest);
    this.security = options.security || new SdspaSecurityPolicy({
      ...this.options.security,
      allowedModulePrefixes: this.options.assets.allowedModulePrefixes,
      assetAllowedOrigins: this.options.assets.allowedOrigins,
    });
    this.navigation = options.navigation || new SdspaNavigationPolicy({ ...this.options.navigation, security: this.security });
    this.metrics = options.metrics || new SdspaMetrics(this.options.metrics);
    this.trace = options.trace || new SdspaTrace(this.options.trace);
    this.view = options.view || new SdspaViewAdapter({ app });
    this.live = options.live || new SdspaLiveAdapter({ app });
    this.renderer = options.renderer || new SdspaPageRenderer({ app, view: this.view, live: this.live });
    this.closed = false;
    this.lastError = null;
  }

  isEnabled() { return !this.closed && this.options.enabled !== false; }
  config() { return this.options; }
  publicConfig() { return sanitizeObject(this.options, { maxDepth: 24, maxKeys: 10_000, maxArray: 10_000 }); }
  detect(req) { return this.protocol.request(req); }
  middleware(options = {}) {
    const Middleware = options.Middleware;
    if (Middleware) return new Middleware({ configuration: this.configuration, manager: this, metrics: this.metrics, ...options });
    return null;
  }

  async renderRoute({ req, res, router, routePath, ComponentClass, options = {} }) {
    if (!this.isEnabled()) return null;
    const stop = this.metrics.time('server_render_duration_ms');
    this.metrics.increment('request_total');
    const request = this.protocol.request(req);
    this.metrics.increment(request.accepted ? 'navigation_request_total' : 'document_request_total');
    const traceId = request.navigationId || req?.id || req?.requestId || req?.context?.requestId || null;
    this.trace.push('server.request.started', { traceId, path: routePath, request: request.toJSON() });

    try {
      await this._runDefaultMiddleware({ req, res, router });
      if (responseCommitted(res)) return res;

      const rendered = await this.renderer.render({ ComponentClass, options, req, res }, { app: req?.app || res?.app || this.app });
      if (rendered.descriptor) return await this._respondDescriptor(rendered.descriptor, { req, res, request, options, routePath, rendered });

      const page = await this._buildPage({ req, res, request, routePath, ComponentClass, options, rendered, traceId });
      this.security.assertPage(page, { base: requestBase(req) });
      this._registerRoute(routePath, ComponentClass, options, rendered, page);
      this.protocol.headers(res, page, { accepted: request.accepted });
      this._setResponseContext(res, page, request);

      const layoutOnSpa = await resolveMaybe(options.layoutOnSpa, this.options.layoutOnSpa, req, res, rendered.props);
      const shellCompatible = request.accepted
        && request.layoutCompatible(page.layout)
        && request.buildCompatible(page)
        && request.importMapCompatible(page);
      const componentOnly = shellCompatible && options.componentOnly !== false
        && (layoutOnSpa === false || options.preserveShell !== false);

      if (page.layout.id === false || componentOnly) {
        const fragmentPage = componentOnly
          ? new SdspaPageDescriptor({ ...page.toJSON({ includeHtml: true }), page: undefined, html: page.html, shellMode: 'preserve', layout: page.layout })
          : page;
        const document = minimalDocument(fragmentPage);
        return this._sendDirect(res, document, fragmentPage, request);
      }

      const shellMode = request.accepted && !request.layoutCompatible(page.layout) ? 'replace' : page.shellMode;
      const effectivePage = shellMode === page.shellMode ? page : clonePage(page, { shellMode });
      this._setResponseContext(res, effectivePage, request);

      const layoutData = await resolveMaybe(options.layoutData, {}, req, res, rendered.props);
      const data = {
        ...(isPlainObject(layoutData) ? layoutData : {}),
        slot: effectivePage.html,
        $slot: effectivePage.html,
        page: pageView(effectivePage),
        $page: pageView(effectivePage),
        sdspa: effectivePage.toJSON({ includeHtml: false }),
        $sdspa: effectivePage.toJSON({ includeHtml: false }),
        __rnSdspaPage: effectivePage,
        request: req,
      };
      const status = effectivePage.status;
      if (typeof res?.status === 'function') res.status(status);
      if (typeof res?.render !== 'function') {
        const html = await this.view.render(effectivePage.layout.id, data);
        const transformed = this.transformResponseHtml(html, { req, res, data, page: effectivePage, request });
        return this._sendString(res, transformed, status);
      }
      const result = await res.render(String(effectivePage.layout.id), data);
      this.metrics.increment('request_completed_total');
      this.trace.push('server.request.completed', { traceId, path: routePath, status, shellMode: effectivePage.shellMode });
      return result;
    } catch (error) {
      this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) };
      this.metrics.increment('request_error_total');
      this.trace.push('server.request.error', { traceId, path: routePath, error: this.lastError });
      throw error;
    } finally {
      stop();
    }
  }

  async _buildPage({ req, res, request, routePath, ComponentClass, options, rendered, traceId }) {
    const importMap = safeResolve(req?.app || res?.app || this.app, 'view.importmap') || safeResolve(req?.app || res?.app || this.app, 'importmap');
    const importMapSnapshot = importMap?.snapshot?.({ includeMap: false }) || {};
    const buildId = await resolveMaybe(options.buildId ?? options.build, importMapSnapshot.buildId || process.env.RAWNODE_BUILD_ID || null, req, res, rendered.props);
    const importMapBuildId = await resolveMaybe(options.importMapBuildId, importMapSnapshot.buildId || null, req, res, rendered.props);
    const importMapHash = await resolveMaybe(options.importMapHash, importMapSnapshot.hash || null, req, res, rendered.props);
    const target = String(await resolveMaybe(options.target, this.options.target, req, res, rendered.props) || '#app');
    const layoutTarget = String(await resolveMaybe(options.layoutTarget, this.options.layoutTarget, req, res, rendered.props) || '#rn-layout');
    const layoutName = normalizeViewName(await resolveMaybe(options.layout, this.options.layout, req, res, rendered.props));
    const layoutVersion = String(await resolveMaybe(options.layoutVersion, '1', req, res, rendered.props));
    const layoutAssets = await resolveMaybe(options.layoutAssets, [], req, res, rendered.props);
    const layout = new SdspaLayoutDescriptor({
      id: layoutName,
      version: layoutVersion,
      target: layoutTarget,
      pageTarget: target,
      assets: assetReferences(layoutAssets),
      buildId,
      compatibilityKey: await resolveMaybe(options.layoutKey || options.layoutCompatibilityKey, null, req, res, rendered.props),
    });
    const title = await resolveMaybe(options.title, rendered.title ?? ComponentClass?.title ?? ComponentClass?.pageTitle ?? null, req, res, rendered.props);
    const head = await resolveMaybe(options.head, rendered.head || {}, req, res, rendered.props);
    const routeAssets = await resolveMaybe(options.assets, [], req, res, rendered.props);
    const routeModules = await resolveMaybe(options.modules ?? options.pageModules, [], req, res, rendered.props);
    const assets = this._resolveAssets([...(rendered.assets || []), ...array(routeAssets), ...array(layoutAssets)]);
    const modules = [...array(rendered.modules), ...array(routeModules)];
    const regions = await resolveMaybe(options.regions, rendered.regions || this.options.regions, req, res, rendered.props);
    const state = await resolveMaybe(options.state, rendered.state || {}, req, res, rendered.props);
    const cache = normalizeOption(options.cache ?? rendered.cache, this.options.cache);
    const prefetch = normalizeOption(options.prefetch ?? rendered.prefetch, this.options.prefetch);
    const hydration = normalizeOption(options.hydration ?? rendered.hydration, { mode: 'auto', required: false });
    const navigationId = request.navigationId || null;

    return new SdspaPageDescriptor({
      protocolVersion: this.options.protocol.version,
      requestId: req?.id || req?.requestId || null,
      traceId,
      navigationId,
      buildId,
      importMapBuildId,
      importMapHash,
      url: req?.url || routePath,
      status: Number(options.status || rendered.status || 200),
      target,
      layoutTarget,
      layout,
      id: options.pageId || options.name || routePath,
      title,
      html: rendered.html,
      head,
      regions,
      assets,
      modules,
      state,
      redirect: rendered.redirect || options.redirect || null,
      errors: rendered.errors || [],
      morph: await resolveMaybe(options.morph, this.options.morph, req, res, rendered.props),
      preserveScroll: await resolveMaybe(options.preserveScroll, this.options.preserveScroll, req, res, rendered.props),
      titleStrategy: await resolveMaybe(options.titleStrategy, this.options.titleStrategy, req, res, rendered.props),
      history: normalizeOption(options.history, this.options.history),
      cache,
      prefetch,
      hydration,
      transition: normalizeOption(options.transition, {}),
      focus: normalizeOption(options.focus, this.options.focus),
      scroll: normalizeOption(options.scroll, this.options.scroll),
      shellMode: request.accepted && !request.layoutCompatible(layout) ? 'replace' : 'preserve',
      metadata: deepMerge(rendered.metadata || {}, options.meta || options.metadata || {}, { component: rendered.component || null, integration: rendered.integration || null }),
    }, {
      limits: this.options.limits,
      moduleTimeoutMs: this.options.lifecycle.mountTimeoutMs,
    });
  }

  _resolveAssets(entries) {
    const output = [];
    for (const entry of entries.flat(Infinity)) {
      if (!entry) continue;
      try { output.push(...this.assets.resolve(entry)); }
      catch (error) {
        if (typeof entry === 'string' && !this.assets.assets.has(entry)) output.push({ id: entry, url: entry });
        else throw error;
      }
    }
    return output;
  }

  _registerRoute(path, ComponentClass, options, rendered, page) {
    this.manifest.register({
      path,
      method: 'GET',
      name: options.name || null,
      component: rendered.component || ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name || null,
      renderer: rendered.integration,
      view: rendered.view || options.view || null,
      layout: page.layout.id,
      layoutVersion: page.layout.version,
      target: page.target,
      layoutTarget: page.layoutTarget,
      assets: page.assets,
      modules: page.modules,
      regions: page.regions,
      middleware: array(options.middleware),
      cache: page.cache,
      prefetch: page.prefetch,
      hydration: page.hydration,
      metadata: options.meta || options.metadata || {},
    }, { replace: true });
  }

  _setResponseContext(res, page, request) {
    if (!res) return;
    if (!res.locals || typeof res.locals !== 'object') res.locals = Object.create(null);
    res.locals.__rnSdspaPage = page;
    res.locals.__rnSdspaRequest = request;
    res.locals.__rnSdspaMeta = page.toJSON({ includeHtml: false });
    res.__rawnodeSdspaManager = this;
    res.__rawnodeSdspaPage = page;
    res.__rawnodeSdspaRequest = request;
  }

  async transformRenderedDocument(html, context = {}) {
    if (!this.isEnabled()) return String(html ?? '');
    const req = context.req || context.res?.req || null;
    const res = context.res || null;
    const request = context.request || res?.locals?.__rnSdspaRequest || this.protocol.request(req);
    let page = context.page || res?.locals?.__rnSdspaPage || context.data?.__rnSdspaPage || null;

    if (!page) {
      const sourceHtml = String(html ?? '');
      const supplied = context.options && typeof context.options === 'object' ? context.options : {};
      // const discoveredTarget = extractMarkedSelector(sourceHtml, 'data-rn-sdspa-target') || this.options.target;
      // const discoveredLayoutTarget = extractMarkedSelector(sourceHtml, 'data-rn-sdspa-shell') || this.options.layoutTarget;
      // const target = String(await resolveMaybe(supplied.target ?? supplied.sdspaTarget, discoveredTarget, req, res) || '#app');
      // const layoutTarget = String(await resolveMaybe(supplied.layoutTarget ?? supplied.sdspaLayoutTarget, discoveredLayoutTarget, req, res) || '#rn-layout');

      const discoveredTarget =
  extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-target',
  )
  || this.options.target;

const discoveredLayoutTarget =
  extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-layout-target',
  )
  || extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-shell',
  )
  || this.options.layoutTarget;

const target = String(
  await resolveMaybe(
    supplied.target ?? supplied.sdspaTarget,
    discoveredTarget,
    req,
    res,
  )
  || '#app',
);

const layoutTarget = String(
  await resolveMaybe(
    supplied.layoutTarget ?? supplied.sdspaLayoutTarget,
    discoveredLayoutTarget,
    req,
    res,
  )
  || '#rn-layout',
);
      const layoutAttributes = extractElementAttributes(sourceHtml, layoutTarget);
      const discovered = extractDocumentAssetDeclarations(sourceHtml, this.options.assets || {});
      const options = {
        ...supplied,
        target,
        layoutTarget,
        layout: supplied.layout ?? supplied.sdspaLayout ?? layoutAttributes['data-rn-layout'] ?? this.options.layout,
        layoutVersion: supplied.layoutVersion ?? supplied.sdspaLayoutVersion ?? layoutAttributes['data-rn-layout-version'] ?? '1',
        layoutKey: supplied.layoutKey ?? supplied.layoutCompatibilityKey ?? supplied.sdspaLayoutKey ?? layoutAttributes['data-rn-layout-key'],
        buildId: supplied.buildId ?? supplied.build ?? supplied.sdspaBuild ?? layoutAttributes['data-rn-build'] ?? layoutAttributes['data-rn-shell-build'],
        importMapBuildId: supplied.importMapBuildId ?? supplied.sdspaImportMapBuild ?? layoutAttributes['data-rn-importmap-build'],
        importMapHash: supplied.importMapHash ?? supplied.sdspaImportMapHash ?? layoutAttributes['data-rn-importmap-hash'],
        assets: [...discovered.assets, ...array(supplied.assets ?? supplied.pageAssets)],
        modules: [...discovered.modules, ...array(supplied.modules ?? supplied.pageModules)],
        regions: supplied.regions ?? supplied.sdspaRegions,
      };
      const rendered = {
        html: extractElementInner(sourceHtml, target) ?? extractDocumentBody(sourceHtml),
        title: options.title ?? extractDocumentTitle(sourceHtml),
        head: options.head ?? { html: extractDocumentHead(sourceHtml) },
        assets: array(options.assets),
        modules: array(options.modules),
        regions: array(options.regions),
        state: options.state || {},
        status: options.status || res?.statusCode || 200,
        integration: context.integration || 'document',
        view: context.view || supplied.view || null,
      };
      page = await this._buildPage({
        req,
        res,
        request,
        routePath: context.routePath || req?.route?.path || req?.url || '/',
        ComponentClass: context.ComponentClass || context.source || null,
        options,
        rendered,
        traceId: request.navigationId || req?.id || req?.requestId || null,
      });
      this.security.assertPage(page, { base: requestBase(req) });
      this._registerRoute(context.routePath || req?.route?.path || req?.url || '/', context.ComponentClass || context.source || null, options, rendered, page);
      this._setResponseContext(res, page, request);
    }

    return this.transformResponseHtml(html, { ...context, req, res, request, page });
  }

  transformResponseHtml(html, context = {}) {
    if (!this.isEnabled()) return String(html ?? '');
    const page = context.page || context.res?.locals?.__rnSdspaPage || context.data?.__rnSdspaPage;
    if (!page) return String(html ?? '');
    const descriptor = page instanceof SdspaPageDescriptor ? page : new SdspaPageDescriptor(page, { limits: this.options.limits });
    const request = context.request || context.res?.locals?.__rnSdspaRequest || this.protocol.request(context.req || context.res?.req);
    this.protocol.headers(context.res, descriptor, { accepted: request.accepted });
    if (request.accepted) return this.protocol.send(context.res, html, descriptor, request, { json: this.options.protocol.json });
    return this.protocol.initial(html, descriptor, { client: this.options.client.enabled !== false });
  }

  async _respondDescriptor(descriptor, context) {
    const page = descriptor instanceof SdspaPageDescriptor ? descriptor : new SdspaPageDescriptor(descriptor, { limits: this.options.limits });
    this._setResponseContext(context.res, page, context.request);
    const document = page.documentHtml || minimalDocument(page);
    return this._sendDirect(context.res, document, page, context.request);
  }

  _sendDirect(res, document, page, request) {
    const output = request.accepted
      ? this.protocol.send(res, document, page, request, { json: this.options.protocol.json })
      : this.protocol.initial(document, page, { client: this.options.client.enabled !== false });
    return this._sendString(res, output, page.status);
  }

  _sendString(res, output, status = 200) {
    if (typeof res?.status === 'function') res.status(status);
    if (typeof res?.send === 'function') return res.send(output);
    if (typeof res?.end === 'function') return res.end(output);
    throw new SdspaRenderError('Response does not expose send() or end().', { code: 'SDSPA_RESPONSE_UNSUPPORTED' });
  }

  async _runDefaultMiddleware({ req, res, router }) {
    for (const reference of uniqueStrings(this.options.middleware)) {
      if (responseCommitted(res)) return;
      const middleware = resolveMiddleware(reference, router, req?.app || this.app);
      if (!middleware) throw new SdspaRenderError(`Unknown SDSPA middleware '${reference}'.`, { code: 'SDSPA_MIDDLEWARE_MISSING' });
      await invokeMiddleware(middleware, req, res);
    }
  }

  snapshot() {
    return {
      enabled: this.isEnabled(),
      closed: this.closed,
      configuration: this.publicConfig(),
      manifest: this.manifest.snapshot(),
      assets: this.assets.snapshot(),
      metrics: this.metrics.snapshot(),
      trace: this.trace.snapshot(),
      lastError: this.lastError,
    };
  }
  diagnostics() { return this.snapshot(); }
  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.renderer?.close?.();
    await this.live?.close?.();
    await this.view?.close?.();
    this.trace.push('server.closed');
  }
}

function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }
function assetReferences(value) { return array(value).map((entry) => typeof entry === 'string' ? entry : entry?.id || entry?.url).filter(Boolean); }
function normalizeOption(value, fallback) { if (value == null) return isPlainObject(fallback) ? { ...fallback } : fallback; if (typeof value === 'string') return { mode: value }; if (value === true) return { enabled: true }; if (value === false) return { enabled: false }; return isPlainObject(value) ? { ...(isPlainObject(fallback) ? fallback : {}), ...value } : value; }
function pageView(page) { return { id: page.id, url: page.url, title: page.title, state: page.state, head: page.head, layout: page.layout.id, regions: page.regions, metadata: page.metadata }; }
function minimalDocument(page) { return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(page.title || '')}</title>${page.head.html || ''}</head><body><div id="${page.target.startsWith('#') ? page.target.slice(1) : 'app'}">${page.html}</div></body></html>`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function clonePage(page, changes) { const json = page.toJSON({ includeHtml: true }); return new SdspaPageDescriptor({ ...json, ...changes, layout: page.layout }, { limits: { maxHtmlBytes: 64 * 1024 * 1024, maxAssets: 10_000 } }); }
function extractDocumentTitle(html) {
  const match = String(html ?? '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? match[1].replace(/<[^>]+>/g, '').trim() : null;
}
function extractDocumentHead(html) {
  const match = String(html ?? '').match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  return match ? match[1] : '';
}
function extractDocumentBody(html) {
  const match = String(html ?? '').match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return match ? match[1] : String(html ?? '');
}
function extractElementInner(html, selector) {
  if (!String(selector || '').startsWith('#')) return null;
  const id = String(selector).slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const expression = new RegExp(
    `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid=(?:"${id}"|'${id}')[^>]*>([\\s\\S]*?)<\\/\\1>`,
    'i',
  );
  return String(html ?? '').match(expression)?.[2] ?? null;
}
// function extractMarkedSelector(html, attribute) {
//   const expression = new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\b${escapeRegExp(attribute)}(?:=(?:"[^"]*"|'[^']*'|[^\\s>]+))?[^>]*)>`, 'i');
//   const match = String(html ?? '').match(expression);
//   if (!match) return null;
//   const attributes = parseHtmlAttributes(match[2]);
//   if (attributes.id) return `#${attributes.id}`;
//   const firstClass = String(attributes.class || '').trim().split(/\\s+/).filter(Boolean)[0];
//   return firstClass ? `.${firstClass}` : null;
// }

function extractMarkedSelector(html, attribute) {
  const source = String(html ?? '');
  const name = String(attribute ?? '')
    .trim()
    .toLowerCase();

  if (!name) return null;

  const expression =
    /<([a-zA-Z][\w:-]*)\b([^>]*)>/g;

  let match;

  while ((match = expression.exec(source))) {
    const attributes =
      parseHtmlAttributes(match[2]);

    if (!hasAttribute(attributes, name)) {
      continue;
    }

    const declared = String(
      attributes[name] ?? '',
    ).trim();

    const normalized =
      declared.toLowerCase();

    /*
     * A disabled marker does not own the target.
     * Continue searching for another matching element.
     */
    if (
      [
        '0',
        'false',
        'no',
        'off',
        'disabled',
      ].includes(normalized)
    ) {
      continue;
    }

    /*
     * An explicit selector is authoritative:
     *
     * data-rn-sdspa-target="#app"
     * data-rn-sdspa-layout-target="#rn-docs-layout"
     */
    if (
      declared
      && ![
        '1',
        'true',
        'yes',
        'on',
        'enabled',
      ].includes(normalized)
    ) {
      return declared;
    }

    /*
     * Marker-only form:
     *
     * <main id="app" data-rn-sdspa-target>
     */
    if (attributes.id) {
      return `#${attributes.id}`;
    }

    const firstClass = String(
      attributes.class || '',
    )
      .trim()
      .split(/\s+/)
      .filter(Boolean)[0];

    if (firstClass) {
      return `.${firstClass}`;
    }

    /*
     * Last bounded fallback for a marked element
     * without an id or class.
     */
    return String(match[1] || '')
      .toLowerCase()
      || null;
  }

  return null;
}
function extractElementAttributes(html, selector) {
  const source = String(html ?? '');
  if (!selector) return Object.create(null);
  if (String(selector).startsWith('#')) {
    const id = escapeRegExp(String(selector).slice(1));
    const match = source.match(new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\bid=(?:"${id}"|'${id}')[^>]*)>`, 'i'));
    return match ? parseHtmlAttributes(match[2]) : Object.create(null);
  }
  if (String(selector).startsWith('.')) {
    const name = escapeRegExp(String(selector).slice(1));
    const match = source.match(new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\bclass=(?:"[^"]*\\b${name}\\b[^"]*"|'[^']*\\b${name}\\b[^']*')[^>]*)>`, 'i'));
    return match ? parseHtmlAttributes(match[2]) : Object.create(null);
  }
  return Object.create(null);
}
function extractDocumentAssetDeclarations(html, configuration = {}) {
  const source = String(html ?? '');
  const head = extractDocumentHead(source);
  const assets = [];
  const modules = [];
  const ids = new Set();
  const add = (collection, descriptor) => {
    if (!descriptor?.id || ids.has(descriptor.id)) return;
    ids.add(descriptor.id);
    collection.push(descriptor);
  };

  const linkExpression = /<link\b([^>]*)>/gi;
  let match;
  while ((match = linkExpression.exec(head))) {
    const attributes = parseHtmlAttributes(match[1]);
    const rel = String(attributes.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
    const url = attributes.href;
    if (!url) continue;
    const common = descriptorAttributes(attributes);
    const lifetime = assetLifetime(attributes);
    if (rel.includes('stylesheet')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `style:${url}`,
        type: 'style',
        url,
        lifetime,
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'data-rn-nonblocking'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.styleTimeoutMs || 10_000,
        ...common,
      });
    } else if (rel.includes('modulepreload')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `module-preload:${url}`,
        type: 'module-preload',
        url,
        lifetime,
        critical: false,
        blocking: false,
        preload: true,
        ...common,
      });
    } else if (rel.includes('preload')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `preload:${attributes.as || 'fetch'}:${url}`,
        type: attributes.as === 'font' ? 'font' : 'preload',
        url,
        as: attributes.as || null,
        lifetime,
        critical: hasAttribute(attributes, 'data-rn-critical'),
        blocking: hasAttribute(attributes, 'data-rn-critical'),
        preload: true,
        ...common,
      });
    } else if (rel.includes('preconnect')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `preconnect:${url}`,
        type: 'preconnect',
        url,
        lifetime: lifetime === 'page' ? 'shell' : lifetime,
        critical: false,
        blocking: false,
        preload: true,
        ...common,
      });
    }
  }

  const scriptExpression = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  while ((match = scriptExpression.exec(head))) {
    const attributes = parseHtmlAttributes(match[1]);
    const url = attributes.src;
    if (!url) continue;
    const type = String(attributes.type || '').toLowerCase();
    const pageModule = hasAttribute(attributes, 'data-rn-page-module') || hasAttribute(attributes, 'data-rn-sdspa-module');
    const classic = hasAttribute(attributes, 'data-rn-sdspa-classic');
    if (type === 'module' && pageModule) {
      add(modules, {
        id: attributes['data-rn-asset-id'] || `module:${url}`,
        type: 'module',
        url,
        lifetime: assetLifetime(attributes),
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'data-rn-optional'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.scriptTimeoutMs || 15_000,
        ...descriptorAttributes(attributes),
      });
    } else if (classic && configuration.allowClassicScripts === true) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `script:${url}`,
        type: 'script',
        url,
        lifetime: assetLifetime(attributes),
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'async') && !hasAttribute(attributes, 'defer'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.scriptTimeoutMs || 15_000,
        ...descriptorAttributes(attributes),
      });
    }
  }

  const moduleTokens = new Set();
  const tokenExpression = /\bdata-rn-(?:page-modules|sdspa-modules)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((match = tokenExpression.exec(source))) {
    for (const token of String(match[1] ?? match[2] ?? '').split(',').map((entry) => entry.trim()).filter(Boolean)) moduleTokens.add(token);
  }
  for (const token of moduleTokens) add(modules, { id: `module:${token}`, type: 'module', url: token, lifetime: 'page', critical: true, blocking: true, preload: true, timeoutMs: configuration.scriptTimeoutMs || 15_000 });

  const imageExpression = /<img\b([^>]*)>/gi;
  while ((match = imageExpression.exec(source))) {
    const attributes = parseHtmlAttributes(match[1]);
    if (!attributes.src || !hasAttribute(attributes, 'data-rn-critical')) continue;
    add(assets, {
      id: attributes['data-rn-asset-id'] || `image:${attributes.src}`,
      type: 'image',
      url: attributes.src,
      lifetime: assetLifetime(attributes),
      critical: true,
      blocking: true,
      preload: true,
      timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.imageTimeoutMs || 10_000,
      ...descriptorAttributes(attributes),
    });
  }
  return { assets, modules };
}
function descriptorAttributes(attributes) {
  return {
    integrity: attributes.integrity || null,
    nonce: attributes.nonce || null,
    crossorigin: attributes.crossorigin ?? null,
    referrerpolicy: attributes.referrerpolicy || null,
    media: attributes.media || null,
    fetchpriority: attributes.fetchpriority || null,
    attributes: Object.fromEntries(Object.entries(attributes).filter(([key]) => key.startsWith('data-') && !key.startsWith('data-rn-'))),
  };
}
function assetLifetime(attributes) {
  if (hasAttribute(attributes, 'data-rn-core')) return 'core';
  if (hasAttribute(attributes, 'data-rn-shell') || hasAttribute(attributes, 'data-rn-head-shell')) return 'shell';
  if (hasAttribute(attributes, 'data-rn-layout-asset')) return 'layout';
  if (hasAttribute(attributes, 'data-rn-region-asset')) return 'region';
  if (hasAttribute(attributes, 'data-rn-prefetch-only')) return 'prefetch-only';
  return String(attributes['data-rn-lifetime'] || 'page');
}
function parseHtmlAttributes(source = '') {
  const attributes = Object.create(null);
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = expression.exec(String(source)))) {
    const name = String(match[1] || '').trim().toLowerCase();
    if (!name || /^on/i.test(name) || ['__proto__', 'prototype', 'constructor'].includes(name)) continue;
    attributes[name] = decodeHtmlAttribute(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}
function hasAttribute(attributes, name) { return Object.prototype.hasOwnProperty.call(attributes, String(name).toLowerCase()); }
function decodeHtmlAttribute(value) { return String(value).replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&'); }
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function requestBase(req) {
  const headers = req?.headers || {};
  const forwardedProto = String(headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (req?.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = String(headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || headers.host || 'rawnode.local';
  try { return new URL(`${protocol}://${host}/`).href; }
  catch { return 'http://rawnode.local/'; }
}
function responseCommitted(res) { return !!(res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded); }
function resolveMiddleware(reference, router, app) { if (typeof reference !== 'string') return reference; try { return router?._resolveMiddlewareRef?.(reference) || router?.middlewareMap?.[reference] || safeResolve(app, reference) || safeResolve(app, `middleware.${reference}`); } catch { return null; } }
async function invokeMiddleware(middleware, req, res) {
  const handler = typeof middleware === 'function' ? middleware : middleware?.handle?.bind(middleware);
  if (!handler) throw new TypeError('SDSPA middleware must be callable or expose handle().');
  await new Promise((resolve, reject) => {
    let settled = false;
    const next = (error) => { if (settled) return; settled = true; error ? reject(error) : resolve(); };
    try {
      const result = handler(req, res, next);
      if (result?.then) result.then(() => { if (!settled) { settled = true; resolve(); } }, reject);
      else if (handler.length < 3 && !settled) { settled = true; resolve(); }
    } catch (error) { reject(error); }
  });
}

export default SdspaManager;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaPageDescriptor } from '../contracts/SdspaPageDescriptor.js';
import { SdspaLayoutDescriptor } from '../contracts/SdspaLayoutDescriptor.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { SdspaManifest } from './SdspaManifest.js';
import { SdspaAssetRegistry } from '../assets/SdspaAssetRegistry.js';
import { SdspaSecurityPolicy } from '../security/SdspaSecurityPolicy.js';
import { SdspaNavigationPolicy } from '../security/SdspaNavigationPolicy.js';
import { SdspaMetrics } from '../observability/SdspaMetrics.js';
import { SdspaTrace } from '../observability/SdspaTrace.js';
import { SdspaPageRenderer } from './SdspaPageRenderer.js';
import { SdspaViewAdapter } from './SdspaViewAdapter.js';
import { SdspaLiveAdapter } from './SdspaLiveAdapter.js';
import { SdspaRenderError } from '../errors/index.js';
import {
  deepMerge,
  isPlainObject,
  normalizeViewName,
  nowMs,
  resolveMaybe,
  safeResolve,
  sanitizeObject,
  uniqueStrings,
} from '../support.js';

export class SdspaManager {
  constructor(app, options = {}) {
    this.app = app || null;
    this.configuration = options.configuration instanceof SdspaConfiguration
      ? options.configuration
      : SdspaConfiguration.from(options.configuration || options);
    this.options = this.configuration.value;
    this.protocol = options.protocol || new SdspaProtocol({ configuration: this.configuration });
    this.manifest = options.manifest || new SdspaManifest(this.options.manifest);
    this.assets = options.assets || new SdspaAssetRegistry(this.options.manifest);
    this.security = options.security || new SdspaSecurityPolicy({
      ...this.options.security,
      allowedModulePrefixes: this.options.assets.allowedModulePrefixes,
      assetAllowedOrigins: this.options.assets.allowedOrigins,
    });
    this.navigation = options.navigation || new SdspaNavigationPolicy({ ...this.options.navigation, security: this.security });
    this.metrics = options.metrics || new SdspaMetrics(this.options.metrics);
    this.trace = options.trace || new SdspaTrace(this.options.trace);
    this.view = options.view || new SdspaViewAdapter({ app });
    this.live = options.live || new SdspaLiveAdapter({ app });
    this.renderer = options.renderer || new SdspaPageRenderer({ app, view: this.view, live: this.live });
    this.experience = options.experience || safeResolve(app, 'sdspa.experience');
    this.closed = false;
    this.lastError = null;
  }

  isEnabled() { return !this.closed && this.options.enabled !== false; }
  config() { return this.options; }
  publicConfig() { return sanitizeObject(this.options, { maxDepth: 24, maxKeys: 10_000, maxArray: 10_000 }); }
  detect(req) { return this.protocol.request(req); }
  middleware(options = {}) {
    const Middleware = options.Middleware;
    if (Middleware) return new Middleware({ configuration: this.configuration, manager: this, metrics: this.metrics, ...options });
    return null;
  }

  async renderRoute({ req, res, router, route = null, routePath, ComponentClass, options = {} }) {
    if (!this.isEnabled()) return null;

    const prepared = await this.experience?.prepareRoute?.({
      req,
      res,
      router,
      route,
      routePath,
      ComponentClass,
      options,
    });
    if (prepared) {
      routePath = prepared.routePath || routePath;
      ComponentClass = prepared.ComponentClass || ComponentClass;
      options = prepared.options || options;
    }

    const stop = this.metrics.time('server_render_duration_ms');
    this.metrics.increment('request_total');
    const request = this.protocol.request(req);
    this.metrics.increment(request.accepted ? 'navigation_request_total' : 'document_request_total');
    const traceId = request.navigationId || req?.id || req?.requestId || req?.context?.requestId || null;
    this.trace.push('server.request.started', { traceId, path: routePath, request: request.toJSON() });

    try {
      await this._runDefaultMiddleware({ req, res, router });
      if (responseCommitted(res)) return res;

      const rendered = await this.renderer.render({ ComponentClass, options, req, res }, { app: req?.app || res?.app || this.app });
      if (rendered.descriptor) return await this._respondDescriptor(rendered.descriptor, { req, res, request, options, routePath, rendered });

      const page = await this._buildPage({ req, res, request, routePath, ComponentClass, options, rendered, traceId });
      this.security.assertPage(page, { base: requestBase(req) });
      this._registerRoute(routePath, ComponentClass, options, rendered, page);
      this.protocol.headers(res, page, { accepted: request.accepted });
      this._setResponseContext(res, page, request);

      const layoutOnSpa = await resolveMaybe(options.layoutOnSpa, this.options.layoutOnSpa, req, res, rendered.props);
      const shellCompatible = request.accepted
        && request.layoutCompatible(page.layout)
        && request.buildCompatible(page)
        && request.importMapCompatible(page);
      const componentOnly = shellCompatible && options.componentOnly !== false
        && (layoutOnSpa === false || options.preserveShell !== false);

      if (page.layout.id === false || componentOnly) {
        const fragmentPage = componentOnly
          ? new SdspaPageDescriptor({ ...page.toJSON({ includeHtml: true }), page: undefined, html: page.html, shellMode: 'preserve', layout: page.layout })
          : page;
        const document = minimalDocument(fragmentPage);
        return this._sendDirect(res, document, fragmentPage, request);
      }

      const shellMode = request.accepted && !request.layoutCompatible(page.layout) ? 'replace' : page.shellMode;
      const effectivePage = shellMode === page.shellMode ? page : clonePage(page, { shellMode });
      this._setResponseContext(res, effectivePage, request);

      const layoutData = await resolveMaybe(options.layoutData, {}, req, res, rendered.props);
      const data = {
        ...(isPlainObject(layoutData) ? layoutData : {}),
        slot: effectivePage.html,
        $slot: effectivePage.html,
        page: pageView(effectivePage),
        $page: pageView(effectivePage),
        sdspa: effectivePage.toJSON({ includeHtml: false }),
        $sdspa: effectivePage.toJSON({ includeHtml: false }),
        __rnSdspaPage: effectivePage,
        request: req,
      };
      const status = effectivePage.status;
      if (typeof res?.status === 'function') res.status(status);
      if (typeof res?.render !== 'function') {
        const html = await this.view.render(effectivePage.layout.id, data);
        const transformed = this.transformResponseHtml(html, { req, res, data, page: effectivePage, request });
        return this._sendString(res, transformed, status);
      }
      const result = await res.render(String(effectivePage.layout.id), data);
      this.metrics.increment('request_completed_total');
      this.trace.push('server.request.completed', { traceId, path: routePath, status, shellMode: effectivePage.shellMode });
      return result;
    } catch (error) {
      this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) };
      this.metrics.increment('request_error_total');
      this.trace.push('server.request.error', { traceId, path: routePath, error: this.lastError });
      throw error;
    } finally {
      stop();
    }
  }

  async _buildPage({ req, res, request, routePath, ComponentClass, options, rendered, traceId }) {
    const importMap = safeResolve(req?.app || res?.app || this.app, 'view.importmap') || safeResolve(req?.app || res?.app || this.app, 'importmap');
    const importMapSnapshot = importMap?.snapshot?.({ includeMap: false }) || {};
    const buildId = await resolveMaybe(options.buildId ?? options.build, importMapSnapshot.buildId || process.env.RAWNODE_BUILD_ID || null, req, res, rendered.props);
    const importMapBuildId = await resolveMaybe(options.importMapBuildId, importMapSnapshot.buildId || null, req, res, rendered.props);
    const importMapHash = await resolveMaybe(options.importMapHash, importMapSnapshot.hash || null, req, res, rendered.props);
    const target = String(await resolveMaybe(options.target, this.options.target, req, res, rendered.props) || '#app');
    const layoutTarget = String(await resolveMaybe(options.layoutTarget, this.options.layoutTarget, req, res, rendered.props) || '#rn-layout');
    const layoutName = normalizeViewName(await resolveMaybe(options.layout, this.options.layout, req, res, rendered.props));
    const layoutVersion = String(await resolveMaybe(options.layoutVersion, '1', req, res, rendered.props));
    const layoutAssets = await resolveMaybe(options.layoutAssets, [], req, res, rendered.props);
    const layout = new SdspaLayoutDescriptor({
      id: layoutName,
      version: layoutVersion,
      target: layoutTarget,
      pageTarget: target,
      assets: assetReferences(layoutAssets),
      buildId,
      compatibilityKey: await resolveMaybe(options.layoutKey || options.layoutCompatibilityKey, null, req, res, rendered.props),
    });
    const title = await resolveMaybe(options.title, rendered.title ?? ComponentClass?.title ?? ComponentClass?.pageTitle ?? null, req, res, rendered.props);
    const head = await resolveMaybe(options.head, rendered.head || {}, req, res, rendered.props);
    const routeAssets = await resolveMaybe(options.assets, [], req, res, rendered.props);
    const routeModules = await resolveMaybe(options.modules ?? options.pageModules, [], req, res, rendered.props);
    const assets = this._resolveAssets([...(rendered.assets || []), ...array(routeAssets), ...array(layoutAssets)]);
    const modules = [...array(rendered.modules), ...array(routeModules)];
    const regions = await resolveMaybe(options.regions, rendered.regions || this.options.regions, req, res, rendered.props);
    const state = await resolveMaybe(options.state, rendered.state || {}, req, res, rendered.props);
    const cache = normalizeOption(options.cache ?? rendered.cache, this.options.cache);
    const prefetch = normalizeOption(options.prefetch ?? rendered.prefetch, this.options.prefetch);
    const hydration = normalizeOption(options.hydration ?? rendered.hydration, { mode: 'auto', required: false });
    const navigationId = request.navigationId || null;

    return new SdspaPageDescriptor({
      protocolVersion: this.options.protocol.version,
      requestId: req?.id || req?.requestId || null,
      traceId,
      navigationId,
      buildId,
      importMapBuildId,
      importMapHash,
      url: req?.url || routePath,
      status: Number(options.status || rendered.status || 200),
      target,
      layoutTarget,
      layout,
      id: options.pageId || options.name || routePath,
      title,
      html: rendered.html,
      head,
      regions,
      assets,
      modules,
      state,
      redirect: rendered.redirect || options.redirect || null,
      errors: rendered.errors || [],
      morph: await resolveMaybe(options.morph, this.options.morph, req, res, rendered.props),
      preserveScroll: await resolveMaybe(options.preserveScroll, this.options.preserveScroll, req, res, rendered.props),
      titleStrategy: await resolveMaybe(options.titleStrategy, this.options.titleStrategy, req, res, rendered.props),
      history: normalizeOption(options.history, this.options.history),
      cache,
      prefetch,
      hydration,
      transition: normalizeOption(options.transition, {}),
      focus: normalizeOption(options.focus, this.options.focus),
      scroll: normalizeOption(options.scroll, this.options.scroll),
      shellMode: request.accepted && !request.layoutCompatible(layout) ? 'replace' : 'preserve',
      metadata: deepMerge(rendered.metadata || {}, options.meta || options.metadata || {}, { component: rendered.component || null, integration: rendered.integration || null }),
    }, {
      limits: this.options.limits,
      moduleTimeoutMs: this.options.lifecycle.mountTimeoutMs,
    });
  }

  _resolveAssets(entries) {
    const output = [];
    for (const entry of entries.flat(Infinity)) {
      if (!entry) continue;
      try { output.push(...this.assets.resolve(entry)); }
      catch (error) {
        if (typeof entry === 'string' && !this.assets.assets.has(entry)) output.push({ id: entry, url: entry });
        else throw error;
      }
    }
    return output;
  }

  _registerRoute(path, ComponentClass, options, rendered, page) {
    this.manifest.register({
      path,
      method: 'GET',
      name: options.name || null,
      component: rendered.component || ComponentClass?.key || ComponentClass?.componentName || ComponentClass?.name || null,
      renderer: rendered.integration,
      view: rendered.view || options.view || null,
      layout: page.layout.id,
      layoutVersion: page.layout.version,
      target: page.target,
      layoutTarget: page.layoutTarget,
      assets: page.assets,
      modules: page.modules,
      regions: page.regions,
      middleware: array(options.middleware),
      cache: page.cache,
      prefetch: page.prefetch,
      hydration: page.hydration,
      metadata: options.meta || options.metadata || {},
    }, { replace: true });
  }

  _setResponseContext(res, page, request) {
    if (!res) return;
    if (!res.locals || typeof res.locals !== 'object') res.locals = Object.create(null);
    res.locals.__rnSdspaPage = page;
    res.locals.__rnSdspaRequest = request;
    res.locals.__rnSdspaMeta = page.toJSON({ includeHtml: false });
    res.__rawnodeSdspaManager = this;
    res.__rawnodeSdspaPage = page;
    res.__rawnodeSdspaRequest = request;
  }

  async transformRenderedDocument(html, context = {}) {
    if (!this.isEnabled()) return String(html ?? '');
    const req = context.req || context.res?.req || null;
    const res = context.res || null;
    const request = context.request || res?.locals?.__rnSdspaRequest || this.protocol.request(req);
    let page = context.page || res?.locals?.__rnSdspaPage || context.data?.__rnSdspaPage || null;

    if (!page) {
      const sourceHtml = String(html ?? '');
      let supplied = context.options && typeof context.options === 'object' ? context.options : {};
      const prepared = await this.experience?.prepareDocument?.({
        req,
        res,
        route: context.route || req?.route || null,
        routePath: context.routePath || req?.route?.path || req?.url || '/',
        source: context.source || context.view || supplied.view || null,
        options: supplied,
        context,
      });
      if (prepared?.options) supplied = prepared.options;
      // const discoveredTarget = extractMarkedSelector(sourceHtml, 'data-rn-sdspa-target') || this.options.target;
      // const discoveredLayoutTarget = extractMarkedSelector(sourceHtml, 'data-rn-sdspa-shell') || this.options.layoutTarget;
      // const target = String(await resolveMaybe(supplied.target ?? supplied.sdspaTarget, discoveredTarget, req, res) || '#app');
      // const layoutTarget = String(await resolveMaybe(supplied.layoutTarget ?? supplied.sdspaLayoutTarget, discoveredLayoutTarget, req, res) || '#rn-layout');

      const discoveredTarget =
  extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-target',
  )
  || this.options.target;

const discoveredLayoutTarget =
  extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-layout-target',
  )
  || extractMarkedSelector(
    sourceHtml,
    'data-rn-sdspa-shell',
  )
  || this.options.layoutTarget;

const target = String(
  await resolveMaybe(
    supplied.target ?? supplied.sdspaTarget,
    discoveredTarget,
    req,
    res,
  )
  || '#app',
);

const layoutTarget = String(
  await resolveMaybe(
    supplied.layoutTarget ?? supplied.sdspaLayoutTarget,
    discoveredLayoutTarget,
    req,
    res,
  )
  || '#rn-layout',
);
      const layoutAttributes = extractElementAttributes(sourceHtml, layoutTarget);
      const discovered = extractDocumentAssetDeclarations(sourceHtml, this.options.assets || {});
      const options = {
        ...supplied,
        target,
        layoutTarget,
        layout: supplied.layout ?? supplied.sdspaLayout ?? layoutAttributes['data-rn-layout'] ?? this.options.layout,
        layoutVersion: supplied.layoutVersion ?? supplied.sdspaLayoutVersion ?? layoutAttributes['data-rn-layout-version'] ?? '1',
        layoutKey: supplied.layoutKey ?? supplied.layoutCompatibilityKey ?? supplied.sdspaLayoutKey ?? layoutAttributes['data-rn-layout-key'],
        buildId: supplied.buildId ?? supplied.build ?? supplied.sdspaBuild ?? layoutAttributes['data-rn-build'] ?? layoutAttributes['data-rn-shell-build'],
        importMapBuildId: supplied.importMapBuildId ?? supplied.sdspaImportMapBuild ?? layoutAttributes['data-rn-importmap-build'],
        importMapHash: supplied.importMapHash ?? supplied.sdspaImportMapHash ?? layoutAttributes['data-rn-importmap-hash'],
        assets: [...discovered.assets, ...array(supplied.assets ?? supplied.pageAssets)],
        modules: [...discovered.modules, ...array(supplied.modules ?? supplied.pageModules)],
        regions: supplied.regions ?? supplied.sdspaRegions,
      };
      const rendered = {
        html: extractElementInner(sourceHtml, target) ?? extractDocumentBody(sourceHtml),
        title: options.title ?? extractDocumentTitle(sourceHtml),
        head: options.head ?? { html: extractDocumentHead(sourceHtml) },
        assets: array(options.assets),
        modules: array(options.modules),
        regions: array(options.regions),
        state: options.state || {},
        status: options.status || res?.statusCode || 200,
        integration: context.integration || 'document',
        view: context.view || supplied.view || null,
      };
      page = await this._buildPage({
        req,
        res,
        request,
        routePath: context.routePath || req?.route?.path || req?.url || '/',
        ComponentClass: context.ComponentClass || context.source || null,
        options,
        rendered,
        traceId: request.navigationId || req?.id || req?.requestId || null,
      });
      this.security.assertPage(page, { base: requestBase(req) });
      this._registerRoute(context.routePath || req?.route?.path || req?.url || '/', context.ComponentClass || context.source || null, options, rendered, page);
      this._setResponseContext(res, page, request);
    }

    return this.transformResponseHtml(html, { ...context, req, res, request, page });
  }

  transformResponseHtml(html, context = {}) {
    if (!this.isEnabled()) return String(html ?? '');
    const page = context.page || context.res?.locals?.__rnSdspaPage || context.data?.__rnSdspaPage;
    if (!page) return String(html ?? '');
    const descriptor = page instanceof SdspaPageDescriptor ? page : new SdspaPageDescriptor(page, { limits: this.options.limits });
    const request = context.request || context.res?.locals?.__rnSdspaRequest || this.protocol.request(context.req || context.res?.req);
    this.protocol.headers(context.res, descriptor, { accepted: request.accepted });
    if (request.accepted) return this.protocol.send(context.res, html, descriptor, request, { json: this.options.protocol.json });
    return this.protocol.initial(html, descriptor, { client: this.options.client.enabled !== false });
  }

  async _respondDescriptor(descriptor, context) {
    const page = descriptor instanceof SdspaPageDescriptor ? descriptor : new SdspaPageDescriptor(descriptor, { limits: this.options.limits });
    this._setResponseContext(context.res, page, context.request);
    const document = page.documentHtml || minimalDocument(page);
    return this._sendDirect(context.res, document, page, context.request);
  }

  _sendDirect(res, document, page, request) {
    const output = request.accepted
      ? this.protocol.send(res, document, page, request, { json: this.options.protocol.json })
      : this.protocol.initial(document, page, { client: this.options.client.enabled !== false });
    return this._sendString(res, output, page.status);
  }

  _sendString(res, output, status = 200) {
    if (typeof res?.status === 'function') res.status(status);
    if (typeof res?.send === 'function') return res.send(output);
    if (typeof res?.end === 'function') return res.end(output);
    throw new SdspaRenderError('Response does not expose send() or end().', { code: 'SDSPA_RESPONSE_UNSUPPORTED' });
  }

  async _runDefaultMiddleware({ req, res, router }) {
    for (const reference of uniqueStrings(this.options.middleware)) {
      if (responseCommitted(res)) return;
      const middleware = resolveMiddleware(reference, router, req?.app || this.app);
      if (!middleware) throw new SdspaRenderError(`Unknown SDSPA middleware '${reference}'.`, { code: 'SDSPA_MIDDLEWARE_MISSING' });
      await invokeMiddleware(middleware, req, res);
    }
  }

  snapshot() {
    return {
      enabled: this.isEnabled(),
      closed: this.closed,
      configuration: this.publicConfig(),
      manifest: this.manifest.snapshot(),
      assets: this.assets.snapshot(),
      metrics: this.metrics.snapshot(),
      trace: this.trace.snapshot(),
      experience: this.experience?.snapshot?.() || null,
      lastError: this.lastError,
    };
  }
  diagnostics() { return this.snapshot(); }
  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.renderer?.close?.();
    await this.live?.close?.();
    await this.view?.close?.();
    this.trace.push('server.closed');
  }
}

function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }
function assetReferences(value) { return array(value).map((entry) => typeof entry === 'string' ? entry : entry?.id || entry?.url).filter(Boolean); }
function normalizeOption(value, fallback) { if (value == null) return isPlainObject(fallback) ? { ...fallback } : fallback; if (typeof value === 'string') return { mode: value }; if (value === true) return { enabled: true }; if (value === false) return { enabled: false }; return isPlainObject(value) ? { ...(isPlainObject(fallback) ? fallback : {}), ...value } : value; }
function pageView(page) { return { id: page.id, url: page.url, title: page.title, state: page.state, head: page.head, layout: page.layout.id, regions: page.regions, metadata: page.metadata }; }
function minimalDocument(page) { return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(page.title || '')}</title>${page.head.html || ''}</head><body><div id="${page.target.startsWith('#') ? page.target.slice(1) : 'app'}">${page.html}</div></body></html>`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function clonePage(page, changes) { const json = page.toJSON({ includeHtml: true }); return new SdspaPageDescriptor({ ...json, ...changes, layout: page.layout }, { limits: { maxHtmlBytes: 64 * 1024 * 1024, maxAssets: 10_000 } }); }
function extractDocumentTitle(html) {
  const match = String(html ?? '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? match[1].replace(/<[^>]+>/g, '').trim() : null;
}
function extractDocumentHead(html) {
  const match = String(html ?? '').match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  return match ? match[1] : '';
}
function extractDocumentBody(html) {
  const match = String(html ?? '').match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return match ? match[1] : String(html ?? '');
}
function extractElementInner(html, selector) {
  if (!String(selector || '').startsWith('#')) return null;
  const id = String(selector).slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const expression = new RegExp(
    `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid=(?:"${id}"|'${id}')[^>]*>([\\s\\S]*?)<\\/\\1>`,
    'i',
  );
  return String(html ?? '').match(expression)?.[2] ?? null;
}
// function extractMarkedSelector(html, attribute) {
//   const expression = new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\b${escapeRegExp(attribute)}(?:=(?:"[^"]*"|'[^']*'|[^\\s>]+))?[^>]*)>`, 'i');
//   const match = String(html ?? '').match(expression);
//   if (!match) return null;
//   const attributes = parseHtmlAttributes(match[2]);
//   if (attributes.id) return `#${attributes.id}`;
//   const firstClass = String(attributes.class || '').trim().split(/\\s+/).filter(Boolean)[0];
//   return firstClass ? `.${firstClass}` : null;
// }

function extractMarkedSelector(html, attribute) {
  const source = String(html ?? '');
  const name = String(attribute ?? '')
    .trim()
    .toLowerCase();

  if (!name) return null;

  const expression =
    /<([a-zA-Z][\w:-]*)\b([^>]*)>/g;

  let match;

  while ((match = expression.exec(source))) {
    const attributes =
      parseHtmlAttributes(match[2]);

    if (!hasAttribute(attributes, name)) {
      continue;
    }

    const declared = String(
      attributes[name] ?? '',
    ).trim();

    const normalized =
      declared.toLowerCase();

    /*
     * A disabled marker does not own the target.
     * Continue searching for another matching element.
     */
    if (
      [
        '0',
        'false',
        'no',
        'off',
        'disabled',
      ].includes(normalized)
    ) {
      continue;
    }

    /*
     * An explicit selector is authoritative:
     *
     * data-rn-sdspa-target="#app"
     * data-rn-sdspa-layout-target="#rn-docs-layout"
     */
    if (
      declared
      && ![
        '1',
        'true',
        'yes',
        'on',
        'enabled',
      ].includes(normalized)
    ) {
      return declared;
    }

    /*
     * Marker-only form:
     *
     * <main id="app" data-rn-sdspa-target>
     */
    if (attributes.id) {
      return `#${attributes.id}`;
    }

    const firstClass = String(
      attributes.class || '',
    )
      .trim()
      .split(/\s+/)
      .filter(Boolean)[0];

    if (firstClass) {
      return `.${firstClass}`;
    }

    /*
     * Last bounded fallback for a marked element
     * without an id or class.
     */
    return String(match[1] || '')
      .toLowerCase()
      || null;
  }

  return null;
}
function extractElementAttributes(html, selector) {
  const source = String(html ?? '');
  if (!selector) return Object.create(null);
  if (String(selector).startsWith('#')) {
    const id = escapeRegExp(String(selector).slice(1));
    const match = source.match(new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\bid=(?:"${id}"|'${id}')[^>]*)>`, 'i'));
    return match ? parseHtmlAttributes(match[2]) : Object.create(null);
  }
  if (String(selector).startsWith('.')) {
    const name = escapeRegExp(String(selector).slice(1));
    const match = source.match(new RegExp(`<([a-zA-Z][\\w:-]*)\\b([^>]*\\bclass=(?:"[^"]*\\b${name}\\b[^"]*"|'[^']*\\b${name}\\b[^']*')[^>]*)>`, 'i'));
    return match ? parseHtmlAttributes(match[2]) : Object.create(null);
  }
  return Object.create(null);
}
function extractDocumentAssetDeclarations(html, configuration = {}) {
  const source = String(html ?? '');
  const head = extractDocumentHead(source);
  const assets = [];
  const modules = [];
  const ids = new Set();
  const add = (collection, descriptor) => {
    if (!descriptor?.id || ids.has(descriptor.id)) return;
    ids.add(descriptor.id);
    collection.push(descriptor);
  };

  const linkExpression = /<link\b([^>]*)>/gi;
  let match;
  while ((match = linkExpression.exec(head))) {
    const attributes = parseHtmlAttributes(match[1]);
    const rel = String(attributes.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
    const url = attributes.href;
    if (!url) continue;
    const common = descriptorAttributes(attributes);
    const lifetime = assetLifetime(attributes);
    if (rel.includes('stylesheet')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `style:${url}`,
        type: 'style',
        url,
        lifetime,
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'data-rn-nonblocking'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.styleTimeoutMs || 10_000,
        ...common,
      });
    } else if (rel.includes('modulepreload')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `module-preload:${url}`,
        type: 'module-preload',
        url,
        lifetime,
        critical: false,
        blocking: false,
        preload: true,
        ...common,
      });
    } else if (rel.includes('preload')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `preload:${attributes.as || 'fetch'}:${url}`,
        type: attributes.as === 'font' ? 'font' : 'preload',
        url,
        as: attributes.as || null,
        lifetime,
        critical: hasAttribute(attributes, 'data-rn-critical'),
        blocking: hasAttribute(attributes, 'data-rn-critical'),
        preload: true,
        ...common,
      });
    } else if (rel.includes('preconnect')) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `preconnect:${url}`,
        type: 'preconnect',
        url,
        lifetime: lifetime === 'page' ? 'shell' : lifetime,
        critical: false,
        blocking: false,
        preload: true,
        ...common,
      });
    }
  }

  const scriptExpression = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  while ((match = scriptExpression.exec(head))) {
    const attributes = parseHtmlAttributes(match[1]);
    const url = attributes.src;
    if (!url) continue;
    const type = String(attributes.type || '').toLowerCase();
    const pageModule = hasAttribute(attributes, 'data-rn-page-module') || hasAttribute(attributes, 'data-rn-sdspa-module');
    const classic = hasAttribute(attributes, 'data-rn-sdspa-classic');
    if (type === 'module' && pageModule) {
      add(modules, {
        id: attributes['data-rn-asset-id'] || `module:${url}`,
        type: 'module',
        url,
        lifetime: assetLifetime(attributes),
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'data-rn-optional'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.scriptTimeoutMs || 15_000,
        ...descriptorAttributes(attributes),
      });
    } else if (classic && configuration.allowClassicScripts === true) {
      add(assets, {
        id: attributes['data-rn-asset-id'] || `script:${url}`,
        type: 'script',
        url,
        lifetime: assetLifetime(attributes),
        critical: !hasAttribute(attributes, 'data-rn-optional'),
        blocking: !hasAttribute(attributes, 'async') && !hasAttribute(attributes, 'defer'),
        preload: true,
        timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.scriptTimeoutMs || 15_000,
        ...descriptorAttributes(attributes),
      });
    }
  }

  const moduleTokens = new Set();
  const tokenExpression = /\bdata-rn-(?:page-modules|sdspa-modules)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((match = tokenExpression.exec(source))) {
    for (const token of String(match[1] ?? match[2] ?? '').split(',').map((entry) => entry.trim()).filter(Boolean)) moduleTokens.add(token);
  }
  for (const token of moduleTokens) add(modules, { id: `module:${token}`, type: 'module', url: token, lifetime: 'page', critical: true, blocking: true, preload: true, timeoutMs: configuration.scriptTimeoutMs || 15_000 });

  const imageExpression = /<img\b([^>]*)>/gi;
  while ((match = imageExpression.exec(source))) {
    const attributes = parseHtmlAttributes(match[1]);
    if (!attributes.src || !hasAttribute(attributes, 'data-rn-critical')) continue;
    add(assets, {
      id: attributes['data-rn-asset-id'] || `image:${attributes.src}`,
      type: 'image',
      url: attributes.src,
      lifetime: assetLifetime(attributes),
      critical: true,
      blocking: true,
      preload: true,
      timeoutMs: Number(attributes['data-rn-timeout-ms']) || configuration.imageTimeoutMs || 10_000,
      ...descriptorAttributes(attributes),
    });
  }
  return { assets, modules };
}
function descriptorAttributes(attributes) {
  return {
    integrity: attributes.integrity || null,
    nonce: attributes.nonce || null,
    crossorigin: attributes.crossorigin ?? null,
    referrerpolicy: attributes.referrerpolicy || null,
    media: attributes.media || null,
    fetchpriority: attributes.fetchpriority || null,
    attributes: Object.fromEntries(Object.entries(attributes).filter(([key]) => key.startsWith('data-') && !key.startsWith('data-rn-'))),
  };
}
function assetLifetime(attributes) {
  if (hasAttribute(attributes, 'data-rn-core')) return 'core';
  if (hasAttribute(attributes, 'data-rn-shell') || hasAttribute(attributes, 'data-rn-head-shell')) return 'shell';
  if (hasAttribute(attributes, 'data-rn-layout-asset')) return 'layout';
  if (hasAttribute(attributes, 'data-rn-region-asset')) return 'region';
  if (hasAttribute(attributes, 'data-rn-prefetch-only')) return 'prefetch-only';
  return String(attributes['data-rn-lifetime'] || 'page');
}
function parseHtmlAttributes(source = '') {
  const attributes = Object.create(null);
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = expression.exec(String(source)))) {
    const name = String(match[1] || '').trim().toLowerCase();
    if (!name || /^on/i.test(name) || ['__proto__', 'prototype', 'constructor'].includes(name)) continue;
    attributes[name] = decodeHtmlAttribute(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}
function hasAttribute(attributes, name) { return Object.prototype.hasOwnProperty.call(attributes, String(name).toLowerCase()); }
function decodeHtmlAttribute(value) { return String(value).replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&'); }
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function requestBase(req) {
  const headers = req?.headers || {};
  const forwardedProto = String(headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (req?.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = String(headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || headers.host || 'rawnode.local';
  try { return new URL(`${protocol}://${host}/`).href; }
  catch { return 'http://rawnode.local/'; }
}
function responseCommitted(res) { return !!(res?.headersSent || res?.raw?.headersSent || res?.raw?.writableEnded); }
function resolveMiddleware(reference, router, app) { if (typeof reference !== 'string') return reference; try { return router?._resolveMiddlewareRef?.(reference) || router?.middlewareMap?.[reference] || safeResolve(app, reference) || safeResolve(app, `middleware.${reference}`); } catch { return null; } }
async function invokeMiddleware(middleware, req, res) {
  const handler = typeof middleware === 'function' ? middleware : middleware?.handle?.bind(middleware);
  if (!handler) throw new TypeError('SDSPA middleware must be callable or expose handle().');
  await new Promise((resolve, reject) => {
    let settled = false;
    const next = (error) => { if (settled) return; settled = true; error ? reject(error) : resolve(); };
    try {
      const result = handler(req, res, next);
      if (result?.then) result.then(() => { if (!settled) { settled = true; resolve(); } }, reject);
      else if (handler.length < 3 && !settled) { settled = true; resolve(); }
    } catch (error) { reject(error); }
  });
}

export default SdspaManager;
``````

## src/sdspa/studio/contracts/SdspaApplicationDefinition.js

**File**: `src/sdspa/studio/contracts/SdspaApplicationDefinition.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';

export class SdspaApplicationDefinition {
  static kind = 'application';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'application');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'application';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.basePath = String(source.basePath || staticValue(Target, 'basePath') || '/');
    this.preset = String(source.preset || staticValue(Target, 'preset') || 'blank');
    this.pages = deepFreeze(strings(source.pages || staticValue(Target, 'pages', [])));
    this.layouts = deepFreeze(strings(source.layouts || staticValue(Target, 'layouts', [])));
    this.regions = deepFreeze(strings(source.regions || staticValue(Target, 'regions', [])));
    this.modules = deepFreeze(strings(source.modules || staticValue(Target, 'modules', [])));
    this.integrations = deepFreeze(strings(source.integrations || staticValue(Target, 'integrations', [])));
    this.middleware = deepFreeze(strings(source.middleware || staticValue(Target, 'middleware', [])));
    this.security = deepFreeze({ sameOrigin: true, ...(staticValue(Target, 'security', {}) || {}), ...(source.security || {}) });
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, basePath: this.basePath, preset: this.preset, pages: this.pages, layouts: this.layouts, regions: this.regions, modules: this.modules, integrations: this.integrations, middleware: this.middleware, security: this.security, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaApplicationDefinition;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

// Studio consumes the same application authoring contract as the runtime.
export {
  SdspaApplicationDefinition,
  SdspaApplicationDefinition as default,
} from '../../application/SdspaApplicationDefinition.js';
``````

## src/sdspa/studio/contracts/SdspaLayoutDefinition.js

**File**: `src/sdspa/studio/contracts/SdspaLayoutDefinition.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, staticValue } from './definition.js';
import { SdspaRegionDefinition } from './SdspaRegionDefinition.js';
import { SdspaModuleDefinition } from './SdspaModuleDefinition.js';

export class SdspaLayoutDefinition {
  static kind = 'layout';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'layout');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'layout';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.view = String(source.view || staticValue(Target, 'view') || `layouts.sdspa.${this.id}`);
    this.target = String(source.target || staticValue(Target, 'target') || '#rn-layout');
    this.pageTarget = String(source.pageTarget || staticValue(Target, 'pageTarget') || '#app');
    this.compatibilityKey = source.compatibilityKey || staticValue(Target, 'compatibilityKey') || null;
    this.assets = deepFreeze(strings(source.assets || staticValue(Target, 'assets', [])));
    this.modules = deepFreeze((source.modules || staticValue(Target, 'modules', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaModuleDefinition.from(entry).toJSON()));
    this.regions = deepFreeze((source.regions || staticValue(Target, 'regions', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaRegionDefinition.from(entry).toJSON()));
    this.security = deepFreeze({ sameOrigin: true, allowInlineScripts: false, ...(staticValue(Target, 'security', {}) || {}), ...(source.security || {}) });
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, view: this.view, target: this.target, pageTarget: this.pageTarget, compatibilityKey: this.compatibilityKey, assets: this.assets, modules: this.modules, regions: this.regions, security: this.security, metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaLayoutDefinition;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

// Layout is the Studio-facing name for the canonical shell definition.
export {
  SdspaShellDefinition as SdspaLayoutDefinition,
  SdspaShellDefinition as default,
} from '../../application/SdspaShellDefinition.js';
``````

## src/sdspa/studio/contracts/SdspaPageDefinition.js

**File**: `src/sdspa/studio/contracts/SdspaPageDefinition.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';
import { deepFreeze, digest, strings } from '../support/index.js';
import { normalizedBase, normalizeVariables, staticValue, serializeFunction } from './definition.js';
import { SdspaRegionDefinition } from './SdspaRegionDefinition.js';
import { SdspaModuleDefinition } from './SdspaModuleDefinition.js';

export class SdspaPageDefinition {
  static kind = 'page';
  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const base = normalizedBase(Target, source, 'page');
    this.id = base.id; this.name = base.name; this.version = base.version; this.kind = 'page';
    this.description = base.description; this.tags = base.tags; this.enabled = base.enabled;
    this.path = String(source.path || staticValue(Target, 'path') || `/${this.id}`);
    this.methods = deepFreeze(strings(source.methods || staticValue(Target, 'methods', ['GET'])).map((entry) => entry.toUpperCase()));
    this.view = String(source.view || staticValue(Target, 'view') || `sdspa.pages.${this.id}`);
    this.layout = source.layout ?? staticValue(Target, 'layout', 'layouts.sdspa.app');
    this.target = String(source.target || staticValue(Target, 'target') || '#app');
    this.layoutTarget = String(source.layoutTarget || staticValue(Target, 'layoutTarget') || '#rn-layout');
    this.middleware = deepFreeze(strings(source.middleware || staticValue(Target, 'middleware', [])));
    this.assets = deepFreeze(strings(source.assets || staticValue(Target, 'assets', [])));
    this.modules = deepFreeze((source.modules || staticValue(Target, 'modules', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaModuleDefinition.from(entry).toJSON()));
    this.regions = deepFreeze((source.regions || staticValue(Target, 'regions', []) || []).map((entry) => typeof entry === 'string' ? entry : SdspaRegionDefinition.from(entry).toJSON()));
    this.variables = normalizeVariables(source.variables || staticValue(Target, 'variables', {}), source.variableOptions || staticValue(Target, 'variableOptions', {}));
    this.cache = deepFreeze({ enabled: true, private: true, ttlMs: 30_000, ...(staticValue(Target, 'cache', {}) || {}), ...(source.cache || {}) });
    this.prefetch = deepFreeze({ enabled: true, mode: 'intent', ...(staticValue(Target, 'prefetch', {}) || {}), ...(source.prefetch || {}) });
    this.hydration = deepFreeze({ mode: 'auto', required: false, ...(staticValue(Target, 'hydration', {}) || {}), ...(source.hydration || {}) });
    this.transition = deepFreeze({ name: null, ...(staticValue(Target, 'transition', {}) || {}), ...(source.transition || {}) });
    this.focus = deepFreeze({ restore: true, autofocus: true, announce: true, ...(staticValue(Target, 'focus', {}) || {}), ...(source.focus || {}) });
    this.scroll = deepFreeze({ preserve: true, restore: true, topOnNavigate: true, anchor: true, ...(staticValue(Target, 'scroll', {}) || {}), ...(source.scroll || {}) });
    this.security = deepFreeze({ sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'], ...(staticValue(Target, 'security', {}) || {}), ...(source.security || {}) });
    this.morph = source.morph ?? staticValue(Target, 'morph', true);
    this.preserveScroll = source.preserveScroll ?? staticValue(Target, 'preserveScroll', true);
    this.titleStrategy = String(source.titleStrategy || staticValue(Target, 'titleStrategy') || 'server');
    this.shellMode = String(source.shellMode || staticValue(Target, 'shellMode') || 'preserve');
    this.data = source.data || staticValue(Target, 'data') || null;
    this.title = source.title || staticValue(Target, 'title') || null;
    this.head = source.head || staticValue(Target, 'head') || null;
    this.metadata = base.metadata;
    this.fingerprint = digest(this.toJSON({ fingerprint: false })); Object.freeze(this);
  }
  toJSON(options = {}) { const value = { id: this.id, name: this.name, version: this.version, kind: this.kind, description: this.description, tags: this.tags, enabled: this.enabled, path: this.path, methods: this.methods, view: this.view, layout: this.layout, target: this.target, layoutTarget: this.layoutTarget, middleware: this.middleware, assets: this.assets, modules: this.modules, regions: this.regions, variables: this.variables.toJSON(), cache: this.cache, prefetch: this.prefetch, hydration: this.hydration, transition: this.transition, focus: this.focus, scroll: this.scroll, security: this.security, morph: this.morph, preserveScroll: this.preserveScroll, titleStrategy: this.titleStrategy, shellMode: this.shellMode, data: serializeFunction(this.data), title: serializeFunction(this.title), head: serializeFunction(this.head), metadata: this.metadata }; if (options.fingerprint !== false) value.fingerprint = this.fingerprint; return value; }
  async resolveData(context = {}) { return typeof this.data === 'function' ? await this.data(context) : (this.data || {}); }
  async resolveTitle(context = {}) { return typeof this.title === 'function' ? await this.title(context) : this.title; }
  async resolveHead(context = {}) { return typeof this.head === 'function' ? await this.head(context) : (this.head || {}); }
  static from(value) { if (value instanceof this) return value; if (typeof value === 'function') return new this({}, value); return new this(value || {}, value?.constructor); }
}
export default SdspaPageDefinition;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';

// Studio consumes the same page authoring contract as the runtime.
export {
  SdspaPageDefinition,
  SdspaPageDefinition as default,
} from '../../application/SdspaPageDefinition.js';
``````

## src/sdspa/studio/generation/SdspaGenerator.js

**File**: `src/sdspa/studio/generation/SdspaGenerator.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertNoSymlinkEscape, kebab, pascal, resolveService, rootOf } from '../support/index.js';
import { SdspaStudioGenerationError } from '../errors/SdspaStudioError.js';
import * as T from './SdspaTemplates.js';

const ALLOWED_ROOTS = new Set(['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests']);

export class SdspaGenerator {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root || process.cwd()); this.manager = options.manager || null; this.presets = options.presets || null; }

  async make(kind, name, options = {}) {
    const files = this.files(kind, name, options);
    return this._write(`sdspa-${kind}:${kebab(name)}`, files, options, { artifact: `sdspa-${kind}`, kind, name: pascal(name) });
  }

  files(kind, name, options = {}) {
    const ClassName = pascal(name); const key = kebab(name); if (!ClassName) throw new SdspaStudioGenerationError('A safe SDSPA artifact name is required.');
    const preset = this.presets?.get?.(options.preset || 'blank') || {};
    const selected = { ...preset, ...options };
    const files = {};
    if (kind === 'application' || kind === 'app') {
      files[`app/Sdspa/Applications/${ClassName}Application.js`] = T.applicationTemplate(ClassName, selected);
      files[`app/Sdspa/Pages/${ClassName}HomePage.js`] = T.pageTemplate(`${ClassName}HomePage`, { ...selected, id: `${key}.home`, path: selected.basePath || `/${key}`, view: `sdspa.pages.${key}-home`, layout: `layouts.sdspa.${key}` });
      files[`app/Sdspa/Layouts/${ClassName}Layout.js`] = T.layoutDefinitionTemplate(ClassName, selected);
      files[`app/Sdspa/Modules/${ClassName}HomeModule.js`] = T.moduleDefinitionTemplate(`${ClassName}Home`, selected);
      files[`resources/assets/js/sdspa/app/modules/${key}-home.js`] = T.browserModuleTemplate(`${ClassName}Home`);
      files[`resources/views/layouts/sdspa/${key}.rnv`] = T.layoutViewTemplate(ClassName, selected);
      files[`resources/views/sdspa/pages/${key}-home.rnv`] = T.viewTemplate(`${ClassName}Home`);
      files[`routes/sdspa/${key}.js`] = T.routeTemplate(`${ClassName}HomePage`, { path: selected.basePath || `/${key}` });
      files[`resources/sdspa/stories/applications/${key}/default.js`] = T.storyTemplate(`${ClassName}HomePage`, 'default', { url: selected.basePath || `/${key}` });
      files[`tests/Sdspa/Applications/${ClassName}Application.test.js`] = T.testTemplate(`${ClassName}HomePage`);
      for (const integration of selected.integrations || []) Object.assign(files, this.files('integration', integration, { runtime: kebab(integration).replace(/-sdspa-integration$/, '') }));
    } else if (kind === 'page') {
      files[`app/Sdspa/Pages/${ClassName}.js`] = T.pageTemplate(ClassName, selected);
      files[`resources/views/sdspa/pages/${key}.${selected.markdown ? 'md' : 'rnv'}`] = T.viewTemplate(ClassName, selected);
      files[`app/Sdspa/Modules/${ClassName}Module.js`] = T.moduleDefinitionTemplate(ClassName, selected);
      files[`resources/assets/js/sdspa/app/modules/${key}.js`] = T.browserModuleTemplate(ClassName);
      if (selected.route !== false) files[`routes/sdspa/${key}.js`] = T.routeTemplate(ClassName, selected);
      if (selected.story || selected.all) files[`resources/sdspa/stories/pages/${key}/default.js`] = T.storyTemplate(ClassName, 'default', selected);
      if (selected.test || selected.all) files[`tests/Sdspa/Pages/${ClassName}.test.js`] = T.testTemplate(ClassName);
    } else if (kind === 'layout') {
      files[`app/Sdspa/Layouts/${ClassName}Layout.js`] = T.layoutDefinitionTemplate(ClassName, selected);
      files[`resources/views/layouts/sdspa/${key}.rnv`] = T.layoutViewTemplate(ClassName, selected);
    } else if (kind === 'region') files[`app/Sdspa/Regions/${ClassName}.js`] = T.regionTemplate(ClassName, selected);
    else if (kind === 'module') { files[`app/Sdspa/Modules/${ClassName}Module.js`] = T.moduleDefinitionTemplate(ClassName, selected); files[`resources/assets/js/sdspa/app/modules/${key}.js`] = T.browserModuleTemplate(ClassName); }
    else if (kind === 'asset') files[`app/Sdspa/Assets/${ClassName}Asset.js`] = T.assetTemplate(ClassName, selected);
    else if (kind === 'form') files[`app/Sdspa/Forms/${ClassName}Flow.js`] = T.formTemplate(ClassName, selected);
    else if (kind === 'integration') { files[`app/Sdspa/Integrations/${ClassName}.js`] = T.integrationTemplate(ClassName, selected); files[`resources/assets/js/sdspa/app/integrations/${key}.js`] = T.integrationBrowserTemplate(ClassName, selected); }
    else if (kind === 'story') files[`resources/sdspa/stories/pages/${key}/${kebab(selected.story || 'default')}.js`] = T.storyTemplate(ClassName, selected.story || 'default', selected);
    else if (kind === 'view') files[`resources/views/sdspa/pages/${key}.${selected.markdown ? 'md' : 'rnv'}`] = T.viewTemplate(ClassName, selected);
    else if (kind === 'policy') files[`app/Sdspa/Policies/${ClassName}.js`] = T.policyTemplate(ClassName);
    else if (kind === 'middleware') files[`app/Sdspa/Middleware/${ClassName}.js`] = T.middlewareTemplate(ClassName);
    else if (kind === 'listener') files[`app/Sdspa/Listeners/${ClassName}.js`] = T.listenerTemplate(ClassName);
    else if (kind === 'test') files[`tests/Sdspa/Pages/${ClassName}.test.js`] = T.testTemplate(ClassName);
    else throw new SdspaStudioGenerationError(`Unsupported SDSPA artifact kind [${kind}].`);
    return files;
  }

  async _write(planName, files, options, metadata) {
    const manager = this._manager(); const plan = manager.plan({ name: planName, metadata: { generator: 'rawnode.sdspa.studio', schemaVersion: 1, ...metadata } });
    for (const [relative, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.');
      const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`);
      await assertNoSymlinkEscape(this.root, target);
      manager.write(plan, rel.split(path.sep).join('/'), content, { overwrite: options.force === true, mode: 0o644 });
    }
    const result = await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    return Object.freeze({ ...result, artifact: metadata.artifact, generated: Object.keys(files).sort() });
  }
  _manager() { if (this.manager) return this.manager; this.manager = resolveService(this.app, ['console.generation', 'generation.manager'], null) || new PrimitiveGenerationManager({ root: this.root }); return this.manager; }
}

class PrimitiveGenerationManager { constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); } plan(options = {}) { return new PrimitivePlan({ root: this.root, ...options }); } write(plan, relative, content, options = {}) { plan.write(relative, content, options); return plan; } }
class PrimitivePlan {
  constructor(options = {}) { this.root = options.root; this.name = options.name || 'sdspa-generation'; this.metadata = options.metadata || {}; this.operations = []; }
  write(relative, content, options = {}) { const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.'); const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`); this.operations.push({ target, relative: rel.split(path.sep).join('/'), content: String(content), options }); }
  async execute(options = {}) { const inspected = []; for (const operation of this.operations) { let before = null; try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; } if (before != null && before !== operation.content && operation.options.overwrite !== true) throw new SdspaStudioGenerationError(`SDSPA target already exists: ${operation.relative}`); inspected.push({ relative: operation.relative, action: before == null ? 'create' : before === operation.content ? 'unchanged' : 'replace', bytes: Buffer.byteLength(operation.content) }); } if (options.dryRun) return Object.freeze({ ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected }); const completed = []; try { for (const operation of this.operations) { const entry = inspected.find((item) => item.relative === operation.relative); if (entry.action === 'unchanged') continue; const before = await readFile(operation.target).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error)); await atomicWrite(operation.target, operation.content); completed.push({ ...operation, before }); } } catch (error) { for (const operation of completed.reverse()) { if (operation.before == null) await rm(operation.target, { force: true }); else await atomicWrite(operation.target, operation.before); } throw error; } return Object.freeze({ ok: true, dryRun: false, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected, transactionId: `primitive-${Date.now()}-${randomUUID().slice(0, 8)}` }); }
}
async function atomicWrite(target, content) { await mkdir(path.dirname(target), { recursive: true }); const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`; const handle = await open(temporary, 'wx', 0o644); try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); } await rename(temporary, target); }
export default SdspaGenerator;
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertNoSymlinkEscape, kebab, pascal, resolveService, rootOf } from '../support/index.js';
import { SdspaStudioGenerationError } from '../errors/SdspaStudioError.js';
import * as T from './SdspaTemplates.js';

const ALLOWED_ROOTS = new Set(['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests']);

export class SdspaGenerator {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root || process.cwd()); this.manager = options.manager || null; this.presets = options.presets || null; }

  async make(kind, name, options = {}) {
    const files = this.files(kind, name, options);
    return this._write(`sdspa-${kind}:${kebab(name)}`, files, options, { artifact: `sdspa-${kind}`, kind, name: pascal(name) });
  }

  files(kind, name, options = {}) {
    const ClassName = pascal(name);
    const key = kind === 'page'
      ? kebab(ClassName.replace(/Page$/i, ''))
      : kebab(name);
    if (!ClassName || !key) throw new SdspaStudioGenerationError('A safe SDSPA artifact name is required.');
    const preset = this.presets?.get?.(options.preset || 'blank') || {};
    const selected = { ...preset, ...options };
    const files = {};
    if (kind === 'application' || kind === 'app') {
      const basePath = selected.basePath || `/${key}`;
      const moduleEnabled = selected.module === true || selected.client === true;
      files[`app/Sdspa/Applications/${ClassName}Application.js`] = T.applicationTemplate(ClassName, { ...selected, basePath, shell: selected.shell || key });
      files[`app/Sdspa/Pages/${ClassName}HomePage.js`] = T.pageTemplate(`${ClassName}HomePage`, {
        ...selected,
        application: key,
        path: basePath,
        view: `sdspa.pages.${key}.index`,
        module: moduleEnabled,
        moduleId: `${key}-home`,
      });
      files[`app/Sdspa/Layouts/${ClassName}Layout.js`] = T.layoutDefinitionTemplate(ClassName, { ...selected, view: `layouts.sdspa.${key}` });
      files[`resources/views/layouts/sdspa/${key}.rnv`] = T.layoutViewTemplate(ClassName, selected);
      files[`resources/views/sdspa/pages/${key}/index.rnv`] = T.viewTemplate(`${ClassName}Home`);
      if (moduleEnabled) {
        files[`app/Sdspa/Modules/${ClassName}HomeModule.js`] = T.moduleDefinitionTemplate(`${ClassName}Home`, selected);
        files[`resources/assets/js/sdspa/app/modules/${key}-home.js`] = T.browserModuleTemplate(`${ClassName}Home`);
      }
      if (selected.route === true) files[`routes/sdspa/${key}.js`] = T.routeTemplate(`${ClassName}HomePage`, { path: basePath, routeName: `${key}.home` });
      if (selected.story || selected.all) files[`resources/sdspa/stories/applications/${key}/default.js`] = T.storyTemplate(`${ClassName}HomePage`, 'default', { url: basePath });
      if (selected.test || selected.all) files[`tests/Sdspa/Applications/${ClassName}Application.test.js`] = T.testTemplate(`${ClassName}HomePage`);
      for (const integration of selected.integrations || []) Object.assign(files, this.files('integration', integration, { runtime: kebab(integration).replace(/-sdspa-integration$/, '') }));
    } else if (kind === 'page') {
      const moduleEnabled = selected.module === true || selected.client === true;
      files[`app/Sdspa/Pages/${ClassName}.js`] = T.pageTemplate(ClassName, { ...selected, module: moduleEnabled, moduleId: key });
      files[`resources/views/sdspa/pages/${key}.${selected.markdown ? 'md' : 'rnv'}`] = T.viewTemplate(ClassName, selected);
      if (moduleEnabled) {
        files[`app/Sdspa/Modules/${ClassName}Module.js`] = T.moduleDefinitionTemplate(ClassName, selected);
        files[`resources/assets/js/sdspa/app/modules/${key}.js`] = T.browserModuleTemplate(ClassName);
      }
      if (selected.route === true) files[`routes/sdspa/${key}.js`] = T.routeTemplate(ClassName, selected);
      if (selected.story || selected.all) files[`resources/sdspa/stories/pages/${key}/default.js`] = T.storyTemplate(ClassName, 'default', selected);
      if (selected.test || selected.all) files[`tests/Sdspa/Pages/${ClassName}.test.js`] = T.testTemplate(ClassName);
    } else if (kind === 'layout') {
      files[`app/Sdspa/Layouts/${ClassName}Layout.js`] = T.layoutDefinitionTemplate(ClassName, selected);
      files[`resources/views/layouts/sdspa/${key}.rnv`] = T.layoutViewTemplate(ClassName, selected);
    } else if (kind === 'region') files[`app/Sdspa/Regions/${ClassName}.js`] = T.regionTemplate(ClassName, selected);
    else if (kind === 'module') { files[`app/Sdspa/Modules/${ClassName}Module.js`] = T.moduleDefinitionTemplate(ClassName, selected); files[`resources/assets/js/sdspa/app/modules/${key}.js`] = T.browserModuleTemplate(ClassName); }
    else if (kind === 'asset') files[`app/Sdspa/Assets/${ClassName}Asset.js`] = T.assetTemplate(ClassName, selected);
    else if (kind === 'form') files[`app/Sdspa/Forms/${ClassName}Flow.js`] = T.formTemplate(ClassName, selected);
    else if (kind === 'integration') { files[`app/Sdspa/Integrations/${ClassName}.js`] = T.integrationTemplate(ClassName, selected); files[`resources/assets/js/sdspa/app/integrations/${key}.js`] = T.integrationBrowserTemplate(ClassName, selected); }
    else if (kind === 'story') files[`resources/sdspa/stories/pages/${key}/${kebab(selected.story || 'default')}.js`] = T.storyTemplate(ClassName, selected.story || 'default', selected);
    else if (kind === 'view') files[`resources/views/sdspa/pages/${key}.${selected.markdown ? 'md' : 'rnv'}`] = T.viewTemplate(ClassName, selected);
    else if (kind === 'policy') files[`app/Sdspa/Policies/${ClassName}.js`] = T.policyTemplate(ClassName);
    else if (kind === 'middleware') files[`app/Sdspa/Middleware/${ClassName}.js`] = T.middlewareTemplate(ClassName);
    else if (kind === 'listener') files[`app/Sdspa/Listeners/${ClassName}.js`] = T.listenerTemplate(ClassName);
    else if (kind === 'test') files[`tests/Sdspa/Pages/${ClassName}.test.js`] = T.testTemplate(ClassName);
    else throw new SdspaStudioGenerationError(`Unsupported SDSPA artifact kind [${kind}].`);
    return files;
  }

  async _write(planName, files, options, metadata) {
    const manager = this._manager(); const plan = manager.plan({ name: planName, metadata: { generator: 'rawnode.sdspa.studio', schemaVersion: 1, ...metadata } });
    for (const [relative, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.');
      const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`);
      await assertNoSymlinkEscape(this.root, target);
      manager.write(plan, rel.split(path.sep).join('/'), content, { overwrite: options.force === true, mode: 0o644 });
    }
    const result = await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    return Object.freeze({ ...result, artifact: metadata.artifact, generated: Object.keys(files).sort() });
  }
  _manager() { if (this.manager) return this.manager; this.manager = resolveService(this.app, ['console.generation', 'generation.manager'], null) || new PrimitiveGenerationManager({ root: this.root }); return this.manager; }
}

class PrimitiveGenerationManager { constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); } plan(options = {}) { return new PrimitivePlan({ root: this.root, ...options }); } write(plan, relative, content, options = {}) { plan.write(relative, content, options); return plan; } }
class PrimitivePlan {
  constructor(options = {}) { this.root = options.root; this.name = options.name || 'sdspa-generation'; this.metadata = options.metadata || {}; this.operations = []; }
  write(relative, content, options = {}) { const target = path.resolve(this.root, relative); const rel = path.relative(this.root, target); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new SdspaStudioGenerationError('Generation target escapes application root.'); const first = rel.split(path.sep)[0]; if (!ALLOWED_ROOTS.has(first)) throw new SdspaStudioGenerationError(`Generation target root [${first}] is not allowed.`); this.operations.push({ target, relative: rel.split(path.sep).join('/'), content: String(content), options }); }
  async execute(options = {}) { const inspected = []; for (const operation of this.operations) { let before = null; try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; } if (before != null && before !== operation.content && operation.options.overwrite !== true) throw new SdspaStudioGenerationError(`SDSPA target already exists: ${operation.relative}`); inspected.push({ relative: operation.relative, action: before == null ? 'create' : before === operation.content ? 'unchanged' : 'replace', bytes: Buffer.byteLength(operation.content) }); } if (options.dryRun) return Object.freeze({ ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected }); const completed = []; try { for (const operation of this.operations) { const entry = inspected.find((item) => item.relative === operation.relative); if (entry.action === 'unchanged') continue; const before = await readFile(operation.target).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error)); await atomicWrite(operation.target, operation.content); completed.push({ ...operation, before }); } } catch (error) { for (const operation of completed.reverse()) { if (operation.before == null) await rm(operation.target, { force: true }); else await atomicWrite(operation.target, operation.before); } throw error; } return Object.freeze({ ok: true, dryRun: false, name: this.name, metadata: this.metadata, count: inspected.length, operations: inspected, transactionId: `primitive-${Date.now()}-${randomUUID().slice(0, 8)}` }); }
}
async function atomicWrite(target, content) { await mkdir(path.dirname(target), { recursive: true }); const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`; const handle = await open(temporary, 'wx', 0o644); try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); } await rename(temporary, target); }
export default SdspaGenerator;
``````

## src/sdspa/studio/generation/SdspaTemplates.js

**File**: `src/sdspa/studio/generation/SdspaTemplates.js`

**Anchor**: Locate this exact line or block:

``````js
'use strict';
import { kebab, pascal } from '../support/index.js';

export function applicationTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const preset = options.preset || 'blank'; const basePath = options.basePath || `/${key}`;
  return `'use strict';

import { SdspaApplicationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Application extends SdspaApplicationDefinition {
  static id = '${key}';
  static version = '1.0.0';
  static basePath = '${basePath}';
  static preset = '${preset}';
  static pages = ['${key}.home'];
  static layouts = ['${key}'];
  static regions = [];
  static modules = ['${key}-home'];
  static integrations = ${JSON.stringify(options.integrations || [])};
  static middleware = ['web'];
  static security = { sameOrigin: true };
}
`;
}

export function pageTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const route = options.path || `/${key}`; const view = options.view || `sdspa.pages.${key}`; const layout = options.layout || 'layouts.sdspa.app';
  return `'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaPageDefinition {
  static id = '${options.id || key}';
  static version = '1.0.0';
  static path = '${route}';
  static methods = ['GET'];
  static view = '${view}';
  static layout = '${layout}';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static middleware = ['web'];
  static assets = [];
  static modules = ['${key}'];
  static regions = [];
  static morph = ${options.morph !== false};
  static preserveScroll = ${options.preserveScroll !== false};
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: '${ClassName}' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: '${ClassName}', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || '${ClassName}'; }
}
`;
}

export function layoutDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Layout extends SdspaLayoutDefinition {
  static id = '${key}';
  static version = '1.0.0';
  static view = 'layouts.sdspa.${key}';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = '${key}:v1';
  static assets = [];
  static modules = [];
  static regions = [];
  static security = { sameOrigin: true, allowInlineScripts: false };
}
`;
}

export function regionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const selector = options.selector || `#${key}`;
  return `'use strict';

import { SdspaRegionDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaRegionDefinition {
  static id = '${key}';
  static selector = '${selector}';
  static mode = '${options.mode || 'morph'}';
  static required = ${options.required === true};
  static persistent = ${options.persistent !== false};
  static owner = 'sdspa:region:${key}';
}
`;
}

export function moduleDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Module extends SdspaModuleDefinition {
  static id = '${key}';
  static specifier = '#sdspa-app/modules/${key}';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
`;
}

export function browserModuleTemplate(name) {
  const key = kebab(name);
  return `'use strict';

export async function mount(context = {}) {
  const { root, signal, navigationId, state } = context;
  if (!root) throw new Error('SDSPA page target is unavailable.');
  const controller = new AbortController();
  signal?.addEventListener?.('abort', () => controller.abort(signal.reason), { once: true });
  root.dataset.sdspaPage = '${key}';
  root.dataset.sdspaNavigationId = String(navigationId || '');
  const onClick = (event) => {
    const trigger = event.target?.closest?.('[data-sdspa-action]');
    if (!trigger) return;
    root.dispatchEvent(new CustomEvent('sdspa:page:action', { detail: { action: trigger.dataset.sdspaAction, state }, bubbles: true }));
  };
  root.addEventListener('click', onClick, { signal: controller.signal });
  return () => {
    controller.abort();
    delete root.dataset.sdspaPage;
    delete root.dataset.sdspaNavigationId;
  };
}

export async function unmount(context = {}) {
  context.root?.setAttribute?.('aria-busy', 'true');
}
`;
}

export function assetTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const url = options.url || `/assets/${key}.css`;
  return `'use strict';

import { SdspaAssetDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Asset extends SdspaAssetDefinition {
  static id = '${key}';
  static type = '${options.assetType || 'style'}';
  static url = '${url}';
  static scope = '${options.scope || 'page'}';
  static owner = 'sdspa:page';
  static dependencies = [];
  static required = true;
}
`;
}

export function formTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaFormDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Flow extends SdspaFormDefinition {
  static id = '${key}';
  static method = '${options.method || 'POST'}';
  static action = '${options.action || `/${key}`}';
  static page = '${options.page || key}';
  static intercept = true;
  static multipart = false;
  static variables = {
    query: { type: 'string', required: true, maxBytes: 2048 },
  };
}
`;
}

export function integrationTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const runtime = options.runtime || key.replace(/-sdspa-integration$/, '');
  return `'use strict';

import { SdspaIntegrationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaIntegrationDefinition {
  static id = '${key}';
  static runtime = '${runtime}';
  static owner = '${runtime}';
  static module = '${options.module || `#sdspa-app/integrations/${key}`}';
  static dependencies = [];
  static activate = 'activate';
  static deactivate = 'deactivate';
  static required = false;
  static metadata = { navigationAuthority: false, stateDomains: [] };
}
`;
}

export function integrationBrowserTemplate(name, options = {}) {
  const runtime = options.runtime || kebab(name).replace(/-sdspa-integration$/, '');
  return `'use strict';

export async function activate(context = {}) {
  const runtime = globalThis.RawNode?.${runtime} || globalThis.rawnode?.${runtime} || null;
  if (typeof runtime?.mount === 'function') await runtime.mount(context);
  return async () => { if (typeof runtime?.unmount === 'function') await runtime.unmount(context); };
}

export async function deactivate(context = {}) {
  const runtime = globalThis.RawNode?.${runtime} || globalThis.rawnode?.${runtime} || null;
  if (typeof runtime?.unmount === 'function') await runtime.unmount(context);
}
`;
}

export function storyTemplate(subject, story = 'default', options = {}) {
  return `'use strict';
export default Object.freeze({
  subject: '${kebab(subject)}',
  name: '${kebab(story)}',
  url: '${options.url || `/${kebab(subject)}`}',
  method: 'GET',
  variables: { title: '${pascal(subject)}', content: 'Deterministic SDSPA story.' },
  state: {},
  expected: { status: 200 },
});
`;
}

export function viewTemplate(name, options = {}) {
  const key = kebab(name); const ClassName = pascal(name);
  if (options.markdown) return `---\ntitle: ${ClassName}\nlayout: layouts.sdspa.${options.layout || 'app'}\nmodules:\n  - ${key}\n---\n\n# ${ClassName}\n\nThis page is rendered by RawNode View and navigated by RawNode SDSPA.\n`;
  return `<article class="rn-sdspa-page" data-sdspa-page="${key}">\n  <header class="rn-sdspa-page__header">\n    <h1>{{ title || '${ClassName}' }}</h1>\n  </header>\n  <section class="rn-sdspa-page__content">{{{ content || '' }}}</section>\n</article>\n`;
}

export function layoutViewTemplate(name, options = {}) {
  const key = kebab(name); const ClassName = pascal(name);
  return `<!doctype html>\n<html lang="{{ locale || 'en' }}">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <meta name="rn-sdspa-layout" content="${key}" />\n  <title>{{ title || '${ClassName}' }}</title>\n  @importmap\n  <link rel="stylesheet" href="/assets/css/sdspa/application.css" />\n  <template id="__RAWNODE_SDSPA_HEAD__" data-rn-head>{{{ head || '' }}}</template>\n</head>\n<body>\n  <div id="rn-layout" data-rn-spa-persist data-sdspa-layout="${key}">\n    <nav id="sdspa-navigation" data-rn-spa-persist></nav>\n    <main id="app" data-rn-spa-target>{{{ slot || content || '' }}}</main>\n  </div>\n  <script id="__RAWNODE_SDSPA_CONFIG__" type="application/json">{{{ sdspaConfigJson || '{}' }}}</script>\n  <script type="module" src="/assets/js/rawnode-sdspa.js"></script>\n</body>\n</html>\n`;
}

export function routeTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const route = options.path || `/${key}`;
  return `'use strict';
import ${ClassName} from '#app/Sdspa/Pages/${ClassName}.js';
export default function register${ClassName}SdspaRoute(router) {
  router.get('${route}', ${ClassName}, { sdspa: true, name: '${key}', view: ${ClassName}.view, layout: ${ClassName}.layout, target: ${ClassName}.target, layoutTarget: ${ClassName}.layoutTarget, assets: ${ClassName}.assets, modules: ${ClassName}.modules, regions: ${ClassName}.regions });
}
`;
}

export function policyTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async navigate({ user }) { return Boolean(user); }\n  async view() { return true; }\n}\n`;
}
export function middlewareTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(req, res, next) { return await next(); }\n}\n`;
}
export function listenerTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(event, context = {}) { context.logger?.debug?.('[SDSPA] ${ClassName}', { event: event?.name || null }); }\n}\n`;
}
export function testTemplate(name) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport ${ClassName} from '../../../app/Sdspa/Pages/${ClassName}.js';\n\ntest('${key} SDSPA definition is deterministic', () => {\n  const page = new ${ClassName}();\n  assert.equal(page.id, '${key}');\n  assert.ok(page.view);\n  assert.ok(page.layout);\n});\n`;
}
``````

**Action**: Replace it with:

**Payload**:

``````js
'use strict';
import { kebab, pascal } from '../support/index.js';

export function applicationTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name);
  const preset = options.preset || 'blank';
  const basePath = options.basePath || `/${key}`;
  const shell = options.shell || key;
  return `'use strict';

import { SdspaApplicationDefinition } from '#sdspa';

export default class ${ClassName}Application extends SdspaApplicationDefinition {
  static id = '${key}';
  static basePath = '${basePath}';
  static shell = '${shell}';
  static preset = '${preset}';
}
`;
}

export function pageTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name.replace(/Page$/i, '')) || kebab(name);
  const route = options.path || `/${key}`;
  const view = options.view || `sdspa.pages.${key}`;
  const application = options.application ? `\n  static application = '${options.application}';` : '';
  const moduleId = options.moduleId || key;
  const modules = options.module === true || options.client === true
    ? `\n  static modules = ['${moduleId}'];`
    : '';
  const title = String(options.title || ClassName.replace(/Page$/, '')).replaceAll("'", "\\'");
  const dataMethod = options.data === false ? '' : `\n\n  static async data(context) {\n    context.throwIfAborted();\n    const { request, params, query, user, tenant } = context;\n    return { request, params, query, user, tenant };\n  }`;
  return `'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class ${ClassName} extends SdspaPageDefinition {${application}
  static path = '${route}';
  static view = '${view}';
  static title = '${title}';${modules}${dataMethod}
}
`;
}

export function layoutDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name);
  const view = options.view || `layouts.sdspa.${key}`;
  return `'use strict';

import { SdspaShellDefinition } from '#sdspa';

export default class ${ClassName}Shell extends SdspaShellDefinition {
  static id = '${key}';
  static view = '${view}';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = '${key}:v1';
}
`;
}

export function regionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const selector = options.selector || `#${key}`;
  return `'use strict';

import { SdspaRegionDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaRegionDefinition {
  static id = '${key}';
  static selector = '${selector}';
  static mode = '${options.mode || 'morph'}';
  static required = ${options.required === true};
  static persistent = ${options.persistent !== false};
  static owner = 'sdspa:region:${key}';
}
`;
}

export function moduleDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Module extends SdspaModuleDefinition {
  static id = '${key}';
  static specifier = '#sdspa-app/modules/${key}';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
`;
}

export function browserModuleTemplate(name) {
  const key = kebab(name);
  return `'use strict';

export async function mount(context = {}) {
  const { root, signal, navigationId, state } = context;
  if (!root) throw new Error('SDSPA page target is unavailable.');
  const controller = new AbortController();
  signal?.addEventListener?.('abort', () => controller.abort(signal.reason), { once: true });
  root.dataset.sdspaPage = '${key}';
  root.dataset.sdspaNavigationId = String(navigationId || '');
  const onClick = (event) => {
    const trigger = event.target?.closest?.('[data-sdspa-action]');
    if (!trigger) return;
    root.dispatchEvent(new CustomEvent('sdspa:page:action', { detail: { action: trigger.dataset.sdspaAction, state }, bubbles: true }));
  };
  root.addEventListener('click', onClick, { signal: controller.signal });
  return () => {
    controller.abort();
    delete root.dataset.sdspaPage;
    delete root.dataset.sdspaNavigationId;
  };
}

export async function unmount(context = {}) {
  context.root?.setAttribute?.('aria-busy', 'true');
}
`;
}

export function assetTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const url = options.url || `/assets/${key}.css`;
  return `'use strict';

import { SdspaAssetDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Asset extends SdspaAssetDefinition {
  static id = '${key}';
  static type = '${options.assetType || 'style'}';
  static url = '${url}';
  static scope = '${options.scope || 'page'}';
  static owner = 'sdspa:page';
  static dependencies = [];
  static required = true;
}
`;
}

export function formTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaFormDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Flow extends SdspaFormDefinition {
  static id = '${key}';
  static method = '${options.method || 'POST'}';
  static action = '${options.action || `/${key}`}';
  static page = '${options.page || key}';
  static intercept = true;
  static multipart = false;
  static variables = {
    query: { type: 'string', required: true, maxBytes: 2048 },
  };
}
`;
}

export function integrationTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const runtime = options.runtime || key.replace(/-sdspa-integration$/, '');
  return `'use strict';

import { SdspaIntegrationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaIntegrationDefinition {
  static id = '${key}';
  static runtime = '${runtime}';
  static owner = '${runtime}';
  static module = '${options.module || `#sdspa-app/integrations/${key}`}';
  static dependencies = [];
  static activate = 'activate';
  static deactivate = 'deactivate';
  static required = false;
  static metadata = { navigationAuthority: false, stateDomains: [] };
}
`;
}

export function integrationBrowserTemplate(name, options = {}) {
  const runtime = options.runtime || kebab(name).replace(/-sdspa-integration$/, '');
  return `'use strict';

export async function activate(context = {}) {
  const runtime = globalThis.RawNode?.${runtime} || globalThis.rawnode?.${runtime} || null;
  if (typeof runtime?.mount === 'function') await runtime.mount(context);
  return async () => { if (typeof runtime?.unmount === 'function') await runtime.unmount(context); };
}

export async function deactivate(context = {}) {
  const runtime = globalThis.RawNode?.${runtime} || globalThis.rawnode?.${runtime} || null;
  if (typeof runtime?.unmount === 'function') await runtime.unmount(context);
}
`;
}

export function storyTemplate(subject, story = 'default', options = {}) {
  return `'use strict';
export default Object.freeze({
  subject: '${kebab(subject)}',
  name: '${kebab(story)}',
  url: '${options.url || `/${kebab(subject)}`}',
  method: 'GET',
  variables: { title: '${pascal(subject)}', content: 'Deterministic SDSPA story.' },
  state: {},
  expected: { status: 200 },
});
`;
}

export function viewTemplate(name, options = {}) {
  const key = kebab(name); const ClassName = pascal(name);
  if (options.markdown) return `---\ntitle: ${ClassName}\n---\n\n# ${ClassName}\n\nThis page is rendered by RawNode View and navigated by RawNode SDSPA.\n`;
  return `<article class="rn-sdspa-page" data-sdspa-page="${key}">\n  <header class="rn-sdspa-page__header">\n    <h1>{{ title || '${ClassName}' }}</h1>\n  </header>\n  <section class="rn-sdspa-page__content">{{{ content || '' }}}</section>\n</article>\n`;
}

export function layoutViewTemplate(name, options = {}) {
  const key = kebab(name);
  const ClassName = pascal(name);
  return `<!doctype html>\n<html\n  lang="{{ locale || 'en' }}"\n  data-rn-sdspa="enabled"\n  data-rn-sdspa-target="#app"\n  data-rn-sdspa-layout-target="#rn-layout">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>{{ title || '${ClassName}' }}</title>\n  @importmap\n  @yield('head')\n</head>\n<body>\n  <div\n    id="rn-layout"\n    data-rn-layout="layouts.sdspa.${key}"\n    data-rn-layout-version="1"\n    data-rn-layout-key="${key}:v1"\n    data-rn-sdspa-shell>\n    <nav id="sdspa-navigation" data-rn-sdspa-region="navigation">\n      @yield('navigation')\n    </nav>\n\n    <main\n      id="app"\n      data-rn-sdspa-target\n      data-rn-sdspa-region="content"\n      tabindex="-1">\n      @yield('content')\n      {!! slot || $slot || '' !!}\n    </main>\n  </div>\n</body>\n</html>\n`;
}

export function routeTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name.replace(/Page$/i, '')) || kebab(name);
  const route = options.path || `/${key}`;
  return `'use strict';

import ${ClassName} from '#app/Sdspa/Pages/${ClassName}.js';

export default function register${ClassName}SdspaRoute(router) {
  return router
    .sdspa('${route}', ${ClassName})
    .name('${options.routeName || key}');
}
`;
}

export function policyTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async navigate({ user }) { return Boolean(user); }\n  async view() { return true; }\n}\n`;
}
export function middlewareTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(req, res, next) { return await next(); }\n}\n`;
}
export function listenerTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(event, context = {}) { context.logger?.debug?.('[SDSPA] ${ClassName}', { event: event?.name || null }); }\n}\n`;
}
export function testTemplate(name) {
  const ClassName = pascal(name);
  const key = kebab(name.replace(/Page$/i, '')) || kebab(name);
  return `'use strict';\n\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { SdspaPageDefinition } from '#sdspa';\nimport ${ClassName} from '../../../app/Sdspa/Pages/${ClassName}.js';\n\ntest('${key} SDSPA page declares only page-specific differences', () => {\n  const page = SdspaPageDefinition.from(${ClassName});\n  assert.equal(page.path, ${ClassName}.path);\n  assert.equal(page.view, ${ClassName}.view);\n  assert.equal(Object.hasOwn(page.declared, 'layout'), false);\n  assert.equal(Object.hasOwn(page.declared, 'target'), false);\n  assert.equal(Object.hasOwn(page.declared, 'layoutTarget'), false);\n});\n`;
}

``````

## types/application.d.ts

**File**: `types/application.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````ts
export type MaybePromise<T> = T | Promise<T>;
export type SdspaAuthorizer = string | boolean | ((context: SdspaPageContext) => MaybePromise<boolean | {
  allowed?: boolean;
  ok?: boolean;
  message?: string;
  code?: string;
  status?: number;
}>);
export type SdspaDataProvider<T extends Record<string, unknown> = Record<string, unknown>> =
  T | ((context: SdspaPageContext) => MaybePromise<T>);

export interface SdspaPageContext {
  readonly app: unknown;
  readonly config: unknown;
  readonly request: unknown;
  readonly response: unknown;
  readonly req: unknown;
  readonly res: unknown;
  readonly route: unknown;
  readonly routeName: string | null;
  readonly path: string;
  readonly currentPath: string;
  readonly url: string;
  readonly method: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly query: Readonly<Record<string, string>>;
  readonly auth: unknown;
  readonly user: unknown;
  readonly tenant: unknown;
  readonly session: unknown;
  readonly locale: unknown;
  readonly signal: AbortSignal | null;
  readonly requestId: string | null;
  readonly traceId: string | null;
  readonly isInitialRequest: boolean;
  readonly isSdspaNavigation: boolean;
  readonly application: SdspaApplicationDefinition | null;
  readonly shell: SdspaShellDefinition | null;
  readonly layout: SdspaShellDefinition | null;
  readonly page: SdspaPageDefinition | null;
  readonly data: Readonly<Record<string, unknown>>;
  resolve<T = unknown>(key: string, fallback?: T | null): T | null;
  routeIs(...patterns: Array<string | RegExp | Array<string | RegExp>>): boolean;
  urlFor(name: string, params?: Record<string, unknown>, query?: Record<string, unknown> | null): string;
  throwIfAborted(message?: string): this;
  inspect(): Readonly<Record<string, unknown>>;
}

export interface SdspaApplicationInput {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  enabled?: boolean;
  basePath?: string;
  namespace?: string;
  viewRoot?: string;
  routeNamePrefix?: string;
  shell?: string;
  middleware?: string[];
  defaults?: Record<string, unknown>;
  data?: SdspaDataProvider;
  layoutData?: SdspaDataProvider;
  menu?: unknown | ((context: SdspaPageContext) => MaybePromise<unknown>);
  authorize?: SdspaAuthorizer;
  security?: Record<string, unknown>;
  discovery?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface SdspaShellInput {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  enabled?: boolean;
  view?: string;
  target?: string;
  pageTarget?: string;
  compatibilityKey?: string | null;
  key?: string | null;
  buildId?: string | null;
  importMapBuildId?: string | null;
  importMapHash?: string | null;
  assets?: unknown[];
  modules?: unknown[];
  regions?: unknown[];
  defaults?: Record<string, unknown>;
  layoutData?: SdspaDataProvider;
  data?: SdspaDataProvider;
  menu?: unknown | ((context: SdspaPageContext) => MaybePromise<unknown>);
  security?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface SdspaPageInput {
  id?: string;
  name?: string;
  version?: string;
  application?: string;
  path?: string;
  methods?: string[];
  routeName?: string | null;
  view?: string;
  shell?: string | null;
  layout?: string | null | false;
  title?: string | ((context: SdspaPageContext) => MaybePromise<string | null>);
  description?: string;
  data?: SdspaDataProvider;
  layoutData?: SdspaDataProvider;
  props?: SdspaDataProvider;
  authorize?: SdspaAuthorizer;
  middleware?: string[];
  assets?: unknown[];
  modules?: unknown[];
  pageModules?: unknown[];
  regions?: unknown[];
  cache?: Record<string, unknown>;
  prefetch?: Record<string, unknown>;
  hydration?: Record<string, unknown>;
  transition?: string | Record<string, unknown>;
  focus?: Record<string, unknown>;
  scroll?: Record<string, unknown>;
  security?: Record<string, unknown>;
  morph?: boolean;
  preserveScroll?: boolean;
  titleStrategy?: 'server' | 'client' | 'preserve';
  autoRoute?: boolean;
  metadata?: Record<string, unknown>;
}

export class SdspaApplicationDefinition {
  static readonly kind: 'application';
  constructor(source?: SdspaApplicationInput, Target?: Function | null);
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly basePath: string;
  readonly shell: string | null;
  readonly routeNamePrefix: string;
  readonly viewRoot: string;
  readonly data: SdspaApplicationInput['data'];
  readonly layoutData: SdspaApplicationInput['layoutData'];
  readonly menu: SdspaApplicationInput['menu'];
  readonly authorize: SdspaAuthorizer | null;
  toJSON(options?: { fingerprint?: boolean; declared?: boolean }): Record<string, unknown>;
  toManifest(): Record<string, unknown>;
  static from(value?: SdspaApplicationInput | typeof SdspaApplicationDefinition): SdspaApplicationDefinition;
}

export class SdspaShellDefinition {
  static readonly kind: 'layout';
  constructor(source?: SdspaShellInput, Target?: Function | null);
  readonly id: string;
  readonly view: string;
  readonly target: string;
  readonly pageTarget: string;
  readonly compatibilityKey: string | null;
  readonly buildId: string | null;
  readonly layoutData: SdspaShellInput['layoutData'];
  toJSON(options?: { fingerprint?: boolean; declared?: boolean }): Record<string, unknown>;
  toManifest(): Record<string, unknown>;
  static from(value?: SdspaShellInput | typeof SdspaShellDefinition): SdspaShellDefinition;
}

export { SdspaShellDefinition as SdspaLayoutDefinition };

export class SdspaPageDefinition {
  static readonly kind: 'page';
  constructor(source?: SdspaPageInput, Target?: Function | null);
  readonly id: string;
  readonly application: string | null;
  readonly path: string;
  readonly routeName: string | null;
  readonly view: string;
  readonly title: SdspaPageInput['title'];
  readonly data: SdspaPageInput['data'];
  readonly layoutData: SdspaPageInput['layoutData'];
  readonly authorize: SdspaAuthorizer | null;
  readonly autoRoute: boolean;
  resolveData(context: SdspaPageContext): Promise<Record<string, unknown>>;
  resolveLayoutData(context: SdspaPageContext): Promise<Record<string, unknown>>;
  resolveTitle(context: SdspaPageContext): Promise<string | null>;
  toJSON(options?: { fingerprint?: boolean; declared?: boolean }): Record<string, unknown>;
  toManifest(): Record<string, unknown>;
  static from(value?: SdspaPageInput | typeof SdspaPageDefinition): SdspaPageDefinition;
}

export interface SdspaEffectiveDescriptor {
  readonly application: SdspaApplicationDefinition;
  readonly shell: SdspaShellDefinition;
  readonly page: SdspaPageDefinition;
  readonly context: SdspaPageContext;
  readonly options: Readonly<Record<string, unknown>>;
  readonly origins: Readonly<Record<string, { source: string; action: string; value: unknown }>>;
  readonly layers: ReadonlyArray<{ name: string; precedence: number }>;
  readonly fingerprint: string;
  origin(path: string): { source: string; action: string; value: unknown } | null;
  explain(path?: string | null): Readonly<Record<string, unknown>>;
  toJSON(options?: { context?: boolean; origins?: boolean }): Readonly<Record<string, unknown>>;
}

export class SdspaExperienceManager {
  registerApplication(value: SdspaApplicationInput | typeof SdspaApplicationDefinition, options?: Record<string, unknown>): SdspaApplicationDefinition;
  registerShell(value: SdspaShellInput | typeof SdspaShellDefinition, options?: Record<string, unknown>): SdspaShellDefinition;
  registerPage(value: SdspaPageInput | typeof SdspaPageDefinition, options?: Record<string, unknown>): SdspaPageDefinition;
  boot(options?: Record<string, unknown>): Promise<this>;
  prepareRoute(input?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  prepareDocument(input?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  prepareView(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
  explain(input?: string | Record<string, unknown>): Promise<Record<string, unknown>>;
  compileManifest(options?: { path?: string; write?: boolean }): Promise<{ file: string; manifest: Record<string, unknown> }>;
  snapshot(): Readonly<Record<string, unknown>>;
}

export const SDSPA_CLEAR: unique symbol;
export function clearSdspa(): Readonly<{ __rawnodeSdspaClear: true }>;
export function defineSdspaApplication(value?: SdspaApplicationInput | typeof SdspaApplicationDefinition): SdspaApplicationDefinition;
export function defineSdspaShell(value?: SdspaShellInput | typeof SdspaShellDefinition): SdspaShellDefinition;
export function defineSdspaPage(value?: SdspaPageInput | typeof SdspaPageDefinition): SdspaPageDefinition;
export const defineApplication: typeof defineSdspaApplication;
export const defineShell: typeof defineSdspaShell;
export const defineLayout: typeof defineSdspaShell;
export const definePage: typeof defineSdspaPage;
``````

## types/index.d.ts

**File**: `types/index.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````ts
export * from './application.js';
export * from './router.js';
``````

## types/router.d.ts

**File**: `types/router.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````ts
import type { SdspaAuthorizer, SdspaPageDefinition } from './application.d.ts';

export interface SdspaRouteOptions extends Record<string, unknown> {
  application?: string;
  shell?: string;
  pageId?: string;
  title?: unknown;
  description?: string;
  props?: unknown;
  layoutData?: unknown;
  authorize?: SdspaAuthorizer;
  assets?: unknown[];
  modules?: unknown[];
  regions?: unknown[];
}

export interface SdspaFluentRouter {
  sdspa(path: string, source: string | typeof SdspaPageDefinition, options?: SdspaRouteOptions): this;
  spa(path: string, source: string | typeof SdspaPageDefinition, options?: SdspaRouteOptions): this;
  liveSpa(path: string, component: Function, options?: SdspaRouteOptions): this;
  sdspaGroup(application: string | Record<string, unknown>, options: Record<string, unknown> | ((router: this) => void), callback?: (router: this) => void): this;
  sdspaOptions(options?: SdspaRouteOptions): this;
  application(id: string): this;
  shell(id: string): this;
  title(value: unknown): this;
  description(value: string): this;
  data(value: unknown): this;
  authorize(value: SdspaAuthorizer): this;
  layout(value: string | false): this;
  transition(value: string | Record<string, unknown>): this;
  cache(value?: boolean | Record<string, unknown>): this;
  prefetch(value?: boolean | Record<string, unknown>): this;
  assets(value: unknown[]): this;
  modules(value: unknown[]): this;
  regions(value: unknown[]): this;
  name(value: string): this;
}
``````

## types/sdspa-application.d.ts

**File**: `types/sdspa-application.d.ts`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````ts
/** @deprecated Import from the package types root. */
export * from './application.js';
``````

