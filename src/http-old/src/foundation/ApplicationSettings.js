'use strict';

const PROFILE_ALIASES = Object.freeze({ v1: 'compat', production: 'enterprise' });
const PROFILE_NAMES = new Set(['compat', 'safe', 'strict', 'enterprise', 'ultra']);

const PROFILE_DEFAULTS = Object.freeze({
  compat: Object.freeze({
    profile: 'compat',
    requestContext: false,
    requestIdHeader: false,
    observability: false,
    problemDetails: false,
    secureHeaders: false,
    trustProxy: false,
    routeDiagnostics: false,
    strictContinuations: false,
    strictRouting: false,
    strictVersions: false,
    automaticOptions: false,
    methodNotAllowed: false,
    freezeRoutes: false,
    etag: false,
    jsonEscape: false,
    strictRouteNames: false,
    server: Object.freeze({}),
  }),
  safe: Object.freeze({
    profile: 'safe',
    requestContext: true,
    requestIdHeader: true,
    observability: true,
    problemDetails: true,
    secureHeaders: true,
    trustProxy: false,
    routeDiagnostics: true,
    strictContinuations: true,
    strictRouting: false,
    strictVersions: false,
    automaticOptions: true,
    methodNotAllowed: true,
    freezeRoutes: false,
    etag: true,
    jsonEscape: true,
    strictRouteNames: true,
    server: Object.freeze({
      headersTimeout: 15_000,
      requestTimeout: 30_000,
      keepAliveTimeout: 5_000,
      maxRequestsPerSocket: 1_000,
      maxHeadersCount: 100,
      maxRequestTargetBytes: 16 * 1024,
      gracefulTimeoutMs: 30_000,
    }),
  }),
  strict: Object.freeze({
    profile: 'strict',
    requestContext: true,
    requestIdHeader: true,
    observability: true,
    problemDetails: true,
    secureHeaders: true,
    trustProxy: false,
    routeDiagnostics: true,
    strictContinuations: true,
    strictRouting: true,
    strictVersions: true,
    automaticOptions: true,
    methodNotAllowed: true,
    freezeRoutes: true,
    etag: true,
    jsonEscape: true,
    strictRouteNames: true,
    server: Object.freeze({
      headersTimeout: 10_000,
      requestTimeout: 20_000,
      keepAliveTimeout: 5_000,
      maxRequestsPerSocket: 500,
      maxHeadersCount: 80,
      maxRequestTargetBytes: 8 * 1024,
      maxActiveRequests: 0,
      gracefulTimeoutMs: 30_000,
    }),
  }),
  enterprise: Object.freeze({
    profile: 'enterprise',
    requestContext: true,
    requestIdHeader: true,
    observability: true,
    problemDetails: true,
    secureHeaders: true,
    trustProxy: false,
    routeDiagnostics: true,
    strictContinuations: true,
    strictRouting: true,
    strictVersions: false,
    automaticOptions: true,
    methodNotAllowed: true,
    eventLoopMonitoring: true,
    freezeRoutes: true,
    etag: true,
    jsonEscape: true,
    strictRouteNames: true,
    server: Object.freeze({
      headersTimeout: 15_000,
      requestTimeout: 30_000,
      keepAliveTimeout: 5_000,
      connectionsCheckingInterval: 30_000,
      maxRequestsPerSocket: 1_000,
      maxHeadersCount: 100,
      maxRequestTargetBytes: 16 * 1024,
      maxActiveRequests: 0,
      gracefulTimeoutMs: 30_000,
      rejectNewRequestsWhileDraining: true,
    }),
  }),
  ultra: Object.freeze({
    profile: 'ultra',
    requestContext: false,
    requestIdHeader: false,
    observability: false,
    problemDetails: false,
    secureHeaders: false,
    trustProxy: false,
    routeDiagnostics: false,
    strictContinuations: false,
    strictRouting: false,
    strictVersions: false,
    automaticOptions: false,
    methodNotAllowed: false,
    freezeRoutes: true,
    etag: false,
    jsonEscape: false,
    strictRouteNames: false,
    server: Object.freeze({
      maxHeadersCount: 0,
      maxRequestTargetBytes: 0,
      maxPathSegments: 0,
      rejectNewRequestsWhileDraining: false,
      fastPath: true,
    }),
  }),
});

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (!isPlainObject(value)) return value;
  const out = Object.create(null);
  for (const [key, item] of Object.entries(value)) if (!BLOCKED_KEYS.has(key)) out[key] = clone(item);
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function mergeSettings(...sources) {
  const out = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value)) out[key] = mergeSettings(isPlainObject(out[key]) ? out[key] : {}, value);
      else out[key] = clone(value);
    }
  }
  return out;
}

export function normalizeProfile(value = 'compat') {
  const requested = String(value || 'compat').trim().toLowerCase();
  const profile = PROFILE_ALIASES[requested] || requested;
  if (!PROFILE_NAMES.has(profile)) {
    throw new TypeError(`Unknown RawNode HTTP profile '${requested}'. Expected compat, safe, strict, enterprise, or ultra.`);
  }
  return profile;
}

export function createApplicationSettings(options = {}) {
  const profile = normalizeProfile(options.profile || 'compat');
  const settings = mergeSettings(
    PROFILE_DEFAULTS[profile],
    {
      env: process.env.NODE_ENV || 'development',
      poweredBy: false,
      json: { replacer: null, spaces: 0, bigint: 'error', worker: false },
      query: { maxKeys: profile === 'strict' ? 500 : 1_000 },
      requestId: {
        header: 'x-request-id',
        responseHeader: 'X-Request-Id',
        trustIncoming: true,
        maxLength: 128,
      },
      diagnostics: { historyLimit: 256 },
      metrics: { prefix: 'rawnode_http', maxRouteLabels: 1_024 },
      hooks: { errorPolicy: profile === 'compat' ? 'propagate' : 'isolate' },
      files: {},
    },
    options,
  );
  settings.profile = profile;
  return deepFreeze(settings);
}

export function profileDefaults(name) { return mergeSettings(PROFILE_DEFAULTS[normalizeProfile(name)]); }

export function legacySettingsFromConfiguration(configuration) {
  const value = configuration || PROFILE_DEFAULTS.compat;
  return {
    etag: value.etag === true,
    'json escape': value.jsonEscape === true,
    'strict route names': value.strictRouteNames === true,
    'strict routing': value.strictRouting === true,
    'strict versions': value.strictVersions === true,
    'automatic options': value.automaticOptions === true,
    'method not allowed': value.methodNotAllowed === true,
    'query max keys': Number(value.query?.maxKeys || (value.profile === 'strict' ? 500 : 1_000)),
    'request ids': value.requestIdHeader === true,
    'secure headers': value.secureHeaders === true,
    'freeze routes': value.freezeRoutes === true,
    'context storage': value.requestContext === true,
    metrics: value.observability === true,
    'event loop monitoring': value.eventLoopMonitoring === true,
  };
}

export const LEGACY_PROFILE_SETTINGS = Object.freeze(Object.fromEntries(
  Array.from(PROFILE_NAMES, (name) => [
    name,
    Object.freeze(legacySettingsFromConfiguration(PROFILE_DEFAULTS[name])),
  ]),
));

export { PROFILE_NAMES, PROFILE_DEFAULTS };
