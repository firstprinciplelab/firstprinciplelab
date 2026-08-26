'use strict';

import defaultConfig from '../../config/auth.js';
import { resolveAuthCompatibilityProfile } from '../compatibility/AuthCompatibilityProfile.js';
import { deepFreeze, deepMerge, digest, isPlainObject, stableStringify } from '../identity/support.js';

const TOP_LEVEL_KEYS = new Set([
  'env', 'environment', 'profile', 'compatibility', 'profileOverrides', 'appName', 'appUrl',
  'defaults', 'context', 'guards', 'providers', 'hashing', 'keys', 'passwords', 'tokens',
  'remember', 'refreshTokens', 'limiter', 'atomic', 'mfa', 'passkeys', 'emailVerification',
  'authorization', 'sessions', 'devices', 'credentials', 'pipeline', 'middleware', 'views',
  'metrics', 'audit', 'tracing', 'tenancy', 'security', 'diagnostics', 'indexes', 'lifecycle',
  'studio', 'testing', 'tenants', 'abilities', 'policies', 'before', 'after',
  'federation', 'impersonation', 'serviceAccounts', 'passwordConfirmation',
]);

const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|credential|private|mfa|totp|recovery/i;
const LIFECYCLES = Object.freeze({
  bootstrap: Object.freeze(['profile', 'defaults', 'guards', 'providers', 'context', 'pipeline']),
  restart: Object.freeze(['hashing', 'credentials', 'sessions', 'devices', 'tokens', 'remember', 'refreshTokens', 'limiter']),
  rotatable: Object.freeze(['keys', 'hashing.secret', 'hashing.pepper']),
  reloadable: Object.freeze(['authorization', 'security.risk', 'metrics', 'audit', 'tracing']),
  diagnostic: Object.freeze(['diagnostics', 'studio']),
});

export class AuthConfiguration {
  constructor(input = {}, options = {}) {
    const supplied = input instanceof AuthConfiguration ? input.toJSON() : input;
    const merged = deepMerge(defaultConfig || {}, supplied || {}, options.overrides || {});
    const environment = String(merged.environment || merged.env || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    const profile = resolveAuthCompatibilityProfile(merged.profile || merged.compatibility || (environment === 'production' ? 'production' : 'enterprise'), merged.profileOverrides || {});
    merged.environment = environment;
    merged.env = environment;
    merged.profile = profile.name;
    merged.compatibility = profile;
    normalize(merged, profile);

    this.profile = profile;
    this.environment = environment;
    this.strict = options.strict ?? profile.strictConfiguration === true;
    this.unknown = findUnknownTopLevel(supplied || {});
    if (this.strict && this.unknown.length) {
      const error = new TypeError(`Unknown RawNode Auth configuration keys: ${this.unknown.join(', ')}`);
      error.code = 'AUTH_CONFIG_UNKNOWN_KEYS';
      error.details = { keys: this.unknown };
      throw error;
    }
    this.value = deepFreeze(merged);
    this.fingerprint = digest(redact(this.value));
    Object.freeze(this);
  }

  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const part of String(path).split('.')) {
      if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, part)) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  has(path) { return this.get(path, Symbol.for('missing')) !== Symbol.for('missing'); }
  toJSON() { return this.value; }
  redacted() { return deepFreeze(redact(this.value)); }
  lifecycle() { return LIFECYCLES; }
  explain(path) {
    const value = this.get(path);
    const lifecycle = Object.entries(LIFECYCLES).find(([, paths]) => paths.some((candidate) => path === candidate || path.startsWith(`${candidate}.`)))?.[0] || 'restart';
    return deepFreeze({ path, value: SECRETISH.test(path) && value != null ? '[redacted]' : value, lifecycle, profile: this.profile.name, fingerprint: this.fingerprint });
  }

  diagnose(options = {}) {
    const errors = [];
    const warnings = [];
    const info = [];
    const production = options.production ?? this.environment === 'production';
    const strict = options.strict ?? this.profile.name === 'strict';
    const get = this.get.bind(this);
    const defaultGuard = get('defaults.guard');
    const defaultProvider = get('defaults.provider');

    if (!get(`guards.${defaultGuard}`)) errors.push(issue('AUTH_DEFAULT_GUARD_MISSING', `Default guard [${defaultGuard}] is not configured.`));
    if (!get(`providers.${defaultProvider}`)) errors.push(issue('AUTH_DEFAULT_PROVIDER_MISSING', `Default provider [${defaultProvider}] is not configured.`));

    for (const [name, guard] of Object.entries(get('guards', {}) || {})) {
      if (!guard?.driver) errors.push(issue('AUTH_GUARD_DRIVER_MISSING', `Guard [${name}] does not define a driver.`));
      if (guard?.provider && !get(`providers.${guard.provider}`)) errors.push(issue('AUTH_GUARD_PROVIDER_MISSING', `Guard [${name}] references unavailable provider [${guard.provider}].`));
    }

    if ((production || strict) && get('hashing.tokenHash') === 'plain') errors.push(issue('AUTH_PLAIN_TOKEN_HASH', 'Plain token storage is forbidden outside compatibility development profiles.'));
    if ((production || this.profile.requirePurposeSeparatedKeys) && !get('keys.masterKey') && !(get('keys.keys') || []).length && !get('hashing.secret')) {
      errors.push(issue('AUTH_KEY_MATERIAL_MISSING', 'Purpose-separated authentication key material is required.'));
    }

    const purposes = Object.values(get('keys.purposes', {}) || {}).filter(Boolean).map(String);
    if (this.profile.requirePurposeSeparatedKeys && purposes.length === 0) errors.push(issue('AUTH_KEY_PURPOSES_MISSING', 'The active profile requires declared purpose-separated key identifiers.'));
    if (new Set(purposes).size !== purposes.length) errors.push(issue('AUTH_KEY_PURPOSE_COLLISION', 'Authentication key purpose identifiers must be unique.', { purposes }));
    if ((production || strict) && get('keys.requireRotationMetadata') !== true) warnings.push(issue('AUTH_KEY_ROTATION_METADATA_DISABLED', 'Production key rings should require activation and retirement metadata.'));

    if ((production || strict) && get('credentials.conflictPolicy') !== 'reject') errors.push(issue('AUTH_CREDENTIAL_CONFLICT_POLICY', 'Production credential arbitration must reject conflicting credential sources.'));
    if ((production || this.profile.rejectQueryCredentials) && get('credentials.allowQueryTokens') === true) errors.push(issue('AUTH_QUERY_CREDENTIALS_ENABLED', 'Query-string credentials are disabled by the active compatibility profile.'));
    for (const [name, guard] of Object.entries(get('guards', {}) || {})) {
      if ((production || this.profile.rejectQueryCredentials) && (guard?.allowQueryToken === true || guard?.queryKey)) {
        errors.push(issue('AUTH_GUARD_QUERY_CREDENTIALS', `Guard [${name}] enables query-string credentials.`));
      }
    }

    const atomicDriver = String(get('atomic.driver', 'memory'));
    if ((get('atomic.required') === true || this.profile.requireAtomicOneTimeCredentials) && !atomicDriver) errors.push(issue('AUTH_ATOMIC_STORE_MISSING', 'Atomic one-time credential storage is required.'));
    if ((production || strict) && atomicDriver === 'memory') warnings.push(issue('AUTH_MEMORY_ATOMIC_STORE', 'Memory atomic state is process-local; configure Redis for multi-worker or multi-node deployments.'));
    if (this.profile.requireDistributedRateLimiting && ['memory', 'local'].includes(String(get('limiter.driver', 'memory')))) {
      errors.push(issue('AUTH_DISTRIBUTED_LIMITER_REQUIRED', 'The active profile requires distributed rate limiting.'));
    } else if (production && String(get('limiter.driver', 'memory')) === 'memory') {
      warnings.push(issue('AUTH_MEMORY_LIMITER', 'Memory rate limiting is process-local; use Redis or an atomic shared cache for multi-worker deployment.'));
    }

    if ((production || strict) && get('guards.jwt.fallbackToPayload') === true) warnings.push(issue('AUTH_JWT_PAYLOAD_FALLBACK', 'JWT payload fallback should be disabled in production.'));
    if ((production || strict) && get('guards.jwt.verify.algorithms', []).length === 0) errors.push(issue('AUTH_JWT_ALGORITHM_ALLOWLIST_MISSING', 'JWT verification requires a non-empty algorithm allow-list.'));

    if ((production || strict) && get('mfa.enabled') !== false && String(get('mfa.store', 'memory')) === 'memory') {
      errors.push(issue('AUTH_MEMORY_MFA', 'MFA enrollment and recovery state cannot be memory-backed in production.'));
    }
    if (get('mfa.enabled') !== false && get('mfa.replayProtection') !== true) warnings.push(issue('AUTH_MFA_REPLAY_PROTECTION_DISABLED', 'TOTP replay protection is disabled.'));

    if (get('passkeys.enabled') === true) {
      if (!get('passkeys.rpId')) errors.push(issue('AUTH_PASSKEY_RP_ID_MISSING', 'Passkeys require a relying-party ID.'));
      if (!(get('passkeys.origins') || []).length) errors.push(issue('AUTH_PASSKEY_ORIGINS_MISSING', 'Passkeys require at least one trusted origin.'));
      for (const origin of get('passkeys.origins', []) || []) {
        try {
          const url = new URL(origin);
          if ((production || strict) && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
            errors.push(issue('AUTH_PASSKEY_ORIGIN_INSECURE', `Passkey origin [${origin}] must use HTTPS.`));
          }
        } catch { errors.push(issue('AUTH_PASSKEY_ORIGIN_INVALID', `Passkey origin [${origin}] is invalid.`)); }
      }
    }

    if (get('audit.required') === true && get('audit.enabled') === false) errors.push(issue('AUTH_AUDIT_REQUIRED_DISABLED', 'Audit is required but disabled.'));
    if (this.profile.failClosedAudit && get('audit.failClosed') !== true) errors.push(issue('AUTH_AUDIT_FAIL_CLOSED_REQUIRED', 'The active profile requires fail-closed critical audit delivery.'));
    if ((production || strict) && get('audit.overflow') === 'drop-oldest') warnings.push(issue('AUTH_AUDIT_OVERFLOW_UNSAFE', 'Dropping old audit records weakens forensic continuity.'));

    if (get('studio.enabled') === true) {
      const host = String(get('studio.host', '127.0.0.1'));
      if (!['127.0.0.1', '::1', 'localhost'].includes(host)) errors.push(issue('AUTH_STUDIO_REMOTE_BIND', 'Identity Studio must bind to a loopback address unless an explicit external security boundary is supplied.'));
      if (production && get('studio.mutations') === true) warnings.push(issue('AUTH_STUDIO_MUTATIONS_ENABLED', 'Identity Studio mutations are enabled in production; require recent assurance, authorization, reason, and durable audit.'));
      if (production && get('studio.internalRoutes') === true) warnings.push(issue('AUTH_STUDIO_INTERNAL_ROUTES', 'Identity Studio internal routes are exposed in production.'));
    }

    if (production && get('providers.users.driver') === 'memory' && get('security.allowMemoryProviderInProduction') !== true) errors.push(issue('AUTH_MEMORY_PROVIDER_PRODUCTION', 'The memory user provider is disabled in production.'));
    if (this.profile.strictRequestIsolation && get('context.enabled') === false) errors.push(issue('AUTH_CONTEXT_REQUIRED', 'The active profile requires the canonical request-scoped authentication context.'));
    if (this.profile.failClosedRisk && get('security.failFast') !== true) warnings.push(issue('AUTH_RISK_FAIL_CLOSED_UNCONFIRMED', 'The profile expects fail-closed security decisions; ensure RawNode Security is bound and fail-fast is enabled.'));

    if (this.unknown.length) warnings.push(issue('AUTH_UNKNOWN_CONFIG_KEYS', 'Unknown configuration keys were ignored.', { keys: this.unknown }));
    info.push(issue('AUTH_CONFIG_FINGERPRINT', 'Effective configuration compiled.', { fingerprint: this.fingerprint, profile: this.profile.name }));
    info.push(issue('AUTH_CONFIG_LIFECYCLE', 'Configuration lifecycle categories compiled.', { lifecycle: LIFECYCLES }));
    return deepFreeze({ ok: errors.length === 0, errors, warnings, info, fingerprint: this.fingerprint, profile: this.profile.name, environment: this.environment });
  }

  stableString() { return stableStringify(this.redacted()); }
}

function normalize(config, profile) {
  config.defaults = { guard: 'web', provider: 'users', ...(config.defaults || {}) };
  config.context = {
    enabled: true,
    global: true,
    eager: profile.eagerResolution,
    errorPolicy: profile.resolutionErrorPolicy,
    resolutionTimeoutMs: profile.limits.resolutionTimeoutMs,
    maxGuards: profile.limits.maxGuardsPerRequest,
    attachRequestHelpers: profile.attachRequestHelpers,
    exposeViewState: true,
    ...(config.context || {}),
  };
  config.credentials = {
    conflictPolicy: profile.credentialConflictPolicy || 'reject',
    maxHeaderBytes: profile.limits.maxHeaderBytes || 16 * 1024,
    maxTokenBytes: profile.limits.maxTokenBytes || 128 * 1024,
    allowQueryTokens: false,
    ...(config.credentials || {}),
  };
  config.pipeline = {
    enabled: true,
    shadow: false,
    dummyHash: null,
    deadlineMs: config.context.resolutionTimeoutMs,
    rehashOnLogin: config.passwords?.rehashOnLogin !== false,
    ...(config.pipeline || {}),
  };
  config.keys = {
    masterKey: process.env.AUTH_MASTER_KEY || process.env.APP_KEY || process.env.RAWNODE_APP_KEY || config.hashing?.secret || null,
    primaryId: process.env.AUTH_MASTER_KEY_ID || 'auth-master-v1',
    minimumBytes: 32,
    allowDerived: true,
    keys: [],
    ...(config.keys || {}),
  };
  config.refreshTokens = { enabled: true, ttl: '30d', rotateOnUse: true, reuseDetection: true, ...(config.refreshTokens || {}) };
  config.sessions = { registry: true, revokeOnPasswordChange: true, ...(config.sessions || {}) };
  config.devices = { enabled: true, maxPerUser: 100, ...(config.devices || {}) };
  config.passkeys = { enabled: false, rpId: null, rpName: config.appName || 'RawNode', origins: [], challengeTtl: '5m', ...(config.passkeys || {}) };
  config.tracing = { enabled: true, historyLimit: 512, ...(config.tracing || {}) };
  config.lifecycle = { warmup: true, closeTimeoutMs: 10_000, ...(config.lifecycle || {}) };
  config.studio = { enabled: false, mutations: false, internalRoutes: false, ...(config.studio || {}) };
}

function findUnknownTopLevel(input) {
  if (!isPlainObject(input)) return [];
  return Object.keys(input).filter((key) => !TOP_LEVEL_KEYS.has(key)).sort();
}
function redact(value, key = '', depth = 0) {
  if (value == null || typeof value !== 'object') return SECRETISH.test(key) && value != null ? '[redacted]' : value;
  if (depth > 16) return '[truncated]';
  if (Array.isArray(value)) return value.map((entry) => redact(entry, key, depth + 1));
  const output = Object.create(null);
  for (const [childKey, child] of Object.entries(value)) output[childKey] = SECRETISH.test(childKey) ? '[redacted]' : redact(child, childKey, depth + 1);
  return output;
}
function issue(code, message, details = null) { return deepFreeze({ code, message, details }); }

export default AuthConfiguration;
