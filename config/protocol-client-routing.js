'use strict';

function bool(name, fallback) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}
function integer(name, fallback, minimum, maximum) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.floor(value)));
}

export default Object.freeze({
  enabled: bool('PROTOCOL_CLIENT_ROUTING_ENABLED', true),
  strictManifest: bool('PROTOCOL_CLIENT_ROUTING_STRICT_MANIFEST', true),
  requireFingerprint: bool('PROTOCOL_CLIENT_ROUTING_REQUIRE_FINGERPRINT', false),
  limits: Object.freeze({
    maxRoutes: integer('PROTOCOL_CLIENT_ROUTING_MAX_ROUTES', 4096, 1, 100000),
    middlewareDepth: integer('PROTOCOL_CLIENT_ROUTING_MIDDLEWARE_DEPTH', 32, 1, 256),
    middlewareTimeoutMs: integer('PROTOCOL_CLIENT_ROUTING_MIDDLEWARE_TIMEOUT_MS', 5000, 0, 300000),
    maxManifestBytes: integer('PROTOCOL_CLIENT_ROUTING_MAX_MANIFEST_BYTES', 2 * 1024 * 1024, 1024, 64 * 1024 * 1024),
  }),
  tcp: Object.freeze({
    enabled: bool('TCP_CLIENT_ROUTING_ENABLED', true),
    protocolVersion: process.env.TCP_CLIENT_PROTOCOL_VERSION || '1.0.0',
  }),
  udp: Object.freeze({
    enabled: bool('UDP_CLIENT_ROUTING_ENABLED', true),
    protocolVersion: process.env.UDP_CLIENT_PROTOCOL_VERSION || '1.0.0',
  }),
  http: Object.freeze({
    enabled: bool('HTTP_CLIENT_ROUTING_ENABLED', true),
  }),
  diagnostics: Object.freeze({
    enabled: bool('PROTOCOL_CLIENT_ROUTING_DIAGNOSTICS', true),
    historyLimit: integer('PROTOCOL_CLIENT_ROUTING_HISTORY_LIMIT', 128, 0, 4096),
  }),
});
