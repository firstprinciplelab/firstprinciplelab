'use strict';

// config/unified.js
//
// RawNode Unified provider + runtime policy. Environment values are read once
// during config loading. The service provider performs canonical runtime
// normalization and asynchronous TLS material loading during provider init.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return Array.from(new Set(
    String(value).split(',').map((entry) => entry.trim()).filter(Boolean),
  ));
}

function value(name, fallback = undefined) {
  const current = process.env[name];
  if (current == null || current === '') return fallback;
  return String(current).trim();
}

function trust(name, fallback = false) {
  const current = value(name, undefined);
  if (current === undefined) return fallback;
  const normalized = current.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return Object.freeze(Array.from(new Set(
    current.split(',').map((entry) => entry.trim()).filter(Boolean),
  )));
}

const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = environment === 'production';
const profile = value('UNIFIED_PROFILE', value('APP_PROFILE', production ? 'enterprise' : 'compat'));
const autoStart = bool('UNIFIED_AUTO_START', false);
const required = bool('UNIFIED_REQUIRED', production && autoStart);

const listen = Object.freeze({
  host: value('UNIFIED_HOST', value('HOST', '127.0.0.1')),
  port: int('UNIFIED_PORT', int('PORT', 3000, 0, 65_535), 0, 65_535),
  backlog: int('UNIFIED_BACKLOG', 511, 1, 65_535),
  ipv6Only: bool('UNIFIED_IPV6_ONLY', false),
  reusePort: bool('UNIFIED_REUSE_PORT', false),
  reuseAddr: bool('UNIFIED_REUSE_ADDR', true),
});

const lifecycle = Object.freeze({
  startupTimeoutMs: int('UNIFIED_STARTUP_TIMEOUT_MS', 30_000, 1, 600_000),
  shutdownTimeoutMs: int('UNIFIED_SHUTDOWN_TIMEOUT_MS', 15_000, 1, 600_000),
  forceCloseTimeoutMs: int('UNIFIED_FORCE_CLOSE_TIMEOUT_MS', 2_000, 0, 120_000),
  providerShutdownTimeoutMs: int('UNIFIED_PROVIDER_SHUTDOWN_TIMEOUT_MS', 18_000, 1, 900_000),
  force: bool('UNIFIED_FORCE_CLOSE', true),
  closeExternal: bool('UNIFIED_CLOSE_EXTERNAL', false),
  throwOnShutdownError: bool('UNIFIED_THROW_ON_SHUTDOWN_ERROR', false),
});

const tlsEnabled = bool('UNIFIED_TLS_ENABLED', false);

export default Object.freeze({
  enabled: bool('UNIFIED_ENABLED', true),
  required,
  autoStart,
  profile,
  strictConfig: bool('UNIFIED_STRICT_CONFIG', production),
  failFast: bool('UNIFIED_FAIL_FAST', production || required),
  bootSummary: bool('UNIFIED_BOOT_SUMMARY', environment !== 'test'),

  listen,

  // Backward-compatible listen aliases consumed by older bootstraps.
  host: listen.host,
  port: listen.port,
  backlog: listen.backlog,
  ipv6Only: listen.ipv6Only,
  reusePort: listen.reusePort,
  reuseAddr: listen.reuseAddr,

  protocols: Object.freeze({
    http: bool('UNIFIED_HTTP', true),
    websocket: bool('UNIFIED_WEBSOCKET', true),
    tcp: bool('UNIFIED_TCP', true),
    udp: bool('UNIFIED_UDP', true),
  }),

  startup: Object.freeze({
    atomic: true,
    maxPortAttempts: int(
      'UNIFIED_PORT_ATTEMPTS',
      int('UNIFIED_EPHEMERAL_PORT_RETRIES', 10, 1, 128),
      1,
      128,
    ),
    ephemeralPortRetries: int(
      'UNIFIED_EPHEMERAL_PORT_RETRIES',
      int('UNIFIED_PORT_ATTEMPTS', 10, 1, 128),
      1,
      128,
    ),
    optionalProtocols: Object.freeze(csv('UNIFIED_OPTIONAL_PROTOCOLS', [])),
    rollbackTimeoutMs: int('UNIFIED_ROLLBACK_TIMEOUT_MS', 2_000, 1, 120_000),
  }),

  classification: Object.freeze({
    timeoutMs: int('UNIFIED_SNIFF_TIMEOUT_MS', 300, 0, 60_000),
    maxBytes: int('UNIFIED_SNIFF_MAX_BYTES', 64, 8, 65_536),
    ambiguous: value(
      'UNIFIED_AMBIGUOUS_PROTOCOL',
      ['enterprise', 'production', 'safe', 'strict'].includes(profile) ? 'reject' : 'tcp',
    ),
    detectors: Object.freeze([]),
  }),

  lifecycle,
  shutdown: Object.freeze({
    timeoutMs: lifecycle.shutdownTimeoutMs,
    forceCloseTimeoutMs: lifecycle.forceCloseTimeoutMs,
    force: lifecycle.force,
    closeExternal: lifecycle.closeExternal,
  }),

  proxyProtocol: Object.freeze({
    enabled: bool('UNIFIED_PROXY_PROTOCOL', false),
    required: bool('UNIFIED_PROXY_PROTOCOL_REQUIRED', false),
    trusted: trust('UNIFIED_TRUSTED_PROXIES', false),
    maxHeaderBytes: int('UNIFIED_PROXY_MAX_HEADER_BYTES', 536, 16, 65_536),
  }),

  tls: Object.freeze({
    enabled: tlsEnabled,

    // Direct PEM/Buffer material may be supplied programmatically through
    // tls.options. Paths are loaded with node:fs/promises during provider init.
    options: null,
    keyPath: value('UNIFIED_TLS_KEY_PATH'),
    certPath: value('UNIFIED_TLS_CERT_PATH'),
    caPath: value('UNIFIED_TLS_CA_PATH'),
    caPaths: Object.freeze(csv('UNIFIED_TLS_CA_PATHS', [])),
    pfxPath: value('UNIFIED_TLS_PFX_PATH'),
    maxMaterialBytes: int('UNIFIED_TLS_MAX_MATERIAL_BYTES', 1024 * 1024, 1, 64 * 1024 * 1024),
    passphrase: value('UNIFIED_TLS_PASSPHRASE'),
    minVersion: value('UNIFIED_TLS_MIN_VERSION', 'TLSv1.2'),
    maxVersion: value('UNIFIED_TLS_MAX_VERSION'),
    ciphers: value('UNIFIED_TLS_CIPHERS'),
    honorCipherOrder: bool('UNIFIED_TLS_HONOR_CIPHER_ORDER', true),
    requestCert: bool('UNIFIED_TLS_REQUEST_CERT', false),
    rejectUnauthorized: bool('UNIFIED_TLS_REJECT_UNAUTHORIZED', false),
    alpnProtocols: Object.freeze(csv('UNIFIED_ALPN_PROTOCOLS', ['http/1.1', 'rawnode-tcp/1'])),
    unknownAlpn: value('UNIFIED_UNKNOWN_ALPN', 'reject'),
  }),

  http2: Object.freeze({
    enabled: bool('UNIFIED_HTTP2_ENABLED', false),
    // Inject a first-party HTTP/2 server programmatically. enabled=true without
    // a server is rejected by the provider doctor.
    server: null,
  }),

  stun: Object.freeze({
    enabled: bool('UNIFIED_STUN_ENABLED', false),
  }),

  // Applied only when Unified creates its own UDP runtime. Reused runtimes keep
  // the policy already normalized by UdpServiceProvider.
  udp: Object.freeze({
    handshake: Object.freeze({
      mode: value('UNIFIED_UDP_HANDSHAKE_MODE'),
      secret: value(
        'UNIFIED_UDP_HANDSHAKE_SECRET',
        value('UDP_HANDSHAKE_SECRET', value('APP_KEY')),
      ),
    }),
  }),

  observability: Object.freeze({
    enabled: bool('UNIFIED_METRICS', true),
    prefix: value('UNIFIED_METRICS_PREFIX', 'rawnode_unified'),
    historyLimit: int('UNIFIED_DIAGNOSTICS_HISTORY', 256, 0, 100_000),
    eventLoopMonitoring: bool('UNIFIED_EVENT_LOOP_MONITORING', true),
    eventLoopResolutionMs: int('UNIFIED_EVENT_LOOP_RESOLUTION_MS', 20, 1, 1_000),
  }),

  integration: Object.freeze({
    reuseHttpRuntime: bool('UNIFIED_REUSE_HTTP_RUNTIME', true),
    reuseWebSocketRuntime: bool('UNIFIED_REUSE_WS_RUNTIME', true),
    reuseTcpRuntime: bool('UNIFIED_REUSE_TCP_RUNTIME', true),
    reuseUdpRuntime: bool('UNIFIED_REUSE_UDP_RUNTIME', true),
    requireExistingRuntimes: bool('UNIFIED_REQUIRE_EXISTING_RUNTIMES', production),
    requireHttpRuntime: bool('UNIFIED_REQUIRE_HTTP_RUNTIME', true),
    rejectStandaloneListeners: bool('UNIFIED_REJECT_STANDALONE_LISTENERS', true),
    enforceSameNumericPort: bool('UNIFIED_ENFORCE_SAME_PORT', true),
    enforceProtocolProfiles: bool('UNIFIED_ENFORCE_PROTOCOL_PROFILES', production),
    bridgeEvents: bool('UNIFIED_BRIDGE_EVENTS', true),
    bridgeClassificationEvents: bool('UNIFIED_BRIDGE_CLASSIFICATION_EVENTS', false),
    exposeApplicationHelpers: bool('UNIFIED_APPLICATION_HELPERS', true),
    bindings: Object.freeze({
      http: Object.freeze(csv('UNIFIED_HTTP_BINDINGS', [
        'http.server.runtime', 'http.runtime', 'http.application', 'http.app',
      ])),
      websocket: Object.freeze(csv('UNIFIED_WS_BINDINGS', ['ws', 'websocket', 'io'])),
      tcp: Object.freeze(csv('UNIFIED_TCP_BINDINGS', ['tcp', 'tcp.io', 'io.tcp'])),
      udp: Object.freeze(csv('UNIFIED_UDP_BINDINGS', ['udp', 'udp.app', 'udp.router'])),
    }),
  }),

  readiness: Object.freeze({
    enabled: bool('UNIFIED_READINESS', true),
    name: value('UNIFIED_READINESS_NAME', 'unified.transport'),
    critical: bool('UNIFIED_READINESS_CRITICAL', required || autoStart),
    timeoutMs: int('UNIFIED_READINESS_TIMEOUT_MS', 2_000, 1, 120_000),
    requireListening: bool('UNIFIED_READINESS_REQUIRE_LISTENING', autoStart),
    liveness: bool('UNIFIED_LIVENESS', true),
    livenessName: value('UNIFIED_LIVENESS_NAME', 'unified.liveness'),
  }),

  signals: Object.freeze({
    enabled: bool('UNIFIED_MANAGE_SIGNALS', bool('UNIFIED_HANDLE_SIGNALS', false)),
    signals: Object.freeze(csv('UNIFIED_SIGNALS', csv('UNIFIED_SHUTDOWN_SIGNALS', ['SIGINT', 'SIGTERM']))),
    timeoutMs: int('UNIFIED_SIGNAL_TIMEOUT_MS', lifecycle.shutdownTimeoutMs, 1, 900_000),
    force: bool('UNIFIED_SIGNAL_FORCE', true),
    setExitCode: bool('UNIFIED_SIGNAL_SET_EXIT_CODE', true),
    exit: bool('UNIFIED_SIGNAL_EXIT', bool('UNIFIED_SIGNAL_FORCE_EXIT', false)),
  }),

  diagnostics: Object.freeze({
    enabled: bool('UNIFIED_DIAGNOSTICS', true),
    registerCommands: bool('UNIFIED_REGISTER_COMMANDS', true),
    strictProduction: bool('UNIFIED_STRICT_PRODUCTION', production),
    doctorOnBoot: bool('UNIFIED_DOCTOR_ON_BOOT', production || autoStart || required),
    doctorDeepOnBoot: bool('UNIFIED_DOCTOR_DEEP_ON_BOOT', false),
    healthCheckOnBoot: bool('UNIFIED_HEALTH_CHECK_ON_BOOT', autoStart),
    eagerResolve: bool('UNIFIED_EAGER_RESOLVE', autoStart),
  }),
});