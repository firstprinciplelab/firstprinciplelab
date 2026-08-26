'use strict';

import { ColorsConfigurationError } from './errors.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const PROFILES = new Set(['compat', 'safe', 'strict']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (!isPlainObject(value)) return value;
  const out = Object.create(Object.getPrototypeOf(value));
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) out[key] = cloneValue(item);
  }
  return out;
}

function merge(target, source) {
  if (!isPlainObject(source)) return target;
  for (const [key, value] of Object.entries(source)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (isPlainObject(value) && isPlainObject(target[key])) {
      merge(target[key], value);
    } else {
      target[key] = cloneValue(value);
    }
  }
  return target;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  if (!isPlainObject(value) && !Array.isArray(value)) return value;
  seen.add(value);
  for (const item of Object.values(value)) deepFreeze(item, seen);
  return Object.freeze(value);
}

const DEFAULTS = Object.freeze({
  profile: 'compat',
  stream: null,
  forcedLevel: undefined,
  legacy: true,
  optimizePipelines: false,
  cache: {
    dynamicStyles: 256,
    parsedColors: 1024,
    compiledStyles: 2048,
  },
  security: {
    mode: 'compat',
    allowTrustedAnsi: true,
    allowRelativeLinks: true,
    allowedLinkProtocols: ['http:', 'https:', 'mailto:', 'tel:'],
    maxTextBytes: 8 * 1024 * 1024,
    maxUrlBytes: 16 * 1024,
    blockBidiControls: true,
  },
  metrics: {
    enabled: true,
    prefix: 'rawnode_colors',
    historyLimit: 256,
  },
  hooks: {
    errorPolicy: 'isolate',
    maxDepth: 32,
  },
  plugins: {
    duplicate: 'reject',
  },
  terminal: {
    highWaterMarkBytes: 4 * 1024 * 1024,
    maxPendingItems: 10_000,
    overflow: 'coalesce',
    fps: 30,
    renderBudgetMs: 6,
    drainTimeoutMs: 30_000,
    autoUnref: true,
    manageSignals: false,
  },
  theme: {
    active: 'default',
  },
});

function finiteInteger(value, path, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < min || number > max) {
    throw new ColorsConfigurationError(`Invalid numeric configuration for '${path}'.`, {
      code: 'COLORS_CONFIGURATION_RANGE',
      details: { path, value, min, max },
    });
  }
  return number;
}

function normalizeBounds(config) {
  if (config.forcedLevel !== undefined && config.forcedLevel !== null) {
    config.forcedLevel = finiteInteger(config.forcedLevel, 'forcedLevel', { min: 0, max: 3 });
  }

  config.cache.dynamicStyles = finiteInteger(config.cache.dynamicStyles, 'cache.dynamicStyles', { min: 0, max: 1_000_000 });
  config.cache.parsedColors = finiteInteger(config.cache.parsedColors, 'cache.parsedColors', { min: 0, max: 1_000_000 });
  config.cache.compiledStyles = finiteInteger(config.cache.compiledStyles, 'cache.compiledStyles', { min: 0, max: 1_000_000 });

  config.security.maxTextBytes = finiteInteger(config.security.maxTextBytes, 'security.maxTextBytes', { min: 1 });
  config.security.maxUrlBytes = finiteInteger(config.security.maxUrlBytes, 'security.maxUrlBytes', { min: 1 });
  if (config.security.maxEscapeBytes !== undefined) {
    config.security.maxEscapeBytes = finiteInteger(config.security.maxEscapeBytes, 'security.maxEscapeBytes', { min: 16 });
  }

  config.metrics.historyLimit = finiteInteger(config.metrics.historyLimit, 'metrics.historyLimit', { min: 0, max: 1_000_000 });
  config.hooks.maxDepth = finiteInteger(config.hooks.maxDepth, 'hooks.maxDepth', { min: 1, max: 10_000 });

  config.terminal.highWaterMarkBytes = finiteInteger(config.terminal.highWaterMarkBytes, 'terminal.highWaterMarkBytes', { min: 1 });
  config.terminal.maxPendingItems = finiteInteger(config.terminal.maxPendingItems, 'terminal.maxPendingItems', { min: 1 });
  config.terminal.fps = finiteInteger(config.terminal.fps, 'terminal.fps', { min: 1, max: 1000 });
  config.terminal.renderBudgetMs = finiteInteger(config.terminal.renderBudgetMs, 'terminal.renderBudgetMs', { min: 1, max: 60_000 });
  config.terminal.drainTimeoutMs = finiteInteger(config.terminal.drainTimeoutMs, 'terminal.drainTimeoutMs', { min: 0, max: 24 * 60 * 60 * 1000 });

  return config;
}

function normalizeProfile(config) {
  const profile = String(config.profile || 'compat').toLowerCase();
  if (!PROFILES.has(profile)) {
    throw new ColorsConfigurationError(`Unknown RawNode Colors profile: ${profile}`, {
      details: { allowed: Array.from(PROFILES) },
    });
  }

  config.profile = profile;
  if (profile === 'safe') {
    if (config.security.mode === 'compat') config.security.mode = 'safe';
    config.optimizePipelines = true;
    config.security.blockBidiControls = true;
  }
  if (profile === 'strict') {
    config.security.mode = 'strict';
    config.optimizePipelines = true;
    config.security.blockBidiControls = true;
  }

  const securityModes = new Set(['compat', 'safe', 'strict']);
  if (!securityModes.has(config.security.mode)) {
    throw new ColorsConfigurationError(`Unknown terminal security mode: ${config.security.mode}`);
  }

  const overflowModes = new Set(['coalesce', 'drop-oldest', 'drop-new', 'error']);
  if (!overflowModes.has(config.terminal.overflow)) {
    throw new ColorsConfigurationError(`Unknown terminal overflow policy: ${config.terminal.overflow}`);
  }

  const duplicateModes = new Set(['reject', 'replace', 'reuse']);
  if (!duplicateModes.has(config.plugins.duplicate)) {
    throw new ColorsConfigurationError(`Unknown plugin duplicate policy: ${config.plugins.duplicate}`);
  }

  const hookPolicies = new Set(['isolate', 'throw']);
  if (!hookPolicies.has(config.hooks.errorPolicy)) {
    throw new ColorsConfigurationError(`Unknown hook error policy: ${config.hooks.errorPolicy}`);
  }

  return normalizeBounds(config);
}

export class ColorsConfiguration {
  constructor(options = {}) {
    const config = merge(cloneValue(DEFAULTS), options || {});
    normalizeProfile(config);
    if (!config.stream) config.stream = process.stdout;
    this._value = deepFreeze(config);
  }

  get value() {
    return this._value;
  }

  get(path, fallback = undefined) {
    if (!path) return this._value;
    let cursor = this._value;
    for (const part of String(path).split('.')) {
      if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, part)) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  with(overrides = {}) {
    return new ColorsConfiguration(merge(cloneValue(this._value), overrides));
  }

  toJSON() {
    const out = cloneValue(this._value);
    out.stream = out.stream ? {
      isTTY: out.stream.isTTY === true,
      columns: out.stream.columns,
      rows: out.stream.rows,
    } : null;
    return out;
  }
}

export const COLORS_PROFILES = Object.freeze(Array.from(PROFILES));
export function createColorsConfiguration(options = {}) { return new ColorsConfiguration(options); }
export { DEFAULTS as COLORS_DEFAULTS };
export default ColorsConfiguration;
