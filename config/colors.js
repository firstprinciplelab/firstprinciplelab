'use strict';

// config/colors.js

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const result = Math.trunc(number);
  return result >= min && result <= max ? result : fallback;
}

function colorLevel(value) {
  if (value == null) return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized || ['auto', 'detect', 'default', 'inherit'].includes(normalized)) return undefined;
  if (['0', 'off', 'none', 'false', 'no', 'disabled'].includes(normalized)) return 0;
  if (['1', 'basic', 'ansi', '16', 'true', 'yes', 'on'].includes(normalized)) return 1;
  if (['2', '256', 'ansi256', '256color'].includes(normalized)) return 2;
  if (['3', 'truecolor', '24bit', '24-bit', 'full'].includes(normalized)) return 3;
  const number = Number(normalized);
  return Number.isInteger(number) && number >= 0 && number <= 3 ? number : undefined;
}

function csv(name, fallback) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const output = String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
  return output.length ? output : fallback;
}

const profile = process.env.COLORS_PROFILE || (production ? 'safe' : 'compat');
const securityMode = process.env.COLORS_SECURITY_MODE || profile;

export default {
  /**
   * Backward-compatible master switch. The provider keeps the full API alive
   * and maps false to forcedLevel=0 rather than removing services.
   */
  enabled: bool('COLORS_ENABLED', true),

  /** compat preserves historical output; safe is the recommended production profile. */
  profile,

  /** Undefined means capability auto-detection using TTY/CI/NO_COLOR/FORCE_COLOR. */
  forcedLevel: colorLevel(
    process.env.COLORS_FORCE_LEVEL ?? process.env.COLOR_LEVEL ?? process.env.FORCE_COLOR,
  ),

  /** Keep every existing v1 helper, alias, component and callable chain. */
  legacy: bool('COLORS_LEGACY', true),

  /** Intern and compile repeated style pipelines. */
  optimizePipelines: bool('COLORS_OPTIMIZE_PIPELINES', production),

  cache: {
    dynamicStyles: int('COLORS_DYNAMIC_STYLE_CACHE', 256, { min: 0, max: 1_000_000 }),
    parsedColors: int('COLORS_PARSED_COLOR_CACHE', 1024, { min: 0, max: 1_000_000 }),
    compiledStyles: int('COLORS_COMPILED_STYLE_CACHE', 2048, { min: 0, max: 1_000_000 }),
  },

  security: {
    mode: securityMode,
    allowTrustedAnsi: bool('COLORS_ALLOW_TRUSTED_ANSI', true),
    allowRelativeLinks: bool('COLORS_ALLOW_RELATIVE_LINKS', true),
    allowedLinkProtocols: csv('COLORS_LINK_PROTOCOLS', ['http:', 'https:', 'mailto:', 'tel:']),
    maxTextBytes: int('COLORS_MAX_TEXT_BYTES', 8 * 1024 * 1024, { min: 1 }),
    maxUrlBytes: int('COLORS_MAX_URL_BYTES', 16 * 1024, { min: 1 }),
    blockBidiControls: bool('COLORS_BLOCK_BIDI', true),
  },

  metrics: {
    enabled: bool('COLORS_METRICS', true),
    prefix: process.env.COLORS_METRICS_PREFIX || 'rawnode_colors',
    historyLimit: int('COLORS_METRICS_HISTORY', 256, { min: 0, max: 1_000_000 }),
  },

  hooks: {
    errorPolicy: process.env.COLORS_HOOK_ERROR_POLICY || 'isolate',
    maxDepth: int('COLORS_HOOK_MAX_DEPTH', 32, { min: 1, max: 10_000 }),

    // Add application hook listeners here. They are instance-scoped and are
    // removed during provider teardown.
    listeners: {},
  },

  plugins: {
    duplicate: process.env.COLORS_PLUGIN_DUPLICATE || 'reject',

    // Plugin objects/functions or { plugin, options } descriptors.
    // The provider installs this batch transactionally with rollback.
    items: [],
  },

  terminal: {
    highWaterMarkBytes: int('COLORS_TERMINAL_HIGH_WATER_MARK', 4 * 1024 * 1024, { min: 1 }),
    maxPendingItems: int('COLORS_TERMINAL_MAX_ITEMS', 10_000, { min: 1 }),
    overflow: process.env.COLORS_TERMINAL_OVERFLOW || 'coalesce',
    fps: int('COLORS_TERMINAL_FPS', 30, { min: 1, max: 1000 }),
    renderBudgetMs: int('COLORS_RENDER_BUDGET_MS', 6, { min: 1, max: 60_000 }),
    drainTimeoutMs: int('COLORS_DRAIN_TIMEOUT_MS', 30_000, { min: 0 }),
    autoUnref: bool('COLORS_AUTO_UNREF', true),
    manageSignals: bool('COLORS_MANAGE_SIGNALS', false),
  },

  theme: {
    active: process.env.COLORS_THEME || 'default',
  },

  themes: {
    /**
     * Example:
     * brand: {
     *   extends: 'default',
     *   roles: { accent: ['bold', 'magenta'], success: ['bold', 'green'] },
     * }
     */
    definitions: {},
  },

  /** Reusable fluent style aliases: { danger: ['bold', 'red'] }. */
  aliases: {},

  /** Custom target renderers: { markdown: rendererOrFactoryDescriptor }. */
  renderers: {},

  /** Managed data sources: { system: sourceOrFactoryDescriptor }. */
  dataSources: {},

  logger: {
    /** Binds colors.logger.formatter even when automatic installation is off. */
    enabled: bool('COLORS_LOG_FORMATTER', true),
    autoInstall: bool('COLORS_LOG_AUTO_INSTALL', false),
    mode: process.env.COLORS_LOG_MODE || 'auto',
    stream: process.env.COLORS_LOG_STREAM || 'stdout',
    timestamp: bool('COLORS_LOG_TIMESTAMP', true),
    uppercaseLevel: bool('COLORS_LOG_UPPERCASE_LEVEL', true),
    redact: true,
    maxDepth: int('COLORS_LOG_MAX_DEPTH', 8, { min: 1, max: 100 }),
    levelRoles: {},
    inspect: {
      depth: 5,
      breakLength: 120,
      compact: true,
      colors: false,
    },
  },

  provider: {
    eager: bool('COLORS_EAGER', true),
    failFast: bool('COLORS_FAIL_FAST', production),
    strictConfig: bool('COLORS_STRICT_CONFIG', production),
    bootSummary: bool('COLORS_BOOT_SUMMARY', !production),

    // Retains the current globalThis.colors compatibility facade. Existing
    // globals are never overwritten unless explicitly permitted.
    exposeGlobal: bool('COLORS_EXPOSE_GLOBAL', true),
    exposeColorGlobal: bool('COLORS_EXPOSE_COLOR_GLOBAL', false),
    overwriteGlobals: bool('COLORS_OVERWRITE_GLOBALS', false),
    installExtraHelpers: bool('COLORS_APP_HELPERS', true),

    // Command objects and tagged bindings are always available. This controls
    // direct registration into an already-booted console registry.
    registerCommands: bool('COLORS_REGISTER_COMMANDS', true),
    events: bool('COLORS_EVENTS', true),
    forwardHooks: bool('COLORS_FORWARD_HOOKS', true),

    healthCheckOnBoot: bool('COLORS_HEALTH_CHECK_ON_BOOT', true),
    failOnUnhealthy: bool('COLORS_FAIL_ON_UNHEALTHY', production),
    shutdownTimeoutMs: int('COLORS_SHUTDOWN_TIMEOUT_MS', 5000, { min: 0 }),
    warnUnsafeProduction: bool('COLORS_WARN_UNSAFE_PRODUCTION', true),
  },
};