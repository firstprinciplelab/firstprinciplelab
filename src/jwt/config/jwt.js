'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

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
function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return [...fallback];
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}
function json(name, fallback) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
function optional(value) { return value == null || value === '' ? undefined : value; }

const environment = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const profile = process.env.JWT_PROFILE || 'v1';
const secret = optional(process.env.JWT_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY);
const signAlgorithms = csv('JWT_SIGN_ALGORITHMS', [process.env.JWT_ALGORITHM || 'HS256']);
const verifyAlgorithms = csv('JWT_VERIFY_ALGORITHMS', signAlgorithms);

export default {
  enabled: process.env.JWT_ENABLED !== 'false',
  profile,
  environment,

  // Compatibility is deliberate: the public facade remains v1 unless an
  // application opts into strict/production. jwt:doctor reports unsafe use.
  startup: {
    warmup: bool('JWT_WARMUP', environment === 'production'),
    failFast: bool('JWT_FAIL_FAST', ['production', 'fips'].includes(profile)),
    failOnDoctorCritical: bool('JWT_FAIL_ON_DOCTOR_CRITICAL', false),
  },

  secret,
  signingKey: secret,
  verificationKey: secret,

  // Optional JSON array/object of KeyRing entries. Material should normally be
  // supplied by a secret-provider binding instead of inline environment JSON.
  keys: json('JWT_KEYS_JSON', null),
  keyRingName: process.env.JWT_KEYRING || 'default',

  sign: {
    algorithm: process.env.JWT_ALGORITHM || signAlgorithms[0] || 'HS256',
    algorithms: signAlgorithms,
    issuer: optional(process.env.JWT_ISSUER),
    audience: optional(process.env.JWT_AUDIENCE),
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    nonBlocking: bool('JWT_NON_BLOCKING', true),
    minimumHmacBytes: int('JWT_MIN_HMAC_BYTES', ['strict', 'production', 'fips'].includes(profile) ? 32 : 0),
    minimumRsaBits: int('JWT_MIN_RSA_BITS', ['strict', 'production', 'fips'].includes(profile) ? 2048 : 0),
  },

  verify: {
    algorithms: verifyAlgorithms,
    issuer: optional(process.env.JWT_ISSUER),
    audience: optional(process.env.JWT_AUDIENCE),
    clockTolerance: int('JWT_CLOCK_TOLERANCE', 0),
    maxAge: optional(process.env.JWT_MAX_AGE),
    nonBlocking: bool('JWT_NON_BLOCKING', true),
    deadlineMs: int('JWT_VERIFY_DEADLINE_MS', 10_000),
    minimumHmacBytes: int('JWT_MIN_HMAC_BYTES', ['strict', 'production', 'fips'].includes(profile) ? 32 : 0),
    minimumRsaBits: int('JWT_MIN_RSA_BITS', ['strict', 'production', 'fips'].includes(profile) ? 2048 : 0),
  },

  limits: {
    maxTokenBytes: int('JWT_MAX_TOKEN_BYTES', 64 * 1024),
    maxHeaderBytes: int('JWT_MAX_HEADER_BYTES', 16 * 1024),
    maxPayloadBytes: int('JWT_MAX_PAYLOAD_BYTES', 48 * 1024),
    maxSignatureBytes: int('JWT_MAX_SIGNATURE_BYTES', 16 * 1024),
    maxJsonDepth: int('JWT_MAX_JSON_DEPTH', 32),
    maxJsonKeys: int('JWT_MAX_JSON_KEYS', 4096),
    maxArrayItems: int('JWT_MAX_ARRAY_ITEMS', 10_000),
    maxStringBytes: int('JWT_MAX_STRING_BYTES', 64 * 1024),
    maxKidBytes: int('JWT_MAX_KID_BYTES', 512),
    maxTenantIdBytes: int('JWT_MAX_TENANT_BYTES', 512),
  },

  jwks: {
    enabled: bool('JWT_JWKS_ENABLED', !!process.env.JWT_JWKS_URI),
    uri: optional(process.env.JWT_JWKS_URI),
    timeout: int('JWT_JWKS_TIMEOUT_MS', 5_000),
    cacheTtl: int('JWT_JWKS_CACHE_TTL', 300),
    staleTtl: int('JWT_JWKS_STALE_TTL', 3600),
    negativeTtl: int('JWT_JWKS_NEGATIVE_TTL', 30),
    maxNegativeEntries: int('JWT_JWKS_NEGATIVE_MAX', 2048),
    maxResponseBytes: int('JWT_JWKS_MAX_RESPONSE_BYTES', 1024 * 1024),
    maxJwkBytes: int('JWT_JWKS_MAX_KEY_BYTES', 64 * 1024),
    maxKeys: int('JWT_JWKS_MAX_KEYS', 256),
    maxRedirects: int('JWT_JWKS_MAX_REDIRECTS', 2),
    maxPendingMisses: int('JWT_JWKS_MAX_PENDING_MISSES', 1024),
    maxRefreshesPerWindow: int('JWT_JWKS_REFRESH_BUDGET', 20),
    refreshWindowMs: int('JWT_JWKS_REFRESH_WINDOW_MS', 60_000),
    circuitFailures: int('JWT_JWKS_CIRCUIT_FAILURES', 5),
    circuitOpenMs: int('JWT_JWKS_CIRCUIT_OPEN_MS', 30_000),
    baseBackoffMs: int('JWT_JWKS_BACKOFF_BASE_MS', 500),
    maxBackoffMs: int('JWT_JWKS_BACKOFF_MAX_MS', 30_000),
    backoffJitter: Number(process.env.JWT_JWKS_BACKOFF_JITTER || 0.2),
    honorRetryAfter: process.env.JWT_JWKS_RETRY_AFTER !== 'false',
    allowedHosts: csv('JWT_JWKS_ALLOWED_HOSTS', []),
    allowInsecureHttp: bool('JWT_JWKS_ALLOW_HTTP', false),
    allowPrivateNetwork: bool('JWT_JWKS_ALLOW_PRIVATE_NETWORK', false),
    allowSymmetricJwks: bool('JWT_JWKS_ALLOW_SYMMETRIC', false),
    allowPrivateJwks: bool('JWT_JWKS_ALLOW_PRIVATE_KEYS', false),
    requireJsonContentType: process.env.JWT_JWKS_REQUIRE_JSON !== 'false',
    backgroundRefresh: bool('JWT_JWKS_BACKGROUND_REFRESH', environment === 'production'),
  },

  tenancy: {
    enabled: bool('JWT_TENANCY_ENABLED', false),
    tenantsBinding: process.env.JWT_TENANTS_BINDING || 'jwt.tenants',
    defaultTenant: optional(process.env.JWT_DEFAULT_TENANT),
    maxTenantIdBytes: int('JWT_MAX_TENANT_BYTES', 512),
  },

  revocation: {
    enabled: bool('JWT_REVOCATION_ENABLED', false),
    cacheBinding: process.env.JWT_REVOCATION_CACHE || 'cache',
    prefix: process.env.JWT_REVOCATION_PREFIX || 'rawnode:jwt:revocation:',
    legacyPrefix: process.env.JWT_REVOCATION_LEGACY_PREFIX || 'blacklist:',
    checkLegacy: bool('JWT_REVOCATION_CHECK_LEGACY', false),
    writeLegacy: bool('JWT_REVOCATION_WRITE_LEGACY', false),
    failClosed: bool('JWT_REVOCATION_FAIL_CLOSED', ['production', 'fips'].includes(profile)),
    channel: process.env.JWT_REVOCATION_CHANNEL || 'rawnode:jwt:revoked',
  },

  middleware: {
    userProperty: process.env.JWT_USER_PROPERTY || 'user',
    authProperty: process.env.JWT_AUTH_PROPERTY || 'auth',
    headerName: process.env.JWT_HEADER || 'authorization',
    cookieName: optional(process.env.JWT_COOKIE),
    credentialConflict: process.env.JWT_CREDENTIAL_CONFLICT || 'reject',
    csrfRequired: bool('JWT_COOKIE_CSRF', environment === 'production' && !!process.env.JWT_COOKIE),
    exposeErrors: bool('JWT_EXPOSE_ERRORS', false),
  },

  policies: {
    access: {
      typ: 'at+jwt',
      requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat'],
      maxLifetime: process.env.JWT_ACCESS_MAX_LIFETIME || '1h',
    },
    refresh: {
      typ: 'refresh+jwt',
      requiredClaims: ['sub', 'exp', 'iat', 'jti'],
      requireJti: true,
      maxLifetime: process.env.JWT_REFRESH_MAX_LIFETIME || '30d',
    },
  },

  metrics: {
    enabled: process.env.JWT_METRICS !== 'false',
    prefix: process.env.JWT_METRICS_PREFIX || 'rawnode_jwt',
    maxSeries: int('JWT_METRICS_MAX_SERIES', 1024),
    historyLimit: int('JWT_METRICS_HISTORY', 256),
  },

  audit: {
    enabled: process.env.JWT_AUDIT !== 'false',
    historyLimit: int('JWT_AUDIT_HISTORY', 256),
    diagnostics: process.env.JWT_DIAGNOSTICS !== 'false',
  },

  keyCache: {
    maxItems: int('JWT_KEY_CACHE_MAX', 200),
  },
};
