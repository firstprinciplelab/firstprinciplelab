'use strict';

// config/tcp.js
// Optional structured configuration. Every value may still be overridden by
// RAWNODE_TCP_* / TCP_* environment variables in TcpServiceProvider.

const production = (process.env.APP_ENV || process.env.NODE_ENV) === 'production';

export default {
  enabled: process.env.TCP_ENABLED !== 'false',
  required: process.env.TCP_REQUIRED === 'true',
  profile: process.env.TCP_PROFILE || (production ? 'enterprise' : 'compat'),
  default: process.env.TCP_CONNECTION || 'default',

  // Registration stays socket-lazy. Set these explicitly only for processes
  // that own TCP listeners/clients.
  eagerPrepare: process.env.TCP_EAGER_PREPARE === 'true',
  autoStart: process.env.TCP_AUTO_START === 'true',
  failFast: process.env.TCP_FAIL_FAST
    ? process.env.TCP_FAIL_FAST === 'true'
    : production,
  strictConfig: process.env.TCP_STRICT_CONFIG
    ? process.env.TCP_STRICT_CONFIG === 'true'
    : production,
  healthCheckOnBoot: process.env.TCP_HEALTH_CHECK_ON_BOOT === 'true',
  bootSummary: process.env.TCP_BOOT_SUMMARY !== 'false',

  readiness: {
    enabled: process.env.TCP_READINESS !== 'false',
    critical: process.env.TCP_READINESS_CRITICAL === 'true',
    timeoutMs: Number(process.env.TCP_READINESS_TIMEOUT_MS || 2_000),
  },

  lifecycle: {
    prepareTimeoutMs: Number(process.env.TCP_PREPARE_TIMEOUT_MS || 10_000),
    listenTimeoutMs: Number(process.env.TCP_LISTEN_TIMEOUT_MS || 15_000),
    connectTimeoutMs: Number(process.env.TCP_CONNECT_TIMEOUT_MS || 15_000),
    shutdownTimeoutMs: Number(process.env.TCP_SHUTDOWN_TIMEOUT_MS || 10_000),
    forceCloseTimeoutMs: Number(process.env.TCP_FORCE_CLOSE_TIMEOUT_MS || 2_000),
  },

  events: {
    enabled: process.env.TCP_EVENTS !== 'false',
    bridge: process.env.TCP_EVENT_BRIDGE !== 'false',
    prefix: process.env.TCP_EVENT_PREFIX || 'tcp',
    legacy: process.env.TCP_LEGACY_EVENTS !== 'false',
    legacyPayloads: process.env.TCP_LEGACY_PAYLOAD_EVENTS
      ? process.env.TCP_LEGACY_PAYLOAD_EVENTS === 'true'
      : !production,
  },

  diagnostics: {
    enabled: process.env.TCP_DIAGNOSTICS !== 'false',
    registerCommands: process.env.TCP_REGISTER_COMMANDS !== 'false',
    redact: true,
  },

  connections: {
    default: {
      type: process.env.TCP_TYPE || 'server',
      skin: process.env.TCP_SKIN || 'socket',
      host: process.env.TCP_HOST || '0.0.0.0',
      port: Number(process.env.TCP_PORT || 7_070),

      // For a production TLS listener:
      // type: 'secure',
      // tls: {
      //   key: process.env.TCP_TLS_KEY,
      //   cert: process.env.TCP_TLS_CERT,
      //   ca: process.env.TCP_TLS_CA || undefined,
      //   minVersion: 'TLSv1.2',
      // },
      // mtls: { required: process.env.TCP_MTLS_REQUIRED === 'true' },
    },

    // Named outbound RPC client example:
    // billing: {
    //   type: 'rpc-client',
    //   host: process.env.TCP_BILLING_HOST || '127.0.0.1',
    //   port: Number(process.env.TCP_BILLING_PORT || 7_071),
    //   autoConnect: process.env.TCP_BILLING_AUTO_CONNECT === 'true',
    //   client: {
    //     type: 'secure',
    //     connectTimeoutMs: 10_000,
    //     tls: {
    //       rejectUnauthorized: true,
    //       ca: process.env.TCP_BILLING_CA || undefined,
    //       servername: process.env.TCP_BILLING_SERVERNAME || undefined,
    //     },
    //   },
    // },
  },
};