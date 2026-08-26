'use strict';

const { PROFILES, DEFAULT_LIMITS } = require('./constants');
const { deepMerge, deepFreeze, cloneSafe } = require('./support');
const { ValidationConfigurationError } = require('./errors');

const PROFILE_DEFAULTS = Object.freeze({
  legacy: Object.freeze({
    profile: PROFILES.LEGACY,
    bail: false,
    unknownKeys: 'preserve',
    mutateInput: true,
    cloneInput: false,
    sanitize: { enabled: true, htmlEscape: true, trim: true },
    coercion: false,
    strictSchema: false,
    asyncPolicy: 'legacy-skip',
    limits: { ...DEFAULT_LIMITS, maxDepth: 64, maxKeys: 100_000, maxErrors: 10_000 },
    observability: { enabled: false, slowMs: 25, emitEvents: false, redact: true, maxSeriesPerMetric: 128, historyMaxBytes: 1024 * 1024 },
    security: { blockedKeyPolicy: 'strip', getterPolicy: 'allow', cyclePolicy: 'allow', unicode: 'allow' },
    worker: { enabled: false, size: 0, maxQueued: 1_000, maxQueuedBytes: 16 * 1024 * 1024, maxJobBytes: 8 * 1024 * 1024, timeoutMs: 30_000 },
  }),
  strict: Object.freeze({
    profile: PROFILES.STRICT,
    bail: 'field',
    unknownKeys: 'strip',
    mutateInput: false,
    cloneInput: true,
    sanitize: { enabled: false, htmlEscape: false, trim: false },
    coercion: false,
    strictSchema: true,
    asyncPolicy: 'require-async',
    limits: { ...DEFAULT_LIMITS },
    observability: { enabled: false, slowMs: 25, emitEvents: false, redact: true, maxSeriesPerMetric: 128, historyMaxBytes: 1024 * 1024 },
    security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'warn' },
    worker: { enabled: false, size: 0, maxQueued: 1_000, maxQueuedBytes: 16 * 1024 * 1024, maxJobBytes: 8 * 1024 * 1024, timeoutMs: 30_000 },
  }),
  enterprise: Object.freeze({
    profile: PROFILES.ENTERPRISE,
    bail: 'field',
    unknownKeys: 'error',
    mutateInput: false,
    cloneInput: true,
    sanitize: { enabled: false, htmlEscape: false, trim: false },
    coercion: false,
    strictSchema: true,
    asyncPolicy: 'require-async',
    limits: { ...DEFAULT_LIMITS, deadlineMs: 10_000, maxErrors: 250 },
    observability: { enabled: true, slowMs: 25, emitEvents: true, redact: true, maxSeriesPerMetric: 128, historyMaxBytes: 2 * 1024 * 1024 },
    security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'warn' },
    worker: { enabled: false, size: 0, maxQueued: 1_000, maxQueuedBytes: 16 * 1024 * 1024, maxJobBytes: 8 * 1024 * 1024, timeoutMs: 30_000 },
  }),
  production: Object.freeze({
    profile: PROFILES.PRODUCTION,
    bail: 'field',
    unknownKeys: 'error',
    mutateInput: false,
    cloneInput: true,
    sanitize: { enabled: false, htmlEscape: false, trim: false },
    coercion: false,
    strictSchema: true,
    asyncPolicy: 'require-async',
    limits: { ...DEFAULT_LIMITS, deadlineMs: 5_000, maxErrors: 100, maxWildcardPaths: 50_000 },
    observability: { enabled: true, slowMs: 20, emitEvents: true, redact: true, maxSeriesPerMetric: 128, historyMaxBytes: 2 * 1024 * 1024 },
    security: { blockedKeyPolicy: 'error', getterPolicy: 'reject', cyclePolicy: 'error', unicode: 'error' },
    worker: { enabled: false, size: 0, maxQueued: 1_000, maxQueuedBytes: 16 * 1024 * 1024, maxJobBytes: 8 * 1024 * 1024, timeoutMs: 15_000 },
    production: { freezeRegistry: true, requireManifest: false, requireCompatibility: false },
  }),
});

const ALLOWED_UNKNOWN = new Set(['preserve', 'strip', 'error', 'passthrough']);
const ALLOWED_BAIL = new Set([false, true, 'field', 'global']);
const ALLOWED_ASYNC = new Set(['legacy-skip', 'require-async', 'error']);
const ALLOWED_BLOCKED_KEYS = new Set(['strip', 'error']);
const ALLOWED_GETTERS = new Set(['allow', 'skip', 'reject']);
const ALLOWED_CYCLES = new Set(['allow', 'error']);
const ALLOWED_UNICODE = new Set(['allow', 'warn', 'error']);

class ValidatorConfiguration {
  constructor(options = {}) {
    const profile = String(options.profile || PROFILES.LEGACY).toLowerCase();
    const base = PROFILE_DEFAULTS[profile];
    if (!base) throw new ValidationConfigurationError(`Unknown validator profile [${profile}].`, { profile });
    const merged = deepMerge(base, options);
    merged.profile = profile;
    this._assert(merged);
    this.value = deepFreeze(merged);
  }

  _assert(config) {
    if (!ALLOWED_UNKNOWN.has(config.unknownKeys)) {
      throw new ValidationConfigurationError(`unknownKeys must be one of: ${Array.from(ALLOWED_UNKNOWN).join(', ')}`);
    }
    if (!ALLOWED_BAIL.has(config.bail)) {
      throw new ValidationConfigurationError('bail must be false, true, "field", or "global".');
    }
    if (!ALLOWED_ASYNC.has(config.asyncPolicy)) {
      throw new ValidationConfigurationError(`asyncPolicy must be one of: ${Array.from(ALLOWED_ASYNC).join(', ')}`);
    }
    if (!ALLOWED_BLOCKED_KEYS.has(config.security?.blockedKeyPolicy)) {
      throw new ValidationConfigurationError(`security.blockedKeyPolicy must be one of: ${Array.from(ALLOWED_BLOCKED_KEYS).join(', ')}`);
    }
    if (!ALLOWED_GETTERS.has(config.security?.getterPolicy)) {
      throw new ValidationConfigurationError(`security.getterPolicy must be one of: ${Array.from(ALLOWED_GETTERS).join(', ')}`);
    }
    if (!ALLOWED_CYCLES.has(config.security?.cyclePolicy)) {
      throw new ValidationConfigurationError(`security.cyclePolicy must be one of: ${Array.from(ALLOWED_CYCLES).join(', ')}`);
    }
    if (!ALLOWED_UNICODE.has(config.security?.unicode)) {
      throw new ValidationConfigurationError(`security.unicode must be one of: ${Array.from(ALLOWED_UNICODE).join(', ')}`);
    }
    for (const [name, value] of Object.entries(config.limits || {})) {
      if (!Number.isFinite(Number(value)) || Number(value) < 0) {
        throw new ValidationConfigurationError(`limits.${name} must be a non-negative finite number.`, { name, value });
      }
    }
  }

  get(path, fallback = undefined) {
    let cursor = this.value;
    for (const part of String(path || '').split('.').filter(Boolean)) {
      if (cursor == null) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  with(overrides = {}) { return new ValidatorConfiguration(deepMerge(this.value, overrides)); }
  toJSON() { return cloneSafe(this.value); }

  static defaults(profile = PROFILES.LEGACY) {
    return cloneSafe(PROFILE_DEFAULTS[String(profile).toLowerCase()] || PROFILE_DEFAULTS.legacy);
  }
}

module.exports = { ValidatorConfiguration, PROFILE_DEFAULTS };


