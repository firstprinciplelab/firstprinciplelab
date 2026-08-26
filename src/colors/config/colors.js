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

function int(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function colorLevel(value) {
  if (value == null || value === '') return undefined;
  const level = Number(value);
  return Number.isInteger(level) && level >= 0 && level <= 3 ? level : undefined;
}

function csv(name, fallback) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

export default {
  profile: process.env.COLORS_PROFILE || 'compat',
  forcedLevel: colorLevel(process.env.COLORS_FORCE_LEVEL ?? process.env.FORCE_COLOR),
  legacy: process.env.COLORS_LEGACY !== 'false',
  optimizePipelines: bool('COLORS_OPTIMIZE_PIPELINES', process.env.NODE_ENV === 'production'),

  cache: {
    dynamicStyles: int('COLORS_DYNAMIC_STYLE_CACHE', 256),
    parsedColors: int('COLORS_PARSED_COLOR_CACHE', 1024),
    compiledStyles: int('COLORS_COMPILED_STYLE_CACHE', 2048),
  },

  security: {
    mode: process.env.COLORS_SECURITY_MODE || 'compat',
    allowTrustedAnsi: process.env.COLORS_ALLOW_TRUSTED_ANSI !== 'false',
    allowRelativeLinks: process.env.COLORS_ALLOW_RELATIVE_LINKS !== 'false',
    allowedLinkProtocols: csv('COLORS_LINK_PROTOCOLS', ['http:', 'https:', 'mailto:', 'tel:']),
    maxTextBytes: int('COLORS_MAX_TEXT_BYTES', 8 * 1024 * 1024),
    maxUrlBytes: int('COLORS_MAX_URL_BYTES', 16 * 1024),
    blockBidiControls: process.env.COLORS_BLOCK_BIDI !== 'false',
  },

  metrics: {
    enabled: process.env.COLORS_METRICS !== 'false',
    prefix: process.env.COLORS_METRICS_PREFIX || 'rawnode_colors',
    historyLimit: int('COLORS_METRICS_HISTORY', 256),
  },

  hooks: {
    errorPolicy: process.env.COLORS_HOOK_ERROR_POLICY || 'isolate',
    maxDepth: int('COLORS_HOOK_MAX_DEPTH', 32),
  },

  plugins: {
    duplicate: process.env.COLORS_PLUGIN_DUPLICATE || 'reject',
  },

  terminal: {
    highWaterMarkBytes: int('COLORS_TERMINAL_HIGH_WATER_MARK', 4 * 1024 * 1024),
    maxPendingItems: int('COLORS_TERMINAL_MAX_ITEMS', 10_000),
    overflow: process.env.COLORS_TERMINAL_OVERFLOW || 'coalesce',
    renderBudgetMs: int('COLORS_RENDER_BUDGET_MS', 6),
    drainTimeoutMs: int('COLORS_DRAIN_TIMEOUT_MS', 30_000),
    autoUnref: process.env.COLORS_AUTO_UNREF !== 'false',
    manageSignals: bool('COLORS_MANAGE_SIGNALS', false),
  },

  theme: {
    active: process.env.COLORS_THEME || 'default',
  },
};
