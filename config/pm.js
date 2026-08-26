'use strict';

// config/pm.js
// RawNode PM application-side integration configuration.
// Daemon process definitions remain in rawnode.process.mjs.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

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

function list(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return Array.from(new Set(String(value).split(',').map((item) => item.trim()).filter(Boolean)));
}

const environment = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const production = environment === 'production';
const managed = process.env.RAWNODE_PM_MANAGED === '1';

export default {
  enabled: bool('RAWNODE_PM_ENABLED', true),
  strictConfig: bool('RAWNODE_PM_STRICT_CONFIG', production),
  failFast: bool('RAWNODE_PM_FAIL_FAST', production && managed),
  bootSummary: bool('RAWNODE_PM_BOOT_SUMMARY', true),

  // Leave undefined to use ~/.rawnode-pm (or the platform-specific equivalent).
  stateDir: process.env.RAWNODE_PM_HOME || undefined,

  runtime: {
    enabled: bool('RAWNODE_PM_RUNTIME', managed),
    required: bool('RAWNODE_PM_RUNTIME_REQUIRED', managed),

    // Keep false for RawNode's multi-protocol server. Declare readiness only
    // after HTTP, WebSocket, TCP, and UDP are truly usable.
    autoReadyAfterBoot: bool('RAWNODE_PM_AUTO_READY', false),
    autoReadyOnProtocols: bool('RAWNODE_PM_AUTO_READY_PROTOCOLS', false),
    requiredProtocols: list('RAWNODE_PM_READY_PROTOCOLS', []),

    captureSignals: bool('RAWNODE_PM_CAPTURE_SIGNALS', true),
    autoExit: bool('RAWNODE_PM_AUTO_EXIT', true),
    telemetryIntervalMs: int('RAWNODE_PM_TELEMETRY_INTERVAL', 2_000),
    eventLoopResolutionMs: int('RAWNODE_PM_EVENT_LOOP_RESOLUTION_MS', 20),
    healthTimeoutMs: int('RAWNODE_PM_RUNTIME_HEALTH_TIMEOUT_MS', 5_000),
    shutdownTimeoutMs: int('RAWNODE_PM_RUNTIME_SHUTDOWN_TIMEOUT_MS', 10_000),
    incidentDir: process.env.RAWNODE_PM_INCIDENT_DIR || 'storage/framework/pm/incidents',

    resources: {
      enabled: bool('RAWNODE_PM_REGISTER_RESOURCES', true),
      include: list('RAWNODE_PM_RESOURCES', [
        'http',
        'mongo',
        'redis',
        'cache',
        'session',
        'websocket',
        'tcp',
        'udp',
        'view',
        'events',
      ]),

      // Optional dependencies are reported as degraded without causing a worker
      // replacement. Put only hard application dependencies in this list.
      required: list('RAWNODE_PM_REQUIRED_RESOURCES', []),
    },

    tracking: {
      enabled: bool('RAWNODE_PM_AUTO_TRACK_SERVERS', true),
      http: bool('RAWNODE_PM_AUTO_TRACK_HTTP', true),
      protocolEvents: bool('RAWNODE_PM_TRACK_PROTOCOL_EVENTS', true),
    },
  },

  control: {
    enabled: bool('RAWNODE_PM_CONTROL', true),
    required: bool('RAWNODE_PM_CONTROL_REQUIRED', false),

    // Standalone `rnpm` already starts the daemon. Keep this false inside web
    // workers unless a custom application workflow explicitly needs it.
    autoStart: bool('RAWNODE_PM_CONTROL_AUTO_START', false),
    pingOnBoot: bool('RAWNODE_PM_CONTROL_PING_ON_BOOT', managed),

    timeoutMs: int('RAWNODE_PM_CONTROL_TIMEOUT_MS', 10_000),
    pingTimeoutMs: int('RAWNODE_PM_CONTROL_PING_TIMEOUT_MS', 750),
    startTimeoutMs: int('RAWNODE_PM_CONTROL_START_TIMEOUT_MS', 10_000),
    maxFrameBytes: int('RAWNODE_PM_CONTROL_MAX_FRAME_BYTES', 1024 * 1024),
  },

  commands: {
    enabled: bool('RAWNODE_PM_COMMANDS', true),
    tag: 'console.command',
  },

  events: {
    enabled: bool('RAWNODE_PM_EVENTS', true),
    forwardPackets: bool('RAWNODE_PM_FORWARD_PACKETS', true),
    forwardMetrics: bool('RAWNODE_PM_FORWARD_METRICS', false),
    forwardTypes: list('RAWNODE_PM_FORWARD_PACKET_TYPES', [
      'runtime:online',
      'runtime:ready',
      'runtime:draining',
      'runtime:drained',
      'runtime:shutdown-complete',
      'runtime:error',
      'runtime:health',
      'runtime:diagnostic-ready',
      'runtime:config-reloaded',
    ]),
    logRuntimeErrors: bool('RAWNODE_PM_LOG_RUNTIME_ERRORS', true),
  },

  readiness: {
    enabled: bool('RAWNODE_PM_READINESS', true),
    runtimeCritical: bool('RAWNODE_PM_READINESS_CRITICAL', managed),
    control: bool('RAWNODE_PM_CONTROL_READINESS', false),
    controlCritical: bool('RAWNODE_PM_CONTROL_READINESS_CRITICAL', false),
    timeoutMs: int('RAWNODE_PM_READINESS_TIMEOUT_MS', 5_000),
  },
};