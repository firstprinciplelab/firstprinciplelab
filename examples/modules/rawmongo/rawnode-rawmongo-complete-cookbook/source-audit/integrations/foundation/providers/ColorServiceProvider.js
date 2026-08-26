'use strict';

// src/foundation/providers/ColorServiceProvider.js

import {
  ColorsServiceProvider as NativeColorsServiceProvider,
  ColorsConfiguration,
  ColorsRuntime,
  ColorCapability,
  TerminalProfile,
  TerminalSecurityPolicy,
  TrustedAnsi,
  StyledText,
  ColorsMetrics,
  ColorsHealth,
  HookBus,
  PluginManager,
  ThemeRegistry,
  DataSourceRegistry,
  TerminalSession,
  ColorLogFormatter,
} from '#colors';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const PROFILES = new Set(['compat', 'safe', 'strict']);
const SECURITY_MODES = new Set(['compat', 'safe', 'strict']);
const OVERFLOW_MODES = new Set(['coalesce', 'drop-oldest', 'drop-new', 'error']);
const PLUGIN_DUPLICATE_MODES = new Set(['reject', 'replace', 'reuse']);
const HOOK_ERROR_POLICIES = new Set(['isolate', 'throw']);
const LOG_MODES = new Set(['auto', 'pretty', 'plain', 'json']);

const EXTRA_HOOK_EVENTS = Object.freeze({
  pluginRegistered: 'colors:plugin:registered',
  pluginDisposed: 'colors:plugin:disposed',
  themeDefined: 'colors:theme:defined',
  themeChanged: 'colors:theme:changed',
  themeRemoved: 'colors:theme:removed',
  onError: 'colors:error',
});

const PRIMITIVES = Object.freeze([
  ['ColorsConfiguration', ColorsConfiguration],
  ['ColorsRuntime', ColorsRuntime],
  ['ColorCapability', ColorCapability],
  ['TerminalProfile', TerminalProfile],
  ['TerminalSecurityPolicy', TerminalSecurityPolicy],
  ['TrustedAnsi', TrustedAnsi],
  ['StyledText', StyledText],
  ['ColorsMetrics', ColorsMetrics],
  ['ColorsHealth', ColorsHealth],
  ['HookBus', HookBus],
  ['PluginManager', PluginManager],
  ['ThemeRegistry', ThemeRegistry],
  ['DataSourceRegistry', DataSourceRegistry],
  ['TerminalSession', TerminalSession],
  ['ColorLogFormatter', ColorLogFormatter],
]);

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function asArray(value) {
  if (value == null || value === false) return [];
  return Array.isArray(value) ? value : [value];
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function cloneValue(value, seen = new WeakMap()) {
  if (Array.isArray(value)) {
    if (seen.has(value)) return seen.get(value);
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(cloneValue(item, seen));
    return output;
  }
  if (!isPlainObject(value)) return value;
  if (seen.has(value)) return seen.get(value);

  const output = Object.create(Object.getPrototypeOf(value));
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(item, seen);
  }
  return output;
}

function deepMerge(target, ...sources) {
  const output = isPlainObject(target) ? target : Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) {
        output[key] = deepMerge({ ...output[key] }, value);
      } else if (isPlainObject(value)) {
        output[key] = deepMerge(Object.create(null), value);
      } else {
        output[key] = cloneValue(value);
      }
    }
  }
  return output;
}

function deepGet(object, path, fallback = undefined) {
  if (!object || typeof path !== 'string' || !path) return fallback;
  let cursor = object;
  for (const part of path.split('.')) {
    if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, part)) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function configGet(config, path, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(path);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, path, fallback);
}

function parseBool(value, fallback = undefined) {
  if (value === true || value === false) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value !== 0;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function parseIntInRange(value, fallback, min, max = Number.MAX_SAFE_INTEGER) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  return integer >= min && integer <= max ? integer : fallback;
}

function parseColorLevel(value, fallback = undefined, trueLevel = 3) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value ? trueLevel : 0;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(3, Math.trunc(value)));
  }

  const normalized = String(value).trim().toLowerCase();
  if (!normalized || ['auto', 'detect', 'default', 'inherit'].includes(normalized)) return fallback;
  if (['0', 'off', 'none', 'false', 'no', 'disabled'].includes(normalized)) return 0;
  if (['1', 'basic', 'ansi', '16', 'true', 'yes', 'on'].includes(normalized)) return 1;
  if (['2', '256', 'ansi256', '256color'].includes(normalized)) return 2;
  if (['3', 'truecolor', '24bit', '24-bit', 'full'].includes(normalized)) return 3;

  const number = Number(normalized);
  return Number.isFinite(number) ? Math.max(0, Math.min(3, Math.trunc(number))) : fallback;
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean);
  if (typeof value !== 'string') return fallback;
  const output = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  return output.length ? output : fallback;
}

function envString(name, options = {}) {
  if (!Object.prototype.hasOwnProperty.call(process.env, name)) return undefined;
  const raw = process.env[name];
  if (raw === '' && options.keepEmpty === true) return '';
  const value = String(raw ?? '').trim();
  return value || undefined;
}

function envBool(name) {
  return Object.prototype.hasOwnProperty.call(process.env, name)
    ? parseBool(process.env[name], undefined)
    : undefined;
}

function envInt(name) {
  return Object.prototype.hasOwnProperty.call(process.env, name)
    ? parseIntInRange(process.env[name], undefined, Number.MIN_SAFE_INTEGER)
    : undefined;
}

function envList(name) {
  return Object.prototype.hasOwnProperty.call(process.env, name)
    ? parseList(process.env[name], [])
    : undefined;
}

function normalizeStream(value, fallback = process.stdout) {
  if (value && typeof value.write === 'function') return value;
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'stderr' || normalized === 'error') return process.stderr;
  if (normalized === 'stdout' || normalized === 'output') return process.stdout;
  return fallback;
}

function normalizeChoice(value, allowed, fallback, diagnostics, path, strict) {
  const normalized = String(value ?? fallback).trim().toLowerCase();
  if (allowed.has(normalized)) return normalized;

  const detail = {
    code: 'COLORS_PROVIDER_INVALID_OPTION',
    severity: 'warning',
    path,
    value,
    fallback,
    message: `Invalid RawNode Colors option '${path}=${String(value)}'; using '${fallback}'.`,
  };
  diagnostics.push(detail);

  if (strict) {
    const error = new TypeError(detail.message);
    error.code = detail.code;
    error.details = detail;
    throw error;
  }
  return fallback;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    // Optional host service.
  }
  return fallback;
}

function hasBinding(app, key) {
  try {
    if (typeof app?.container?.has === 'function') return app.container.has(key);
    if (typeof app?.has === 'function') return app.has(key);
  } catch {
    // Ignore optional host APIs.
  }
  return false;
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new TypeError('ColorServiceProvider requires singleton() on the application or container.');
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  return bindSingleton(app, key, () => value);
}

function bindAlias(app, alias, original) {
  for (const target of [app, app?.container]) {
    try {
      if (typeof target?.alias === 'function') {
        target.alias(alias, original);
        return true;
      }
    } catch {
      // Try fallback binding.
    }
  }
  bindSingleton(app, alias, (container) => (
    typeof container?.resolve === 'function' ? container.resolve(original) : safeResolve(app, original)
  ));
  return false;
}

function resolveLogger(app) {
  return safeResolve(app, 'logger', console) || console;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events');
  return events && typeof events.dispatch === 'function' ? events : null;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console[level] || console.log;
  try { fn.call(logger, ...args); }
  catch { try { console.log(...args); } catch {} }
}

function safeError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    details: isPlainObject(error.details) ? cloneValue(error.details) : undefined,
  };
}

async function dispatch(events, name, payload) {
  if (!events) return false;
  try {
    await events.dispatch(name, payload);
    return true;
  } catch {
    return false;
  }
}

async function withTimeout(task, timeoutMs, label) {
  const ms = parseIntInRange(timeoutMs, 0, 0);
  if (!ms) return await task;

  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve(task),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`${label} timed out after ${ms}ms.`);
          error.code = 'COLORS_PROVIDER_TIMEOUT';
          reject(error);
        }, ms);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function streamSnapshot(stream) {
  if (!stream) return null;
  return {
    name: stream === process.stdout ? 'stdout' : stream === process.stderr ? 'stderr' : stream.constructor?.name || 'stream',
    isTTY: stream.isTTY === true,
    columns: Number.isFinite(stream.columns) ? stream.columns : null,
    rows: Number.isFinite(stream.rows) ? stream.rows : null,
  };
}

function extensionName(value, fallback) {
  const plugin = isPlainObject(value) && value.plugin ? value.plugin : value;
  return String(plugin?.name || plugin?.constructor?.pluginName || plugin?.constructor?.name || fallback);
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

export function normalizeColorsProviderSettings(app, providerOptions = {}) {
  const config = safeResolve(app, 'config');
  const merged = deepMerge(
    Object.create(null),
    isPlainObject(configGet(config, 'app.colors', {})) ? configGet(config, 'app.colors', {}) : {},
    isPlainObject(configGet(config, 'console.colors', {})) ? configGet(config, 'console.colors', {}) : {},
    isPlainObject(configGet(config, 'colors', {})) ? configGet(config, 'colors', {}) : {},
    isPlainObject(providerOptions) ? providerOptions : {},
  );

  const environment = String(
    process.env.APP_ENV || process.env.NODE_ENV || configGet(config, 'app.env', 'development') || 'development',
  ).trim().toLowerCase();
  const production = environment === 'production';
  const diagnostics = [];

  const providerInput = isPlainObject(merged.provider) ? merged.provider : {};
  const loggerInput = isPlainObject(merged.logger) ? merged.logger : {};
  const cacheInput = isPlainObject(merged.cache) ? merged.cache : {};
  const securityInput = isPlainObject(merged.security) ? merged.security : {};
  const metricsInput = isPlainObject(merged.metrics) ? merged.metrics : {};
  const hooksInput = isPlainObject(merged.hooks) ? merged.hooks : {};
  const pluginsInput = isPlainObject(merged.plugins) ? merged.plugins : {};
  const terminalInput = isPlainObject(merged.terminal) ? merged.terminal : {};
  const themeInput = isPlainObject(merged.theme) ? merged.theme : {};
  const themesInput = isPlainObject(merged.themes) ? merged.themes : {};
  const extensionsInput = isPlainObject(merged.extensions) ? merged.extensions : {};

  const strictConfig = parseBool(
    firstDefined(providerInput.strictConfig, envBool('COLORS_STRICT_CONFIG')),
    production,
  );
  const enabled = parseBool(firstDefined(merged.enabled, envBool('COLORS_ENABLED')), true);
  const profile = normalizeChoice(
    firstDefined(merged.profile, envString('COLORS_PROFILE'), production ? 'safe' : 'compat'),
    PROFILES,
    production ? 'safe' : 'compat',
    diagnostics,
    'profile',
    strictConfig,
  );

  let forcedLevel = parseColorLevel(
    firstDefined(merged.forcedLevel, merged.forceLevel, merged.level),
    undefined,
    3,
  );
  if (forcedLevel === undefined) {
    forcedLevel = parseColorLevel(
      firstDefined(
        envString('COLORS_FORCE_LEVEL'),
        envString('COLOR_LEVEL'),
        envString('FORCE_COLOR', { keepEmpty: true }),
      ),
      undefined,
      1,
    );
  }
  if (enabled === false) forcedLevel = 0;

  if (Object.prototype.hasOwnProperty.call(merged, 'level')) {
    diagnostics.push({
      code: 'COLORS_PROVIDER_LEGACY_LEVEL',
      severity: 'info',
      message: "'colors.level' remains supported; prefer 'colors.forcedLevel'.",
    });
  }
  if (Object.prototype.hasOwnProperty.call(merged, 'enabled')) {
    diagnostics.push({
      code: 'COLORS_PROVIDER_LEGACY_ENABLED',
      severity: 'info',
      message: "'colors.enabled' remains supported and maps false to forcedLevel=0.",
    });
  }

  const securityMode = normalizeChoice(
    firstDefined(securityInput.mode, envString('COLORS_SECURITY_MODE'), profile),
    SECURITY_MODES,
    profile,
    diagnostics,
    'security.mode',
    strictConfig,
  );
  const overflow = normalizeChoice(
    firstDefined(terminalInput.overflow, envString('COLORS_TERMINAL_OVERFLOW'), 'coalesce'),
    OVERFLOW_MODES,
    'coalesce',
    diagnostics,
    'terminal.overflow',
    strictConfig,
  );
  const duplicate = normalizeChoice(
    firstDefined(pluginsInput.duplicate, envString('COLORS_PLUGIN_DUPLICATE'), 'reject'),
    PLUGIN_DUPLICATE_MODES,
    'reject',
    diagnostics,
    'plugins.duplicate',
    strictConfig,
  );
  const hookErrorPolicy = normalizeChoice(
    firstDefined(hooksInput.errorPolicy, envString('COLORS_HOOK_ERROR_POLICY'), 'isolate'),
    HOOK_ERROR_POLICIES,
    'isolate',
    diagnostics,
    'hooks.errorPolicy',
    strictConfig,
  );
  const logMode = normalizeChoice(
    firstDefined(loggerInput.mode, envString('COLORS_LOG_MODE'), 'auto'),
    LOG_MODES,
    'auto',
    diagnostics,
    'logger.mode',
    strictConfig,
  );

  const stream = normalizeStream(firstDefined(merged.stream, envString('COLORS_STREAM')), process.stdout);
  const runtime = {
    profile,
    stream,
    forcedLevel,
    legacy: parseBool(firstDefined(merged.legacy, envBool('COLORS_LEGACY')), true),
    optimizePipelines: parseBool(
      firstDefined(merged.optimizePipelines, envBool('COLORS_OPTIMIZE_PIPELINES')),
      production,
    ),
    cache: {
      dynamicStyles: parseIntInRange(firstDefined(cacheInput.dynamicStyles, envInt('COLORS_DYNAMIC_STYLE_CACHE')), 256, 0, 1_000_000),
      parsedColors: parseIntInRange(firstDefined(cacheInput.parsedColors, envInt('COLORS_PARSED_COLOR_CACHE')), 1024, 0, 1_000_000),
      compiledStyles: parseIntInRange(firstDefined(cacheInput.compiledStyles, envInt('COLORS_COMPILED_STYLE_CACHE')), 2048, 0, 1_000_000),
    },
    security: {
      mode: securityMode,
      allowTrustedAnsi: parseBool(firstDefined(securityInput.allowTrustedAnsi, envBool('COLORS_ALLOW_TRUSTED_ANSI')), true),
      allowRelativeLinks: parseBool(firstDefined(securityInput.allowRelativeLinks, envBool('COLORS_ALLOW_RELATIVE_LINKS')), true),
      allowedLinkProtocols: parseList(
        firstDefined(securityInput.allowedLinkProtocols, envList('COLORS_LINK_PROTOCOLS')),
        ['http:', 'https:', 'mailto:', 'tel:'],
      ),
      maxTextBytes: parseIntInRange(firstDefined(securityInput.maxTextBytes, envInt('COLORS_MAX_TEXT_BYTES')), 8 * 1024 * 1024, 1),
      maxUrlBytes: parseIntInRange(firstDefined(securityInput.maxUrlBytes, envInt('COLORS_MAX_URL_BYTES')), 16 * 1024, 1),
      blockBidiControls: parseBool(firstDefined(securityInput.blockBidiControls, envBool('COLORS_BLOCK_BIDI')), true),
    },
    metrics: {
      enabled: parseBool(firstDefined(metricsInput.enabled, envBool('COLORS_METRICS')), true),
      prefix: String(firstDefined(metricsInput.prefix, envString('COLORS_METRICS_PREFIX'), 'rawnode_colors')),
      historyLimit: parseIntInRange(firstDefined(metricsInput.historyLimit, envInt('COLORS_METRICS_HISTORY')), 256, 0, 1_000_000),
    },
    hooks: {
      errorPolicy: hookErrorPolicy,
      maxDepth: parseIntInRange(firstDefined(hooksInput.maxDepth, envInt('COLORS_HOOK_MAX_DEPTH')), 32, 1, 10_000),
    },
    plugins: { duplicate },
    terminal: {
      highWaterMarkBytes: parseIntInRange(
        firstDefined(terminalInput.highWaterMarkBytes, envInt('COLORS_TERMINAL_HIGH_WATER_MARK')),
        4 * 1024 * 1024,
        1,
      ),
      maxPendingItems: parseIntInRange(firstDefined(terminalInput.maxPendingItems, envInt('COLORS_TERMINAL_MAX_ITEMS')), 10_000, 1),
      overflow,
      fps: parseIntInRange(firstDefined(terminalInput.fps, envInt('COLORS_TERMINAL_FPS')), 30, 1, 1000),
      renderBudgetMs: parseIntInRange(firstDefined(terminalInput.renderBudgetMs, envInt('COLORS_RENDER_BUDGET_MS')), 6, 1, 60_000),
      drainTimeoutMs: parseIntInRange(firstDefined(terminalInput.drainTimeoutMs, envInt('COLORS_DRAIN_TIMEOUT_MS')), 30_000, 0),
      autoUnref: parseBool(firstDefined(terminalInput.autoUnref, envBool('COLORS_AUTO_UNREF')), true),
      manageSignals: parseBool(firstDefined(terminalInput.manageSignals, envBool('COLORS_MANAGE_SIGNALS')), false),
    },
    theme: {
      active: String(firstDefined(themeInput.active, themesInput.active, envString('COLORS_THEME'), 'default')),
    },
  };

  const provider = {
    eager: parseBool(firstDefined(providerInput.eager, envBool('COLORS_EAGER')), true),
    failFast: parseBool(firstDefined(providerInput.failFast, envBool('COLORS_FAIL_FAST')), production),
    strictConfig,
    bootSummary: parseBool(firstDefined(providerInput.bootSummary, envBool('COLORS_BOOT_SUMMARY')), false),
    exposeGlobal: parseBool(firstDefined(providerInput.exposeGlobal, envBool('COLORS_EXPOSE_GLOBAL')), true),
    exposeColorGlobal: parseBool(firstDefined(providerInput.exposeColorGlobal, envBool('COLORS_EXPOSE_COLOR_GLOBAL')), false),
    overwriteGlobals: parseBool(firstDefined(providerInput.overwriteGlobals, envBool('COLORS_OVERWRITE_GLOBALS')), false),
    installExtraHelpers: parseBool(
      firstDefined(providerInput.installExtraHelpers, providerInput.installAppHelpers, envBool('COLORS_APP_HELPERS')),
      true,
    ),
    events: parseBool(firstDefined(providerInput.events, envBool('COLORS_EVENTS')), true),
    forwardHooks: parseBool(firstDefined(providerInput.forwardHooks, envBool('COLORS_FORWARD_HOOKS')), true),
    healthCheckOnBoot: parseBool(firstDefined(providerInput.healthCheckOnBoot, envBool('COLORS_HEALTH_CHECK_ON_BOOT')), true),
    failOnUnhealthy: parseBool(firstDefined(providerInput.failOnUnhealthy, envBool('COLORS_FAIL_ON_UNHEALTHY')), production),
    registerCommands: parseBool(
      firstDefined(providerInput.registerCommands, envBool('COLORS_REGISTER_COMMANDS')),
      true,
    ),
    shutdownTimeoutMs: parseIntInRange(firstDefined(providerInput.shutdownTimeoutMs, envInt('COLORS_SHUTDOWN_TIMEOUT_MS')), 5000, 0),
    warnUnsafeProduction: parseBool(
      firstDefined(providerInput.warnUnsafeProduction, envBool('COLORS_WARN_UNSAFE_PRODUCTION')),
      true,
    ),
  };

  const logger = {
    enabled: parseBool(firstDefined(loggerInput.enabled, envBool('COLORS_LOG_FORMATTER')), true),
    autoInstall: parseBool(firstDefined(loggerInput.autoInstall, envBool('COLORS_LOG_AUTO_INSTALL')), false),
    mode: logMode,
    stream: normalizeStream(firstDefined(loggerInput.stream, envString('COLORS_LOG_STREAM')), stream),
    timestamp: parseBool(firstDefined(loggerInput.timestamp, envBool('COLORS_LOG_TIMESTAMP')), true),
    uppercaseLevel: parseBool(firstDefined(loggerInput.uppercaseLevel, envBool('COLORS_LOG_UPPERCASE_LEVEL')), true),
    redact: firstDefined(loggerInput.redact, true),
    maxDepth: parseIntInRange(firstDefined(loggerInput.maxDepth, envInt('COLORS_LOG_MAX_DEPTH')), 8, 1, 100),
    levelRoles: isPlainObject(loggerInput.levelRoles) ? cloneValue(loggerInput.levelRoles) : {},
    inspect: isPlainObject(loggerInput.inspect) ? cloneValue(loggerInput.inspect) : {},
  };

  const extensions = {
    themes: deepMerge(
      Object.create(null),
      isPlainObject(themesInput.definitions) ? themesInput.definitions : {},
      isPlainObject(extensionsInput.themes) ? extensionsInput.themes : {},
    ),
    aliases: deepMerge(
      Object.create(null),
      isPlainObject(merged.aliases) ? merged.aliases : {},
      isPlainObject(extensionsInput.aliases) ? extensionsInput.aliases : {},
    ),
    plugins: [...asArray(pluginsInput.items), ...asArray(extensionsInput.plugins)].filter(Boolean),
    hooks: deepMerge(
      Object.create(null),
      isPlainObject(hooksInput.listeners) ? hooksInput.listeners : {},
      isPlainObject(extensionsInput.hooks) ? extensionsInput.hooks : {},
    ),
    renderers: deepMerge(
      Object.create(null),
      isPlainObject(merged.renderers) ? merged.renderers : {},
      isPlainObject(extensionsInput.renderers) ? extensionsInput.renderers : {},
    ),
    dataSources: deepMerge(
      Object.create(null),
      isPlainObject(merged.dataSources) ? merged.dataSources : {},
      isPlainObject(extensionsInput.dataSources) ? extensionsInput.dataSources : {},
    ),
  };

  if (production && provider.warnUnsafeProduction) {
    if (profile === 'compat') diagnostics.push({
      code: 'COLORS_PROVIDER_PRODUCTION_COMPAT_PROFILE',
      severity: 'warning',
      message: "Production is using the 'compat' profile; prefer 'safe' unless exact legacy escape behavior is required.",
    });
    if (securityMode === 'compat') diagnostics.push({
      code: 'COLORS_PROVIDER_PRODUCTION_COMPAT_SECURITY',
      severity: 'warning',
      message: "Production terminal security is in 'compat' mode; prefer 'safe' or 'strict'.",
    });
  }

  // Native validation catches every bounded runtime option at deterministic boot time.
  try {
    // eslint-disable-next-line no-new
    new ColorsConfiguration(runtime);
  } catch (error) {
    error.message = `[ColorServiceProvider] ${error.message}`;
    throw error;
  }

  return Object.freeze({
    enabled,
    environment,
    production,
    runtime,
    provider,
    logger,
    extensions,
    diagnostics,
  });
}

function publicSettings(settings) {
  return Object.freeze({
    enabled: settings.enabled,
    environment: settings.environment,
    production: settings.production,
    runtime: Object.freeze({ ...cloneValue(settings.runtime), stream: streamSnapshot(settings.runtime.stream) }),
    provider: Object.freeze({ ...settings.provider }),
    logger: Object.freeze({
      ...settings.logger,
      stream: streamSnapshot(settings.logger.stream),
      redact: settings.logger.redact === false ? false : true,
    }),
    extensions: Object.freeze({
      themes: Object.keys(settings.extensions.themes),
      aliases: Object.keys(settings.extensions.aliases),
      plugins: settings.extensions.plugins.map((entry, index) => extensionName(entry, `plugin-${index + 1}`)),
      hooks: Object.keys(settings.extensions.hooks),
      renderers: Object.keys(settings.extensions.renderers),
      dataSources: Object.keys(settings.extensions.dataSources),
    }),
    diagnostics: Object.freeze(settings.diagnostics.map((entry) => Object.freeze({ ...entry }))),
  });
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Framework-specific bridge over rawnode-colors' native ColorsServiceProvider.
 * The native provider remains the single owner of core bindings, command
 * objects, app helpers, event readiness and runtime disposal. This subclass
 * adds RawNode MVC compatibility, enterprise configuration, observability,
 * extensions, logger formatting and exact host/global restoration.
 */
export class ColorServiceProvider extends NativeColorsServiceProvider {
  static dependencies = ['app'];
  static priority = 1;
  static deferred = false;

  constructor(app, options = {}) {
    super(app, {});
    this.providerOptions = isPlainObject(options) ? options : {};
    this._settings = null;
    this._state = 'created';
    this._error = null;
    this._readyAt = null;
    this._restore = [];
    this._children = new Set();
    this._stderrColors = null;
    this._streamLevels = new WeakMap();
    this._defaultFormatter = null;
    this._loggerInstallation = null;
    this._commandRegistry = null;
    this._extensionsInstalled = false;
    this._extraEventsInstalled = false;
    this._extensionDisposers = [];
  }

  register() {
    this._settings = normalizeColorsProviderSettings(this.app, this.providerOptions);
    this.options = this._settings.runtime;
    this._state = 'registered';

    // Canonical bindings, six commands, command tags and app helpers come from
    // the colors module itself.
    super.register();

    bindInstance(this.app, 'colors.provider', this);
    bindInstance(this.app, 'colors.settings', publicSettings(this._settings));
    bindInstance(this.app, 'colors.enabled', this._settings.enabled);

    bindAlias(this.app, 'color', 'colors');
    bindAlias(this.app, 'Colors', 'colors');

    bindSingleton(this.app, 'colors.config', () => this._colorsInstance().runtime.config);
    bindSingleton(this.app, 'colors.hooks', () => this._colorsInstance().runtime.hooks);
    bindSingleton(this.app, 'colors.dataSources', () => this._colorsInstance().runtime.dataSources);
    bindSingleton(this.app, 'colors.stdout', () => this._colorsInstance());
    bindSingleton(this.app, 'colors.stderr', () => this._stderr());
    bindSingleton(this.app, 'colors.factory', () => (overrides = {}, options = {}) => this._createManaged(overrides, options));
    bindSingleton(this.app, 'colors.for', () => (stream, overrides = {}, options = {}) => (
      this._createManaged({ ...(isPlainObject(overrides) ? overrides : {}), stream }, options)
    ));

    bindSingleton(this.app, 'colors.health', () => () => this.health());
    bindSingleton(this.app, 'colors.snapshot', () => () => this.snapshot());
    bindSingleton(this.app, 'colors.doctor', () => () => this.doctor());
    bindSingleton(this.app, 'colors.prometheus', () => (options = {}) => this._colorsInstance().prometheus(options));
    bindSingleton(this.app, 'colors.capabilities', () => (stream = undefined) => this._colorsInstance().capabilities(stream));

    bindSingleton(this.app, 'colors.logger.formatter', () => this._formatter());
    bindSingleton(this.app, 'colors.logger.format', () => this._formatter().format.bind(this._formatter()));
    bindSingleton(this.app, 'colors.logger.install', () => (logger, options = {}) => this._installLoggerFormatter(logger, options));

    for (const [name, value] of PRIMITIVES) {
      if (!hasBinding(this.app, name)) bindInstance(this.app, name, value);
      bindInstance(this.app, `colors.primitives.${name}`, value);
    }

    if (this._settings.provider.installExtraHelpers) this._installExtraHelpers();
    if (this._settings.provider.exposeGlobal) this._installGlobal('colors');
    if (this._settings.provider.exposeColorGlobal) this._installGlobal('color');

    return this;
  }

  async init() {
    const settings = this._requireSettings();
    const logger = resolveLogger(this.app);
    const events = settings.provider.events ? resolveEvents(this.app) : null;

    this._state = 'initializing';
    await dispatch(events, 'colors:provider:initializing', {
      enabled: settings.enabled,
      profile: settings.runtime.profile,
    });

    try {
      const colors = this._colorsInstance();
      this._attachCompatibilityHelpers(colors);
      this._installExtraEventForwarding(colors, events);

      if (settings.provider.eager) await this._installExtensions(colors);

      this._state = settings.provider.eager ? 'initialized' : 'registered';
      return this;
    } catch (error) {
      this._state = 'failed';
      this._error = error;
      log(logger, 'error', '[ColorServiceProvider] Initialization failed:', error);
      await dispatch(events, 'colors:provider:failed', { phase: 'init', error: safeError(error) });
      if (settings.provider.failFast) throw error;
      return this;
    }
  }

  async boot() {
    const settings = this._requireSettings();
    const logger = resolveLogger(this.app);
    const events = settings.provider.events ? resolveEvents(this.app) : null;

    this._state = 'booting';
    await dispatch(events, 'colors:provider:booting', {
      enabled: settings.enabled,
      profile: settings.runtime.profile,
      forcedLevel: settings.runtime.forcedLevel ?? null,
    });

    try {
      const colors = this._colorsInstance();
      if (!settings.provider.eager) await this._installExtensions(colors);

      // Native boot performs command registration and standard colors:ready events.
      await super.boot();

      if (settings.logger.enabled && settings.logger.autoInstall) {
        this._loggerInstallation = this._installLoggerFormatter(logger);
        if (!this._loggerInstallation.installed) {
          colors.runtime.metrics.increment?.('provider_logger_install_skipped_total', 1, {
            reason: this._loggerInstallation.reason || 'unknown',
          });
        }
      }

      const health = settings.provider.healthCheckOnBoot ? this.health() : null;
      if (health && !health.ok && settings.provider.failOnUnhealthy) {
        const error = new Error(`RawNode Colors boot health is '${health.status}'.`);
        error.code = 'COLORS_PROVIDER_UNHEALTHY';
        error.health = health;
        throw error;
      }

      this._state = 'ready';
      this._readyAt = Date.now();

      const payload = {
        enabled: settings.enabled,
        profile: settings.runtime.profile,
        capabilities: colors.capabilities(),
        activeTheme: colors.runtime.themes.active,
        themes: colors.runtime.themes.list(),
        plugins: colors.runtime.plugins.list(),
        health,
      };
      await dispatch(events, 'colors:provider:ready', payload);
      if (!settings.enabled) {
        await dispatch(events, 'colors:provider:disabled', {
          reason: 'COLORS_ENABLED=false',
          profile: settings.runtime.profile,
        });
      }

      if (settings.provider.bootSummary) {
        // log(
        //   logger,
        //   health?.ok === false ? 'warn' : 'info',
        //   `[ColorServiceProvider] Ready (profile=${settings.runtime.profile}, ` +
        //     `level=${payload.capabilities?.level ?? settings.runtime.forcedLevel ?? 'auto'}, ` +
        //     `security=${settings.runtime.security.mode}, theme=${payload.activeTheme || 'default'}, ` +
        //     `legacy=${settings.runtime.legacy}, health=${health?.status || 'not-checked'}).`,
        // );
      }
    } catch (error) {
      this._state = 'failed';
      this._error = error;
      try { this._colors?.runtime?.metrics?.recordError?.(error, 'provider.boot'); } catch {}
      log(logger, 'error', '[ColorServiceProvider] Boot failed:', error);
      await dispatch(events, 'colors:provider:failed', {
        phase: 'boot',
        error: safeError(error),
        health: (() => { try { return this.health(); } catch { return null; } })(),
      });
      if (settings.provider.failFast) throw error;
    }

    return this;
  }

  async teardown() {
    const settings = this._settings;
    if (!settings) return;

    const logger = resolveLogger(this.app);
    const events = settings.provider.events ? resolveEvents(this.app) : null;
    this._state = 'tearing-down';

    await dispatch(events, 'colors:provider:tearing-down', {
      activeTheme: (() => { try { return this._colors?.runtime?.themes?.active || null; } catch { return null; } })(),
    });

    if (this._loggerInstallation?.installed) {
      try { this._loggerInstallation.restore(); } catch {}
    }
    this._loggerInstallation = null;

    this._unregisterCommands();

    const childErrors = [];
    for (const dispose of this._extensionDisposers.splice(0).reverse()) {
      try { await dispose(); }
      catch (error) { childErrors.push(error); }
    }
    for (const child of Array.from(this._children).reverse()) {
      try { await child.dispose?.(); }
      catch (error) { childErrors.push(error); }
    }
    this._children.clear();
    this._stderrColors = null;

    let teardownError = null;
    try {
      await withTimeout(super.teardown(), settings.provider.shutdownTimeoutMs, 'RawNode Colors shutdown');
    } catch (error) {
      teardownError = error;
      log(logger, 'warn', '[ColorServiceProvider] Shutdown failed:', error?.message || error);
      await dispatch(events, 'colors:provider:teardown-failed', { error: safeError(error) });
    } finally {
      for (const restore of this._restore.splice(0).reverse()) {
        try { restore(); } catch {}
      }
      this._defaultFormatter = null;
      this._extensionsInstalled = false;
      this._extraEventsInstalled = false;
      this._state = 'closed';
    }

    await dispatch(events, 'colors:provider:stopped', {
      childErrors: childErrors.map(safeError),
      error: safeError(teardownError),
    });

    if ((teardownError || childErrors.length) && settings.provider.failFast) {
      throw new AggregateError(
        [teardownError, ...childErrors].filter(Boolean),
        'RawNode Colors provider shutdown failed.',
      );
    }
  }

  async close() {
    return this.teardown();
  }

  health() {
    const colors = this._colorsInstance();
    const core = colors.health();
    const issues = [...(core.issues || [])];

    if (this._state === 'failed') {
      issues.push({
        code: 'COLORS_PROVIDER_FAILED',
        severity: 'error',
        message: this._error?.message || 'Provider initialization failed.',
      });
    }
    for (const diagnostic of this._settings?.diagnostics || []) {
      if (diagnostic.severity === 'warning') issues.push({ ...diagnostic });
    }

    const errors = issues.filter((issue) => issue.severity === 'error').length;
    const warnings = issues.filter((issue) => issue.severity === 'warning').length;
    return {
      ...core,
      ok: core.ok !== false && errors === 0,
      status: errors ? 'unhealthy' : warnings || core.status === 'degraded' ? 'degraded' : 'healthy',
      enabled: this._settings.enabled,
      providerState: this._state,
      issueCounts: { errors, warnings },
      issues,
    };
  }

  snapshot() {
    return {
      provider: 'ColorServiceProvider',
      state: this._state,
      readyAt: this._readyAt,
      error: safeError(this._error),
      settings: publicSettings(this._requireSettings()),
      colors: this._colors?.snapshot?.() || null,
      childRuntimes: this._children.size,
    };
  }

  doctor() {
    return {
      ok: this.health().ok,
      provider: 'ColorServiceProvider',
      state: this._state,
      settings: publicSettings(this._requireSettings()),
      health: this.health(),
      colors: this._colorsInstance().doctor(),
    };
  }

  _configuration() {
    return this._requireSettings().runtime;
  }

  _requireSettings() {
    if (!this._settings) {
      const error = new Error('ColorServiceProvider.register() must run before configuration is resolved.');
      error.code = 'COLORS_PROVIDER_NOT_REGISTERED';
      throw error;
    }
    return this._settings;
  }

  _colorsInstance() {
    const colors = safeResolve(this.app, 'colors');
    if (!colors) {
      const error = new Error("RawNode Colors binding 'colors' is unavailable.");
      error.code = 'COLORS_PROVIDER_BINDING_MISSING';
      throw error;
    }
    this._colors = colors;
    return colors;
  }

  _createManaged(overrides = {}, options = {}) {
    const colors = this._colorsInstance().create({
      ...(isPlainObject(overrides) ? overrides : {}),
      stream: normalizeStream(overrides?.stream, this._settings.runtime.stream),
    });
    this._attachCompatibilityHelpers(colors);
    if (options.managed !== false) this._children.add(colors);
    return colors;
  }

  _stderr() {
    if (this._stderrColors && !this._stderrColors.runtime?.disposed) return this._stderrColors;
    this._stderrColors = this._createManaged({ stream: process.stderr });
    return this._stderrColors;
  }

  _formatter(options = {}) {
    if (!Object.keys(options || {}).length && this._defaultFormatter) return this._defaultFormatter;
    const formatter = new ColorLogFormatter(this._colorsInstance(), {
      ...this._settings.logger,
      ...(isPlainObject(options) ? options : {}),
    });
    if (!Object.keys(options || {}).length) this._defaultFormatter = formatter;
    return formatter;
  }

  _installLoggerFormatter(logger = resolveLogger(this.app), options = {}) {
    if (!logger) return { installed: false, reason: 'logger-unavailable', restore: () => false };
    const formatter = this._formatter(options);
    const format = formatter.format.bind(formatter);
    const targets = [logger, typeof logger.getTarget === 'function' ? logger.getTarget() : null].filter(Boolean);

    for (const target of targets) {
      for (const [setter, getter] of [
        ['setConsoleFormatter', 'getConsoleFormatter'],
        ['setFormatter', 'getFormatter'],
      ]) {
        if (typeof target[setter] !== 'function') continue;
        const previous = typeof target[getter] === 'function' ? target[getter]() : undefined;
        target[setter](format);
        return {
          installed: true,
          target: target.constructor?.name || 'logger',
          restore: () => {
            try { target[setter](previous); return true; }
            catch { return false; }
          },
        };
      }
    }
    return { installed: false, reason: 'logger-has-no-formatter-api', restore: () => false };
  }

  async _installExtensions(colors) {
    if (this._extensionsInstalled) return;
    this._extensionsInstalled = true;
    const extensions = this._settings.extensions;

    try {
      for (const [name, style] of Object.entries(extensions.aliases)) colors.alias(name, style);

      for (const [name, descriptor] of Object.entries(extensions.themes)) {
        const options = isPlainObject(descriptor?.options) ? descriptor.options : {};
        const definition = isPlainObject(descriptor) && Object.prototype.hasOwnProperty.call(descriptor, 'definition')
          ? descriptor.definition
          : descriptor;
        colors.defineTheme(name, definition, options);
      }

      for (const [name, descriptor] of Object.entries(extensions.renderers)) {
        const renderer = isPlainObject(descriptor) && typeof descriptor.factory === 'function'
          ? await descriptor.factory({ app: this.app, colors, provider: this })
          : descriptor;
        const unregister = colors.registerRenderer(name, renderer);
        this._extensionDisposers.push(async () => {
          try { unregister?.(); } catch {}
          if (typeof renderer?.[Symbol.asyncDispose] === 'function') await renderer[Symbol.asyncDispose]();
          else if (typeof renderer?.dispose === 'function') await renderer.dispose();
          else if (typeof renderer?.close === 'function') await renderer.close();
          else if (typeof renderer?.[Symbol.dispose] === 'function') renderer[Symbol.dispose]();
        });
      }

      for (const [name, descriptor] of Object.entries(extensions.dataSources)) {
        const source = isPlainObject(descriptor) && typeof descriptor.factory === 'function'
          ? await descriptor.factory({ app: this.app, colors, provider: this })
          : descriptor;
        colors.dataSources.set(name, source);
      }

      if (Object.keys(extensions.hooks).length) {
        const off = colors.hooks(extensions.hooks, { owner: 'ColorServiceProvider.config' });
        if (typeof off === 'function') this._hookDisposers.push(off);
      }

      if (extensions.plugins.length) {
        await colors.runtime.plugins.useAll(extensions.plugins, {
          duplicate: this._settings.runtime.plugins.duplicate,
          rollbackOnFailure: true,
        });
      }

      const activeTheme = this._settings.runtime.theme.active;
      if (activeTheme && colors.runtime.themes.has(activeTheme)) colors.useTheme(activeTheme);
    } catch (error) {
      this._extensionsInstalled = false;
      colors.runtime.metrics.recordError?.(error, 'provider.extensions');
      throw error;
    }
  }

  _attachCompatibilityHelpers(colors) {
    const capability = colors.runtime.capability;
    const defaultStream = colors.runtime.config.get('stream');
    const streamFrom = (options = {}) => {
      if (options && typeof options.write === 'function') return options;
      return options?.stream || defaultStream;
    };
    const define = (name, value) => {
      if (Object.prototype.hasOwnProperty.call(colors, name)) return;
      Object.defineProperty(colors, name, {
        enumerable: true,
        configurable: false,
        writable: false,
        value,
      });
    };
    const detect = (options = {}) => {
      const stream = streamFrom(options);
      if (stream && this._streamLevels.has(stream)) return this._streamLevels.get(stream);
      return capability.detect(stream);
    };

    define('level', detect);
    define('detectColorLevel', detect);
    define('setColorLevel', (value, options = {}) => {
      const level = parseColorLevel(value, undefined, 1);
      const stream = streamFrom(options);
      if (level === undefined) return detect({ stream });
      if (stream && (typeof stream === 'object' || typeof stream === 'function')) this._streamLevels.set(stream, level);
      if (stream === defaultStream) capability.setLevel(level);
      return level;
    });
    define('clearColorLevel', (options = {}) => {
      const stream = streamFrom(options);
      if (stream && (typeof stream === 'object' || typeof stream === 'function')) this._streamLevels.delete(stream);
      if (stream === defaultStream) capability.clearLevel();
      return detect({ stream });
    });
    define('supportsHyperlinks', (stream = defaultStream) => {
      if (this._streamLevels.get(stream) === 0) return false;
      return capability.supportsHyperlinks(stream);
    });
  }

  _installExtraEventForwarding(colors, events) {
    if (!events || !this._settings.provider.forwardHooks || this._extraEventsInstalled) return;
    this._extraEventsInstalled = true;

    for (const [hook, eventName] of Object.entries(EXTRA_HOOK_EVENTS)) {
      const off = colors.hooks.on(hook, (...args) => {
        const payload = hook === 'onError'
          ? { error: safeError(args[0]), context: isPlainObject(args[1]) ? cloneValue(args[1]) : null }
          : { hook, value: args.length === 1 ? cloneValue(args[0]) : args.map((value) => cloneValue(value)) };
        queueMicrotask(() => { void dispatch(events, eventName, payload); });
      }, { owner: 'ColorServiceProvider' });
      this._hookDisposers.push(off);
    }
  }

  _installExtraHelpers() {
    this._installHostProperty(this.app, 'colorsHealth', { value: () => this.health() });
    this._installHostProperty(this.app, 'colorsMetrics', { value: () => this._colorsInstance().metrics() });
    this._installHostProperty(this.app, 'colorsPrometheus', { value: (options = {}) => this._colorsInstance().prometheus(options) });
    this._installHostProperty(this.app, 'colorsCreate', { value: (overrides = {}, options = {}) => this._createManaged(overrides, options) });
  }

  _installGlobal(name) {
    const target = globalThis;
    const previous = Object.getOwnPropertyDescriptor(target, name);
    if (previous && !this._settings.provider.overwriteGlobals) {
      let current;
      try { current = target[name]; } catch { current = Symbol('unreadable'); }
      if (current !== undefined) return false;
    }

    try {
      Object.defineProperty(target, name, {
        configurable: true,
        enumerable: false,
        get: () => this._colorsInstance(),
      });
      this._restore.push(() => {
        try {
          if (previous) Object.defineProperty(target, name, previous);
          else delete target[name];
        } catch {}
      });
      return true;
    } catch {
      return false;
    }
  }

  _installHostProperty(target, name, descriptor) {
    if (!target || name in target) return false;
    const previous = Object.getOwnPropertyDescriptor(target, name);
    try {
      Object.defineProperty(target, name, {
        configurable: true,
        enumerable: false,
        writable: false,
        ...descriptor,
      });
      this._restore.push(() => {
        try {
          if (previous) Object.defineProperty(target, name, previous);
          else delete target[name];
        } catch {}
      });
      return true;
    } catch {
      return false;
    }
  }

  _registerCommands(commands) {
    // Override the native method only to remember the registry for exact teardown.
    // Command objects and tagged bindings remain available for discovery; this
    // flag controls direct registration with an already-booted console registry.
    if (this._settings?.provider?.registerCommands === false) return;
    const registry = safeResolve(this.app, 'console.registry')
      || safeResolve(this.app, 'commands')
      || safeResolve(this.app, 'console');
    if (!registry) return;

    this._commandRegistry = registry;
    for (const command of commands || []) {
      const name = String(command.signature || '').trim().split(/\s+/)[0];
      if (!name || this._registeredCommands.has(name)) continue;
      try {
        if (typeof registry.has === 'function' && registry.has(name)) continue;
        if (typeof registry.add === 'function') registry.add(command);
        else if (typeof registry.register === 'function') registry.register(command);
        else continue;
        this._registeredCommands.add(name);
      } catch (error) {
        try { this._colors?.runtime?.metrics?.recordError?.(error, 'provider.command.register'); } catch {}
      }
    }
  }

  _unregisterCommands() {
    const registry = this._commandRegistry;
    for (const name of Array.from(this._registeredCommands).reverse()) {
      try {
        if (typeof registry?.remove === 'function') registry.remove(name);
        else if (typeof registry?.unregister === 'function') registry.unregister(name);
      } catch {}
    }
    this._registeredCommands.clear();
    this._commandRegistry = null;
  }
}

/** Additive plural framework alias. */
export class ColorsServiceProvider extends ColorServiceProvider {}

export default ColorServiceProvider;
