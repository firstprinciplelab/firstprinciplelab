'use strict';

import { ContainerSecurityCapability } from './ContainerSecurityCapability.js';
import { deepGet, redact, safeCall, safeResolve } from '../support/safe.js';

const DEFINITIONS = Object.freeze([
  definition('auth', ['auth', 'auth.manager'], { critical: true, controls: ['identity', 'authentication', 'mfa', 'credential-throttling'], requiredIn: ['production', 'strict', 'fips'], actions: {
    invalidateSubject: async (service, context) => invokeAny(service, ['logoutOtherDevices', 'revokeUser', 'invalidateUser', 'forgetUser'], context.subject?.id || context.userId, context),
  }}),
  definition('access', ['access', 'gate', 'auth.gate'], { critical: true, controls: ['authorization', 'rbac', 'abac', 'policies'], requiredIn: ['production', 'strict', 'fips'], actions: {
    invalidateSubject: async (service, context) => invokeAny(service, ['forgetUser', 'invalidateUser', 'flushUser', 'clearUserCache'], context.subject?.id || context.userId, context),
    invalidateTenant: async (service, context) => invokeAny(service, ['forgetTenant', 'invalidateTenant', 'flushTenant', 'clearTenantCache'], context.tenant?.id || context.tenantId, context),
  }}),
  definition('jwt', ['jwt', 'jwt.runtime', 'jwt.manager'], { critical: true, controls: ['token-verification', 'key-rotation', 'revocation', 'jwe', 'dpop'], actions: {
    invalidateSubject: async (service, context, options) => {
      const subject = context.subject?.id || context.userId || context.subjectId;
      const runtime = service?.revocation ? service : safeResolveObject(service, ['runtime', 'manager']);
      if (!subject || !runtime?.revocation?.revokeSubjectBefore) return { supported: false, reason: 'subject-or-revocation-unavailable' };
      return { supported: true, result: await runtime.revocation.revokeSubjectBefore(subject, options.timestamp || Math.floor(Date.now() / 1000), { issuer: context.token?.issuer, tenant: context.tenant?.id, ttl: options.ttl }) };
    },
    revokeToken: async (service, context, options) => {
      const runtime = service?.revocation ? service : safeResolveObject(service, ['runtime', 'manager']);
      if (!runtime?.revocation?.revoke || !context.token) return { supported: false };
      return { supported: true, result: await runtime.revocation.revoke(context.token, options) };
    },
  }, analyze: analyzeJwt, keys: jwtKeys }),
  definition('session', ['session', 'session.manager'], { critical: true, controls: ['sessions', 'csrf', 'cookie-policy', 'session-revocation'], actions: {
    invalidateSubject: async (service, context, options) => {
      const id = context.subject?.id || context.userId || context.subjectId;
      if (!id || typeof service?.destroyUserSessions !== 'function') return { supported: false };
      return { supported: true, result: await service.destroyUserSessions(id, { reason: options.reason || 'security_incident', broadcast: true }) };
    },
    invalidateTenant: async (service, context, options) => {
      const id = context.tenant?.id || context.tenantId;
      if (!id || typeof service?.destroyTenantSessions !== 'function') return { supported: false };
      return { supported: true, result: await service.destroyTenantSessions(id, { reason: options.reason || 'security_incident', broadcast: true }) };
    },
    invalidateSession: async (service, context, options) => {
      const id = context.session?.id || context.sessionId;
      if (!id || typeof service?.destroy !== 'function') return { supported: false };
      return { supported: true, result: await service.destroy(id, { reason: options.reason || 'security_incident', broadcast: true }) };
    },
  }, analyze: analyzeSession, keys: sessionKeys }),
  definition('hash', ['hash', 'hash.manager', 'hasher', 'auth.hasher'], { critical: true, controls: ['password-kdf', 'pepper-rotation', 'secret-compare'], requiredIn: ['production', 'strict', 'fips'], analyze: analyzeHash, keys: hashKeys }),
  definition('http', ['http.server.manager', 'http.manager', 'http', 'Kernel'], { critical: true, controls: ['security-headers', 'cors', 'trusted-proxy', 'request-limits', 'rate-limits'], requiredIn: ['production', 'strict', 'fips'], analyze: analyzeHttp }),
  definition('websocket', ['websocket', 'ws', 'ws.server', 'websocket.server'], { controls: ['origin-policy', 'handshake-limits', 'frame-limits', 'connection-admission'], actions: {
    disconnectSubject: async (service, context, options) => invokeAny(service, ['disconnectUser', 'closeUser', 'evictUser', 'disconnectSubject'], context.subject?.id || context.userId, options.reason || 'security_incident'),
    disconnectTenant: async (service, context, options) => invokeAny(service, ['disconnectTenant', 'closeTenant', 'evictTenant'], context.tenant?.id || context.tenantId, options.reason || 'security_incident'),
    disconnectConnection: async (service, context, options) => invokeAny(service, ['disconnect', 'closeConnection', 'evict'], context.connectionId || context.transport?.connectionId, options.reason || 'security_incident'),
  }, analyze: analyzeRealtime }),
  definition('tcp', ['tcp', 'tcp.server', 'tcp.manager'], { controls: ['peer-admission', 'transport-encryption', 'connection-limits', 'backpressure'], actions: realtimeActions(), analyze: analyzeRealtime }),
  definition('udp', ['udp', 'udp.server', 'udp.manager'], { controls: ['peer-admission', 'packet-limits', 'replay-protection', 'memory-budget'], actions: realtimeActions(), analyze: analyzeRealtime }),
  definition('unified', ['unified', 'unified.server', 'unified.manager'], { controls: ['cross-protocol-classification', 'tls', 'proxy-protocol', 'atomic-startup'], analyze: analyzeUnified }),
  definition('config', ['config', 'config.kernel'], { critical: true, controls: ['signed-patches', 'secret-redaction', 'drift-detection', 'last-known-good'], requiredIn: ['strict', 'fips'], analyze: analyzeConfig, keys: configKeys }),
  definition('dotenv', ['dotenv', 'dotenv.manager'], { controls: ['environment-layering', 'secret-policy', 'duplicate-detection'], analyze: analyzeDotenv }),
  definition('logger', ['logger', 'log'], { critical: true, controls: ['redaction', 'audit-delivery', 'safe-serialization'], requiredIn: ['production', 'strict', 'fips'], analyze: analyzeLogger }),
  definition('events', ['events', 'event.dispatcher'], { critical: true, controls: ['security-events', 'durability', 'pubsub'], requiredIn: ['production', 'strict', 'fips'] }),
  definition('cache', ['cache', 'cache.repository', 'cache.manager'], { controls: ['distributed-locks', 'fencing', 'namespace-isolation'], actions: {
    invalidateSubject: async (service, context) => invokeAny(service, ['forgetTag', 'flushTag', 'invalidateTag'], `user:${context.subject?.id || context.userId}`),
    invalidateTenant: async (service, context) => invokeAny(service, ['forgetTag', 'flushTag', 'invalidateTag'], `tenant:${context.tenant?.id || context.tenantId}`),
  }}),
  definition('view', ['view', 'view.security', 'view.manager'], { controls: ['trusted-html', 'url-policy', 'csp-nonce'], analyze: analyzeView }),
  definition('fs', ['fs', 'storage', 'filesystem'], { controls: ['path-confinement', 'symlink-policy', 'integrity', 'streaming-backpressure'], analyze: analyzeFs }),
  definition('validator', ['validator.manager', 'validator'], { controls: ['input-limits', 'blocked-keys', 'cooperative-validation'], requiredIn: ['strict', 'fips'], analyze: analyzeValidator }),
  definition('rawmongo', ['rawmongo', 'mongo', 'database', 'db'], { controls: ['wire-protocol-limits', 'topology-selection', 'operation-deadlines', 'pool-backpressure'] }),
  definition('live', ['live', 'live.manager'], { controls: ['action-allowlists', 'room-policy', 'state-locks', 'navigation-policy'], actions: realtimeActions(), analyze: analyzeLive }),
  definition('sdspa', ['sdspa', 'sdspa.manager'], { controls: ['same-origin', 'asset-integrity', 'module-policy', 'inline-script-policy'], analyze: analyzeSdspa }),
  definition('editor', ['editor', 'editor.manager'], { controls: ['document-authorization', 'operation-integrity', 'outbox', 'collaboration-policy'] }),
  definition('payment', ['payment', 'payment.manager'], { controls: ['idempotency', 'webhook-verification', 'ledger-integrity', 'reconciliation'] }),
  definition('phone', ['phone', 'phone.manager'], { controls: ['recipient-fingerprints', 'verification', 'suppression', 'webhook-verification'] }),
  definition('mail', ['mail', 'mailer', 'mail.manager'], { controls: ['suppression', 'deliverability-policy', 'webhook-verification', 'safe-preview'] }),
  definition('bson', ['bson', 'bson.runtime'], { controls: ['document-limits', 'iterative-codec', 'memory-leases', 'worker-bounds'] }),
  definition('console', ['console.manager', 'console'], { controls: ['command-integrity', 'destructive-confirmation', 'environment-policy', 'runtime-start-guard'] }),
]);

export function createBuiltInCapabilities(app, options = {}) {
  const include = options.include ? new Set(options.include) : null;
  const exclude = new Set(options.exclude || []);
  return DEFINITIONS
    .filter((entry) => (!include || include.has(entry.id)) && !exclude.has(entry.id))
    .map((entry) => new ContainerSecurityCapability(app, entry));
}

export function registerBuiltInCapabilities(registry, app, options = {}) {
  return registry.registerMany(createBuiltInCapabilities(app, options), { duplicate: options.duplicate || 'ignore' });
}

function definition(id, serviceKeys, options = {}) {
  return Object.freeze({ id, module: id, serviceKeys, optional: !options.critical, description: `RawNode ${id} security capability adapter.`, ...options });
}

function realtimeActions() {
  return {
    disconnectSubject: async (service, context, options) => invokeAny(service, ['disconnectUser', 'closeUser', 'evictUser', 'disconnectSubject'], context.subject?.id || context.userId, options.reason || 'security_incident'),
    disconnectTenant: async (service, context, options) => invokeAny(service, ['disconnectTenant', 'closeTenant', 'evictTenant'], context.tenant?.id || context.tenantId, options.reason || 'security_incident'),
    disconnectConnection: async (service, context, options) => invokeAny(service, ['disconnect', 'closeConnection', 'evict'], context.connectionId || context.transport?.connectionId, options.reason || 'security_incident'),
  };
}

async function invokeAny(service, methods, ...args) {
  const result = await safeCall(service, methods, ...args);
  if (!result.called) return { supported: false, methods };
  if (result.error) throw result.error;
  return { supported: true, method: result.name, result: redact(result.value) };
}

function safeResolveObject(service, paths) {
  for (const path of paths) {
    const value = deepGet(service, path);
    if (value) return value;
  }
  return service;
}

function profileFinding(base, expected = ['production', 'strict', 'safe', 'enterprise', 'fips']) {
  const name = typeof base.profile === 'object' ? base.profile?.name : base.profile;
  if (!name || expected.includes(String(name))) return [];
  return [{ code: 'SECURITY_MODULE_PROFILE_WEAK', severity: 'medium', title: 'Module security profile is weaker than the application profile.', evidence: { profile: name, expected } }];
}

async function analyzeJwt({ base }) {
  const snapshot = base.snapshot || {};
  const findings = profileFinding(base);
  const failClosed = findBoolean(snapshot, ['health.revocation.failClosed', 'snapshot.revocation.failClosed', 'diagnostics.revocation.failClosed']);
  if (failClosed === false) findings.push({ code: 'SECURITY_JWT_REVOCATION_FAIL_OPEN', severity: 'critical', title: 'JWT revocation is configured fail-open.' });
  const algorithms = findValue(snapshot, ['snapshot.verify.algorithms', 'diagnostics.verify.algorithms', 'snapshot.allowedAlgorithms']);
  if (Array.isArray(algorithms) && algorithms.length === 0) findings.push({ code: 'SECURITY_JWT_ALGORITHM_ALLOWLIST_EMPTY', severity: 'high', title: 'JWT algorithm allowlist is empty or unavailable.' });
  return { findings, ok: base.ok !== false && !findings.some((entry) => entry.severity === 'critical') };
}

async function analyzeSession({ base }) {
  const snapshot = base.snapshot || {};
  const findings = profileFinding(base);
  const secure = findBoolean(snapshot, ['snapshot.config.cookie.secure', 'diagnostics.config.cookie.secure', 'health.cookie.secure']);
  const httpOnly = findBoolean(snapshot, ['snapshot.config.cookie.httpOnly', 'diagnostics.config.cookie.httpOnly']);
  const sameSite = findValue(snapshot, ['snapshot.config.cookie.sameSite', 'diagnostics.config.cookie.sameSite']);
  const revocation = findBoolean(snapshot, ['snapshot.config.revocation.enabled', 'diagnostics.config.revocation.enabled']);
  if (secure === false) findings.push({ code: 'SECURITY_SESSION_COOKIE_INSECURE', severity: 'high', title: 'Session cookie Secure is disabled.' });
  if (httpOnly === false) findings.push({ code: 'SECURITY_SESSION_COOKIE_HTTPONLY_DISABLED', severity: 'high', title: 'Session cookie HttpOnly is disabled.' });
  if (sameSite === 'none' && secure === false) findings.push({ code: 'SECURITY_SESSION_SAMESITE_NONE_WITHOUT_SECURE', severity: 'critical', title: 'SameSite=None requires Secure cookies.' });
  if (revocation === false) findings.push({ code: 'SECURITY_SESSION_REVOCATION_DISABLED', severity: 'medium', title: 'Session revocation epochs are disabled.' });
  return { findings, ok: base.ok !== false && !findings.some((entry) => entry.severity === 'critical') };
}

async function analyzeHash({ base }) {
  const findings = profileFinding(base);
  return { findings };
}

async function analyzeHttp({ base }) {
  const snapshot = base.snapshot || {};
  const findings = profileFinding(base);
  const headers = findBoolean(snapshot, ['snapshot.security.headers.enabled', 'diagnostics.security.headers.enabled', 'health.securityHeaders']);
  const trustedProxy = findValue(snapshot, ['snapshot.trustedProxy', 'diagnostics.trustedProxy']);
  if (headers === false) findings.push({ code: 'SECURITY_HTTP_HEADERS_DISABLED', severity: 'high', title: 'HTTP security headers are disabled.' });
  if (trustedProxy === true || trustedProxy === '*') findings.push({ code: 'SECURITY_HTTP_TRUSTED_PROXY_WILDCARD', severity: 'high', title: 'All proxies are trusted.' });
  return { findings };
}

async function analyzeRealtime({ base }) {
  const findings = profileFinding(base, ['production', 'strict', 'enterprise', 'safe']);
  const origin = findValue(base.snapshot || {}, ['snapshot.allowedOrigins', 'diagnostics.allowedOrigins', 'snapshot.security.allowedOrigins']);
  if (origin === '*' || (Array.isArray(origin) && origin.includes('*'))) findings.push({ code: 'SECURITY_REALTIME_ORIGIN_WILDCARD', severity: 'high', title: 'Realtime origin policy accepts every origin.' });
  return { findings };
}

async function analyzeUnified({ base }) {
  const findings = profileFinding(base, ['production', 'strict', 'enterprise', 'safe']);
  const ambiguous = findValue(base.snapshot || {}, ['snapshot.classification.ambiguous', 'diagnostics.classification.ambiguous']);
  if (ambiguous && ambiguous !== 'reject') findings.push({ code: 'SECURITY_UNIFIED_AMBIGUOUS_PROTOCOL_ACCEPTED', severity: 'medium', title: 'Ambiguous protocol classification does not reject traffic.', evidence: { ambiguous } });
  return { findings };
}

async function analyzeConfig({ base }) {
  const findings = profileFinding(base, ['production', 'strict', 'enterprise']);
  const signed = findBoolean(base.snapshot || {}, ['snapshot.security.signedPatches', 'diagnostics.security.signedPatches', 'snapshot.patch.requireSignature']);
  if (signed === false) findings.push({ code: 'SECURITY_CONFIG_UNSIGNED_PATCHES', severity: 'high', title: 'Runtime configuration patches are not required to be signed.' });
  return { findings };
}

async function analyzeDotenv({ base }) { return { findings: profileFinding(base, ['production', 'strict', 'enterprise']) }; }
async function analyzeLogger({ base }) {
  const findings = profileFinding(base, ['production', 'strict', 'enterprise', 'safe']);
  const redactEnabled = findBoolean(base.snapshot || {}, ['snapshot.redaction.enabled', 'diagnostics.redaction.enabled', 'snapshot.security.redact']);
  if (redactEnabled === false) findings.push({ code: 'SECURITY_LOGGER_REDACTION_DISABLED', severity: 'critical', title: 'Logger redaction is disabled.' });
  return { findings };
}
async function analyzeView({ base }) {
  const findings = [];
  const trusted = findBoolean(base.snapshot || {}, ['snapshot.security.requireTrustedHtmlForRaw', 'diagnostics.security.requireTrustedHtmlForRaw']);
  if (trusted === false) findings.push({ code: 'SECURITY_VIEW_UNTRUSTED_RAW_HTML', severity: 'high', title: 'Raw HTML does not require a trusted value.' });
  return { findings };
}
async function analyzeFs({ base }) {
  const findings = [];
  const symlinks = findBoolean(base.snapshot || {}, ['snapshot.mounts.local.followSymlinks', 'diagnostics.mounts.local.followSymlinks']);
  if (symlinks === true) findings.push({ code: 'SECURITY_FS_SYMLINK_FOLLOWING', severity: 'medium', title: 'A filesystem mount follows symbolic links.' });
  return { findings };
}
async function analyzeValidator({ base }) {
  const findings = profileFinding(base, ['enterprise', 'production', 'strict']);
  const blocked = findValue(base.snapshot || {}, ['snapshot.security.blockedKeyPolicy', 'diagnostics.security.blockedKeyPolicy']);
  if (blocked === 'allow') findings.push({ code: 'SECURITY_VALIDATOR_DANGEROUS_KEYS_ALLOWED', severity: 'critical', title: 'Validator permits dangerous object keys.' });
  return { findings };
}
async function analyzeLive({ base }) {
  const findings = [];
  const explicit = findBoolean(base.snapshot || {}, ['snapshot.actions.explicit', 'diagnostics.actions.explicit']);
  if (explicit === false) findings.push({ code: 'SECURITY_LIVE_IMPLICIT_ACTIONS', severity: 'high', title: 'Live actions are not explicitly allowlisted.' });
  return { findings };
}
async function analyzeSdspa({ base }) {
  const findings = profileFinding(base, ['enterprise', 'production', 'strict']);
  const inline = findBoolean(base.snapshot || {}, ['snapshot.security.rejectInlineScripts', 'diagnostics.security.rejectInlineScripts']);
  if (inline === false) findings.push({ code: 'SECURITY_SDSPA_INLINE_SCRIPTS_ALLOWED', severity: 'high', title: 'SDSPA permits inline scripts.' });
  return { findings };
}

async function jwtKeys({ service }) { return extractKeyReferences(service, 'jwt', ['keyRing', 'keys', 'signingKeys']); }
async function sessionKeys({ service }) { return extractKeyReferences(service, 'session', ['keys', 'config.keys', 'configuration.keys']); }
async function hashKeys({ service }) { return extractKeyReferences(service, 'hash', ['peppers', 'config.peppers', 'configuration.peppers']); }
async function configKeys({ service }) { return extractKeyReferences(service, 'config', ['patchKeyRing.keys', 'security.keys']); }

function extractKeyReferences(service, module, paths) {
  for (const path of paths) {
    const value = deepGet(service, path);
    if (!value) continue;
    const rows = Array.isArray(value) ? value : value instanceof Map ? [...value.values()] : typeof value === 'object' ? Object.values(value) : [];
    return rows.filter(Boolean).map((entry, index) => ({
      id: entry.id || entry.kid || `${module}:${index}`,
      module,
      purpose: entry.purpose || (module === 'hash' ? 'pepper' : 'signing'),
      primary: entry.primary === true,
      active: entry.active !== false,
      algorithm: entry.algorithm || entry.alg || null,
      createdAt: entry.createdAt || null,
      expiresAt: entry.expiresAt || null,
      bytes: entry.bytes || (entry.secret ? Buffer.byteLength(String(entry.secret)) : null),
      secret: entry.secret || entry.key || null,
    }));
  }
  return [];
}

function findValue(value, paths) {
  for (const path of paths) {
    const candidate = deepGet(value, path, undefined);
    if (candidate !== undefined) return candidate;
  }
  return undefined;
}
function findBoolean(value, paths) {
  const candidate = findValue(value, paths);
  return typeof candidate === 'boolean' ? candidate : undefined;
}

export const BUILT_IN_SECURITY_CAPABILITY_DEFINITIONS = DEFINITIONS;
