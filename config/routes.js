'use strict';

// config/routes.js
// RawNode HTTP + WebSocket + TCP + UDP application-routing policy.
//
// Transport providers own sockets and protocol engines. This file configures
// route loading, compilation, runtime attachment, readiness and observability.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function value(name, fallback = undefined) {
  const current = process.env[name];
  if (current == null || current === '') return fallback;
  const normalized = String(current).trim();
  return normalized || fallback;
}

function bool(name, fallback = false) {
  const current = process.env[name];
  if (current == null || current === '') return fallback;
  if (typeof current === 'boolean') return current;
  const normalized = String(current).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(process.env[name]);
  return Number.isSafeInteger(number) && number >= min && number <= max
    ? number
    : fallback;
}

function csv(name, fallback = []) {
  const current = process.env[name];
  if (current == null || current === '') return fallback.slice();
  return Array.from(new Set(
    String(current)
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  ));
}

function binding(name) {
  return csv(name, []);
}

const environment = String(
  process.env.APP_ENV
    || process.env.NODE_ENV
    || 'development',
).toLowerCase();
const production = environment === 'production';
const testing = environment === 'test';
const profile = value(
  'ROUTES_PROFILE',
  production ? 'production' : testing ? 'test' : 'development',
);

const enabled = bool('ROUTES_ENABLED', true);
const required = bool('ROUTES_REQUIRED', production);
const strictFamily = ['production', 'enterprise', 'strict'].includes(String(profile).toLowerCase());

export default Object.freeze({
  enabled,
  required,
  environment,
  production,
  profile,

  failFast: bool('ROUTES_FAIL_FAST', strictFamily),
  strictConfig: bool('ROUTES_STRICT_CONFIG', strictFamily),
  freeze: bool('ROUTES_FREEZE', strictFamily),
  bootSummary: bool('ROUTES_BOOT_SUMMARY', environment !== 'test'),

  duplicatePolicy: value('ROUTES_DUPLICATE_POLICY', 'error'),
  detectGlobalNameConflicts: bool('ROUTES_GLOBAL_NAME_CONFLICTS', true),
  disabledProtocolPolicy: value('ROUTES_DISABLED_PROTOCOL_POLICY', 'skip'),
  expectedFingerprint: value('ROUTES_EXPECTED_FINGERPRINT'),

  // First Principle Lab currently owns an HTTP-only public surface.
  // Enable a protocol explicitly when its application route file and every
  // imported controller, middleware, schema, and policy are present.
  protocols: Object.freeze({
    http: bool('ROUTES_HTTP_ENABLED', true),
    ws: bool('ROUTES_WS_ENABLED', false),
    tcp: bool('ROUTES_TCP_ENABLED', false),
    udp: bool('ROUTES_UDP_ENABLED', false),
  }),

  // Optional framework route files loaded before the canonical files below.
  // docs.js preserves the current RawNode convention in which documentation
  // routes register before routes/web.js.
  bootstrapFiles: Object.freeze([
    Object.freeze({
      protocol: 'http',
      file: value('ROUTES_DOCS_FILE', 'routes/docs.js'),
      required: bool('ROUTES_DOCS_REQUIRED', false),
      enabled: bool('ROUTES_DOCS_ENABLED', false),
    }),
  ]),

  files: Object.freeze({
    // RouteServerServiceProvider is now the canonical owner of routes/web.js.
    // Set ROUTES_MANAGE_HTTP_FILE=false only when another provider imports it.
    http: Object.freeze({
      file: value('ROUTES_HTTP_FILE', 'routes/web.js'),
      required: bool('ROUTES_HTTP_REQUIRED', required),
      managed: bool('ROUTES_MANAGE_HTTP_FILE', true),
    }),
    ws: Object.freeze({
      file: value('ROUTES_WS_FILE', 'routes/ws.js'),
      required: bool('ROUTES_WS_REQUIRED', false),
      managed: true,
    }),
    tcp: Object.freeze({
      file: value('ROUTES_TCP_FILE', 'routes/tcp.js'),
      required: bool('ROUTES_TCP_REQUIRED', false),
      managed: true,
    }),
    udp: Object.freeze({
      file: value('ROUTES_UDP_FILE', 'routes/udp.js'),
      required: bool('ROUTES_UDP_REQUIRED', false),
      managed: true,
    }),
  }),

  middleware: Object.freeze({
    maxDepth: int('ROUTES_MIDDLEWARE_MAX_DEPTH', 128, 1, 1_024),
    timeoutMs: int('ROUTES_MIDDLEWARE_TIMEOUT_MS', 30_000, 0, 600_000),
  }),

  limits: Object.freeze({
    routeTimeoutMs: int('ROUTES_TIMEOUT_MS', 30_000, 0, 600_000),
    wsPayloadBytes: int('ROUTES_WS_MAX_PAYLOAD_BYTES', 512 * 1024, 1),
    tcpPayloadBytes: int('ROUTES_TCP_MAX_PAYLOAD_BYTES', 1024 * 1024, 1),
    udpPayloadBytes: int('ROUTES_UDP_MAX_PAYLOAD_BYTES', 256 * 1024, 1),
    udpResponseBytes: int('ROUTES_UDP_MAX_RESPONSE_BYTES', 256 * 1024, 0),
  }),

  lifecycle: Object.freeze({
    bootTimeoutMs: int('ROUTES_BOOT_TIMEOUT_MS', 30_000, 1, 600_000),
    reloadTimeoutMs: int('ROUTES_RELOAD_TIMEOUT_MS', 30_000, 1, 600_000),
    rollbackTimeoutMs: int('ROUTES_ROLLBACK_TIMEOUT_MS', 5_000, 1, 120_000),
    idleTimeoutMs: int('ROUTES_IDLE_TIMEOUT_MS', 30_000, 0, 600_000),
    shutdownTimeoutMs: int('ROUTES_SHUTDOWN_TIMEOUT_MS', 15_000, 1, 600_000),
    throwOnShutdownError: bool('ROUTES_THROW_ON_SHUTDOWN_ERROR', false),
  }),

  provider: Object.freeze({
    doctorOnBoot: bool('ROUTES_DOCTOR_ON_BOOT', strictFamily),
    doctorDeepOnBoot: bool('ROUTES_DOCTOR_DEEP_ON_BOOT', strictFamily),
    doctorFailFast: bool('ROUTES_DOCTOR_FAIL_FAST', strictFamily),
    rollbackOnBootFailure: bool('ROUTES_ROLLBACK_ON_BOOT_FAILURE', true),
  }),

  readiness: Object.freeze({
    enabled: bool('ROUTES_READINESS', true),
    critical: bool('ROUTES_READINESS_CRITICAL', required || production),
    timeoutMs: int('ROUTES_READINESS_TIMEOUT_MS', 2_000, 1, 60_000),
    name: value('ROUTES_READINESS_NAME', 'protocol.routes'),
    liveness: bool('ROUTES_LIVENESS', true),
    livenessName: value('ROUTES_LIVENESS_NAME', 'protocol.routes.liveness'),
  }),

  observability: Object.freeze({
    enabled: bool('ROUTES_METRICS', true),
    prefix: value('ROUTES_METRICS_PREFIX', 'rawnode_routes'),
    maxRoutes: int('ROUTES_METRICS_MAX_ROUTES', 2_048, 16, 100_000),
  }),

  moduleLoading: Object.freeze({
    /*
     * auto: invoke plain-function registrars, but never classes or facades.
     * explicit: invoke only registerRoutes or defineRoutes()-marked defaults.
     * ignore: route files are side-effect-only modules.
     */
    defaultExportPolicy: value(
      'ROUTES_DEFAULT_EXPORT_POLICY',
      'auto',
    ),
  }),

  security: Object.freeze({
    enforceRoot: bool('ROUTES_ENFORCE_ROOT', production),
    allowAbsolutePaths: bool('ROUTES_ALLOW_ABSOLUTE_PATHS', false),
    allowedExtensions: Object.freeze(csv('ROUTES_ALLOWED_EXTENSIONS', ['.js', '.mjs'])),
    maxPathBytes: int('ROUTES_MAX_PATH_BYTES', 4_096, 64, 65_536),
    maxRouteFiles: int('ROUTES_MAX_FILES', 16, 1, 1_024),
  }),

  runtimeLifecycle: Object.freeze({
    websocket: Object.freeze({
      // Compile routes/ws.js without forcing WebSocket engine construction.
      deferred: bool('ROUTES_WS_DEFER_RUNTIME', true),
      observeManager: bool('ROUTES_WS_OBSERVE_MANAGER', true),
      attachTimeoutMs: int('ROUTES_WS_ATTACH_TIMEOUT_MS', 15_000, 1, 600_000),
      requireIdentityMatch: bool('ROUTES_WS_REQUIRE_RUNTIME_IDENTITY', true),
      historyLimit: int('ROUTES_WS_ATTACHMENT_HISTORY', 32, 1, 1_024),
    }),
  }),

  runtimeBindings: Object.freeze({
    http: Object.freeze(binding('ROUTES_HTTP_RUNTIME_BINDINGS')),
    wsManager: Object.freeze(binding('ROUTES_WS_MANAGER_BINDINGS')),
    ws: Object.freeze(binding('ROUTES_WS_RUNTIME_BINDINGS')),
    tcpEvents: Object.freeze(binding('ROUTES_TCP_EVENTS_RUNTIME_BINDINGS')),
    tcpRpc: Object.freeze(binding('ROUTES_TCP_RPC_RUNTIME_BINDINGS')),
    udp: Object.freeze(binding('ROUTES_UDP_RUNTIME_BINDINGS')),
  }),

  development: Object.freeze({
    reload: bool('ROUTES_RELOAD', !production),

    // The current HTTP route registry is append-only during application boot.
    // Keep HTTP reload disabled unless a future registry supports atomic swap.
    reloadHttp: bool('ROUTES_RELOAD_HTTP', false),

    // Bootstrap files are likewise not re-imported by default.
    reloadBootstrapFiles: bool('ROUTES_RELOAD_BOOTSTRAP_FILES', false),
  }),

  commands: Object.freeze({
    enabled: bool('ROUTES_REGISTER_COMMANDS', true),
  }),

  // Application-owned middleware aliases are additive and may be provided in a
  // local config override. Environment variables intentionally do not carry
  // executable middleware references.
  middlewareAliases: Object.freeze({}),
  protocolMiddlewareAliases: Object.freeze({}),
});
