'use strict';

import { RedisConfigurationError } from '../public/errors.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) {
        output[key] = deepMerge(isPlainObject(output[key]) ? output[key] : {}, value);
      } else if (Array.isArray(value)) {
        output[key] = value.slice();
      } else {
        output[key] = value;
      }
    }
  }
  return output;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

const COMPAT = {
  name: 'compat',
  profile: 'compat',
  protocol: 2,
  failFastWhenClosed: true,
  commandPolicy: {
    mode: 'compat',
    dangerous: 'allow',
    unknownClusterKeys: 'fallback',
    unknownMetadata: 'fallback',
    enforceExecutionDomains: false,
    unsafePipeline: 'allow',
    dynamicCatalogue: true,
  },
  roles: { enabled: false },
  timeouts: {
    defaultMs: 0,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: false,
  },
  observability: {
    enabled: false,
    metrics: true,
    historyLimit: 512,
    slowCommandMs: 100,
    prometheusPrefix: 'rawnode_redis',
  },
  gracefulShutdown: { enabled: false, timeoutMs: 5_000 },
  security: {
    redact: true,
    failClosedRedaction: true,
    requireTlsForPassword: false,
  },
  bootstrap: { hello: false, setInfo: false, ignoreUnsupported: true },
  catalogue: { frozen: false, validateOnBoot: false },
};

const ENTERPRISE = deepMerge(COMPAT, {
  name: 'enterprise',
  profile: 'enterprise',
  commandPolicy: {
    mode: 'strict',
    dangerous: 'deny',
    unknownClusterKeys: 'reject',
    unknownMetadata: 'fallback',
    enforceExecutionDomains: false,
    unsafePipeline: 'allow',
    dynamicCatalogue: true,
  },
  roles: {
    enabled: true,
    transaction: { min: 0, max: 8, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 2_048 },
    blocking: { min: 0, max: 16, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 4_096 },
    monitor: { min: 0, max: 1, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 32 },
    topology: { min: 0, max: 2, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 128 },
  },
  timeouts: {
    defaultMs: 5_000,
    disconnectOnTombstonePressure: true,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 2_048,
    slowCommandMs: 50,
  },
  gracefulShutdown: { enabled: true, timeoutMs: 15_000 },
  bootstrap: { hello: false, setInfo: true, ignoreUnsupported: true },
  catalogue: { frozen: false, validateOnBoot: true },
});

const PRODUCTION = deepMerge(ENTERPRISE, {
  name: 'production',
  profile: 'production',
  commandPolicy: {
    mode: 'strict',
    dangerous: 'deny',
    unknownClusterKeys: 'reject',
    unknownMetadata: 'reject',
    enforceExecutionDomains: true,
    unsafePipeline: 'reject',
    dynamicCatalogue: false,
  },
  security: {
    redact: true,
    failClosedRedaction: true,
    requireTlsForPassword: true,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 4_096,
    slowCommandMs: 25,
  },
  gracefulShutdown: { enabled: true, timeoutMs: 20_000 },
  catalogue: { frozen: true, validateOnBoot: true },
});

const STRICT = deepMerge(PRODUCTION, {
  name: 'strict',
  profile: 'strict',
  commandPolicy: {
    mode: 'strict',
    dangerous: 'deny',
    unknownClusterKeys: 'reject',
    unknownMetadata: 'reject',
    enforceExecutionDomains: true,
    unsafePipeline: 'reject',
    dynamicCatalogue: false,
  },
  timeouts: {
    defaultMs: 3_000,
    maxTombstones: 4_096,
    maxTombstoneAgeMs: 30_000,
    disconnectOnTombstonePressure: true,
  },
  bootstrap: { hello: false, setInfo: true, ignoreUnsupported: false },
  catalogue: { frozen: true, validateOnBoot: true },
});

const TEST = deepMerge(ENTERPRISE, {
  name: 'test',
  profile: 'test',
  roles: { enabled: false },
  timeouts: {
    defaultMs: 1_000,
    maxTombstones: 1_024,
    maxTombstoneAgeMs: 5_000,
    disconnectOnTombstonePressure: true,
  },
  commandPolicy: {
    mode: 'strict',
    dangerous: 'deny',
    unknownClusterKeys: 'reject',
    unknownMetadata: 'reject',
    enforceExecutionDomains: true,
    unsafePipeline: 'reject',
    dynamicCatalogue: false,
  },
  observability: {
    enabled: true,
    metrics: true,
    historyLimit: 256,
    slowCommandMs: 1,
  },
  gracefulShutdown: { enabled: true, timeoutMs: 2_000 },
  catalogue: { frozen: true, validateOnBoot: true },
});

export const REDIS_COMPATIBILITY_PROFILES = deepFreeze({
  compat: COMPAT,
  enterprise: ENTERPRISE,
  production: PRODUCTION,
  strict: STRICT,
  test: TEST,
});

export const REDIS_PROFILE_ALIASES = Object.freeze({
  legacy: 'compat',
  v1: 'compat',
  prod: 'production',
});

export function normalizeRedisProfileName(value = 'compat') {
  const requested = String(value || 'compat').trim().toLowerCase();
  return REDIS_PROFILE_ALIASES[requested] || requested;
}

export function resolveRedisCompatibilityProfile(profile = 'compat', overrides = {}) {
  const supplied = isPlainObject(profile) ? profile : null;
  const requested = normalizeRedisProfileName(typeof profile === 'string' ? profile : supplied?.name || supplied?.profile || 'compat');
  const preset = REDIS_COMPATIBILITY_PROFILES[requested];

  if (!preset) {
    throw new RedisConfigurationError(`Unsupported RawNode Redis profile '${requested}'.`, {
      code: 'REDIS_PROFILE_INVALID',
      details: {
        requested,
        supported: Object.keys(REDIS_COMPATIBILITY_PROFILES),
        aliases: { ...REDIS_PROFILE_ALIASES },
      },
    });
  }

  return deepFreeze(deepMerge(
    preset,
    supplied || {},
    isPlainObject(overrides) ? overrides : {},
    { name: requested, profile: requested },
  ));
}

export const resolveCompatibilityProfile = resolveRedisCompatibilityProfile;
export { deepMerge as mergeRedisProfile, deepFreeze as freezeRedisProfile };
export default resolveRedisCompatibilityProfile;
