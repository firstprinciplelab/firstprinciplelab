'use strict';

// config/auth.js
// RawNode Auth Enterprise Configuration
// Zero dependencies. ESM-safe. Designed for the upgraded RawNode Auth platform.

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const VALID_SAME_SITE = new Set(['Lax', 'Strict', 'None']);
const VALID_TOKEN_HASH = new Set(['hmac-sha256', 'sha256', 'plain']);
const VALID_ENCODING = new Set(['hex', 'base64url']);

function env(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const text = String(value).trim();
  return text === '' ? fallback : text;
}

function envBool(name, fallback = false) {
  const value = env(name, undefined);
  if (value === undefined) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envInt(name, fallback, { min = undefined, max = undefined } = {}) {
  const value = env(name, undefined);
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  if (min !== undefined && integer < min) return fallback;
  if (max !== undefined && integer > max) return fallback;
  return integer;
}

function envList(name, fallback = []) {
  const value = env(name, undefined);
  if (value === undefined) return [...fallback];
  return String(value)
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function envEnum(name, allowed, fallback) {
  const value = env(name, fallback);
  return allowed.has(value) ? value : fallback;
}

function duration(name, fallback) {
  const value = env(name, fallback);
  if (typeof value !== 'string') return fallback;
  if (/^\d+(ms|s|m|h|d|w)?$/i.test(value.trim())) return value.trim();
  return fallback;
}

function optionalEnv(name) {
  return env(name, undefined);
}

function secret(name, fallback = undefined) {
  return env(name, fallback);
}

const appEnv = env('APP_ENV', env('NODE_ENV', 'development')).toLowerCase();
const isProduction = appEnv === 'production';
const isTesting = appEnv === 'test' || appEnv === 'testing';
const appName = env('APP_NAME', env('RAWNODE_APP_NAME', 'RawNode'));
const appUrl = env('APP_URL', env('RAWNODE_APP_URL', 'http://localhost:3000'));

const appKey = secret('APP_KEY', secret('RAWNODE_APP_KEY'));
const tokenSecret = secret('AUTH_TOKEN_SECRET', appKey);
const jwtSecret = secret('JWT_SECRET', appKey);

const cookiePrefix = env('AUTH_COOKIE_PREFIX', isProduction ? '__Host-' : '');
const rememberCookieName = env('AUTH_REMEMBER_COOKIE', `${cookiePrefix}rawnode_remember`);
const secureCookies = envBool('AUTH_COOKIE_SECURE', isProduction);
const sameSite = envEnum('AUTH_COOKIE_SAME_SITE', VALID_SAME_SITE, isProduction ? 'Lax' : 'Lax');
const tokenHash = envEnum('AUTH_TOKEN_HASH', VALID_TOKEN_HASH, 'hmac-sha256');
const tokenEncoding = envEnum('AUTH_TOKEN_ENCODING', VALID_ENCODING, 'hex');

const allowTokenQueryInProduction = envBool('AUTH_ALLOW_QUERY_TOKENS_IN_PRODUCTION', false);
const jwtQueryKey = optionalEnv('AUTH_JWT_QUERY_KEY');
const apiQueryKey = optionalEnv('AUTH_API_QUERY_KEY');

export default {
  env: appEnv,
  profile: env('AUTH_PROFILE', isProduction ? 'production' : (isTesting ? 'test' : 'enterprise')),
  appName,
  appUrl,

  defaults: {
    guard: env('AUTH_GUARD', 'web'),
    provider: env('AUTH_PROVIDER', 'users'),
  },

  /**
   * One request-scoped authentication owner for HTTP, Views, Live, SDSPA,
   * streamed responses, Universal Views, and application helpers. The global
   * context stage never rejects guests; it only establishes the current guard.
   */
  context: {
    enabled: envBool('AUTH_CONTEXT_ENABLED', true),
    global: envBool('AUTH_CONTEXT_GLOBAL', true),
    eager: env('AUTH_CONTEXT_EAGER', 'credentials'),
    errorPolicy: env('AUTH_CONTEXT_ERROR_POLICY', 'propagate'),
    resolutionTimeoutMs: envInt('AUTH_CONTEXT_TIMEOUT_MS', isProduction ? 5_000 : 7_500, { min: 0, max: 120_000 }),
    maxGuards: envInt('AUTH_CONTEXT_MAX_GUARDS', isProduction ? 8 : 12, { min: 1, max: 256 }),
    attachRequestHelpers: envBool('AUTH_CONTEXT_REQUEST_HELPERS', true),
    exposeViewState: envBool('AUTH_CONTEXT_VIEW_STATE', true),
  },

  guards: {
    web: {
      driver: 'session',
      provider: 'users',
      remember: envBool('AUTH_REMEMBER', true),
      rememberTtl: duration('AUTH_REMEMBER_TTL', '30d'),
      destroySessionOnLogout: envBool('AUTH_DESTROY_SESSION_ON_LOGOUT', false),
      sessionKey: env('AUTH_SESSION_KEY', 'login_web'),
      clearInvalidSessionIdentity: envBool('AUTH_CLEAR_INVALID_SESSION_IDENTITY', true),

      cookie: {
        httpOnly: true,
        secure: secureCookies,
        sameSite,
        path: '/',
        priority: env('AUTH_COOKIE_PRIORITY', isProduction ? 'High' : 'Medium'),
      },

      rememberCookie: rememberCookieName,
      rememberSecure: secureCookies,
      rememberSameSite: sameSite,
      rememberPath: '/',
    },

    api: {
      driver: 'token',
      provider: 'users',
      repository: true,
      header: env('AUTH_API_HEADER', 'authorization'),
      bearerPrefix: env('AUTH_BEARER_PREFIX', 'Bearer '),
      type: env('AUTH_API_TOKEN_TYPE', 'api'),
      allowQueryToken: Boolean(apiQueryKey && (!isProduction || allowTokenQueryInProduction)),

      // Query-string tokens are intentionally disabled in production by default.
      ...(apiQueryKey && (!isProduction || allowTokenQueryInProduction) ? { queryKey: apiQueryKey } : {}),

      requiredAbilities: envList('AUTH_API_REQUIRED_ABILITIES', []),
    },

    jwt: {
      driver: 'jwt',
      provider: 'users',
      lookupUser: envBool('AUTH_JWT_LOOKUP_USER', false),

      // HS* uses secret. RS*/ES* deployments can provide key/publicKey through the JWT service.
      secret: jwtSecret,
      key: optionalEnv('JWT_PRIVATE_KEY_PEM') || optionalEnv('JWT_PRIVATE_KEY_PATH'),
      publicKey: optionalEnv('JWT_PUBLIC_KEY_PEM') || optionalEnv('JWT_PUBLIC_KEY_PATH'),
      keyId: optionalEnv('JWT_KEY_ID'),

      tokenHeader: env('AUTH_JWT_HEADER', 'authorization'),
      tokenCookie: optionalEnv('AUTH_JWT_COOKIE'),
      bearerPrefix: env('AUTH_BEARER_PREFIX', 'Bearer '),
      acceptBearer: true,
      acceptRaw: envBool('AUTH_JWT_ACCEPT_RAW', false),
      idClaim: env('AUTH_JWT_ID_CLAIM', 'sub'),
      fallbackToPayload: envBool('AUTH_JWT_FALLBACK_TO_PAYLOAD', true),
      ...(jwtQueryKey && (!isProduction || allowTokenQueryInProduction) ? { queryKey: jwtQueryKey } : {}),

      verify: {
        // algorithms: envList('JWT_ALGORITHMS', [isProduction ? 'HS256' : 'HS256']),
         algorithms: String(
    process.env.JWT_VERIFY_ALGORITHMS
      || process.env.JWT_ALGORITHMS
      || process.env.JWT_ALGORITHM
      || 'HS256',
  )
    .split(',')
    .map((algorithm) => algorithm.trim())
    .filter(Boolean),
        issuer: optionalEnv('JWT_ISSUER'),
        audience: optionalEnv('JWT_AUDIENCE'),
        subject: optionalEnv('JWT_SUBJECT'),
        clockTolerance: envInt('JWT_CLOCK_TOLERANCE', 10, { min: 0 }),
        nonBlocking: envBool('JWT_NON_BLOCKING', true),
        revocationPrefix: env('JWT_REVOCATION_PREFIX', 'auth:jwt:revoked:'),
      },
    },
  },

  providers: {
    users: {
      driver: env('AUTH_USER_PROVIDER', 'mongo'),
      collection: env('AUTH_USERS_COLLECTION', 'users'),
      idField: env('AUTH_USER_ID_FIELD', '_id'),
      passwordField: env('AUTH_PASSWORD_FIELD', 'password_hash'),
      objectId: envBool('AUTH_MONGO_OBJECT_ID', true),

      emailField: env('AUTH_EMAIL_FIELD', 'email'),
      usernameField: env('AUTH_USERNAME_FIELD', 'username'),
      rememberTokenField: env('AUTH_REMEMBER_TOKEN_FIELD', 'remember_token'),
      apiTokenHashField: env('AUTH_API_TOKEN_HASH_FIELD', 'api_token_hash'),

      tenantField: optionalEnv('AUTH_TENANT_FIELD'),
      statusField: env('AUTH_STATUS_FIELD', 'status'),
      activeValue: env('AUTH_ACTIVE_VALUE', 'active'),
      lockedAtField: env('AUTH_LOCKED_AT_FIELD', 'locked_at'),
      deletedAtField: env('AUTH_DELETED_AT_FIELD', 'deleted_at'),
      softDeletes: envBool('AUTH_SOFT_DELETES', true),

      // Used only when driver === 'memory'. Never use memory users in production.
      users: [],
    },
  },

  hashing: {
    secret: tokenSecret,
    tokenHash,
    tokenEncoding,

    saltLen: envInt('AUTH_SCRYPT_SALT_LEN', 16, { min: 16 }),
    cost: envInt('AUTH_SCRYPT_N', isProduction ? 32768 : 16384, { min: 16384 }),
    blockSize: envInt('AUTH_SCRYPT_R', 8, { min: 1 }),
    parallelization: envInt('AUTH_SCRYPT_P', 1, { min: 1 }),
    keyLen: envInt('AUTH_SCRYPT_KEYLEN', 64, { min: 32 }),
    maxmem: envInt('AUTH_SCRYPT_MAXMEM', isProduction ? 64 * 1024 * 1024 : 32 * 1024 * 1024, { min: 16 * 1024 * 1024 }),

    // Keep stable. Rotating pepper requires password rehash/re-login strategy.
    pepper: secret('AUTH_PASSWORD_PEPPER', env('HASH_PEPPER', '')),
  },

  passwords: {
    minLength: envInt('AUTH_PASSWORD_MIN_LENGTH', isProduction ? 12 : 8, { min: 8 }),
    maxLength: envInt('AUTH_PASSWORD_MAX_LENGTH', 512, { min: 32 }),
    requireMixedCase: envBool('AUTH_PASSWORD_REQUIRE_MIXED_CASE', isProduction),
    requireNumbers: envBool('AUTH_PASSWORD_REQUIRE_NUMBERS', isProduction),
    requireSymbols: envBool('AUTH_PASSWORD_REQUIRE_SYMBOLS', false),
    rejectCommon: envBool('AUTH_PASSWORD_REJECT_COMMON', true),
    history: envInt('AUTH_PASSWORD_HISTORY', isProduction ? 5 : 0, { min: 0 }),
    rehashOnLogin: envBool('AUTH_PASSWORD_REHASH_ON_LOGIN', true),

    reset: {
      collection: env('AUTH_PASSWORD_RESETS_COLLECTION', 'auth_password_resets'),
      ttl: duration('AUTH_PASSWORD_RESET_TTL', '30m'),
      throttle: duration('AUTH_PASSWORD_RESET_THROTTLE', '60s'),
      tokenBytes: envInt('AUTH_PASSWORD_RESET_TOKEN_BYTES', 32, { min: 16 }),
    },

    confirmation: {
      enabled: envBool('AUTH_PASSWORD_CONFIRMATION', true),
      timeout: duration('AUTH_PASSWORD_CONFIRM_TIMEOUT', '15m'),
      sessionKey: env('AUTH_PASSWORD_CONFIRM_SESSION_KEY', 'auth_password_confirmed_at'),
    },
  },

  tokens: {
    collection: env('AUTH_TOKENS_COLLECTION', 'auth_tokens'),
    prefix: env('AUTH_TOKEN_PREFIX', 'rn_pat_'),
    ttl: duration('AUTH_TOKEN_TTL', isProduction ? '30d' : '30d'),
    bytes: envInt('AUTH_TOKEN_BYTES', 32, { min: 24 }),
    type: env('AUTH_API_TOKEN_TYPE', 'api'),
    defaultAbilities: envList('AUTH_TOKEN_DEFAULT_ABILITIES', ['*']),
    fingerprint: envBool('AUTH_TOKEN_FINGERPRINT', true),
    updateLastUsedAt: envBool('AUTH_TOKEN_TOUCH', true),
    pruneExpired: envBool('AUTH_TOKEN_PRUNE_EXPIRED', true),
    revokeOnPasswordChange: envBool('AUTH_TOKEN_REVOKE_ON_PASSWORD_CHANGE', true),
    hash: {
      method: tokenHash,
      encoding: tokenEncoding,
      secret: tokenSecret,
    },
  },

  remember: {
    collection: env('AUTH_REMEMBER_COLLECTION', 'auth_remember_tokens'),
    cookie: rememberCookieName,
    cookieName: rememberCookieName,
    ttl: duration('AUTH_REMEMBER_TTL', '30d'),
    rotateOnUse: envBool('AUTH_REMEMBER_ROTATE_ON_USE', true),
    fingerprint: envBool('AUTH_REMEMBER_FINGERPRINT', true),
    revokeOnPasswordChange: envBool('AUTH_REMEMBER_REVOKE_ON_PASSWORD_CHANGE', true),
    cookieOptions: {
      httpOnly: true,
      secure: secureCookies,
      sameSite,
      path: '/',
    },
  },

  limiter: {
    enabled: envBool('AUTH_LIMITER_ENABLED', true),
    driver: env('AUTH_LIMITER_DRIVER', isProduction ? 'cache' : 'memory'),
    maxAttempts: envInt('AUTH_LOGIN_MAX_ATTEMPTS', isProduction ? 5 : 8, { min: 1 }),
    decay: duration('AUTH_LOGIN_DECAY', isProduction ? '60s' : '60s'),
    lockoutDecay: duration('AUTH_LOGIN_LOCKOUT_DECAY', isProduction ? '15m' : '5m'),
    prefix: env('AUTH_LIMITER_PREFIX', 'auth:login:'),
    keyBy: envList('AUTH_LIMITER_KEY_BY', ['ip', 'login']),
    memory: {
      cleanupIntervalMs: envInt('AUTH_LIMITER_CLEANUP_MS', 60_000, { min: 1000 }),
    },
  },

  mfa: {
    enabled: envBool('AUTH_MFA_ENABLED', true),
    required: envBool('AUTH_MFA_REQUIRED', false),
    requireForAdmins: envBool('AUTH_MFA_REQUIRED_FOR_ADMINS', isProduction),
    issuer: env('AUTH_MFA_ISSUER', appName),
    recoveryCodeCount: envInt('AUTH_MFA_RECOVERY_CODES', 8, { min: 4, max: 20 }),
    recoveryCodeTtl: duration('AUTH_MFA_RECOVERY_CODE_TTL', '0'),
    trustedDevices: {
      enabled: envBool('AUTH_MFA_TRUSTED_DEVICES', true),
      ttl: duration('AUTH_MFA_TRUSTED_DEVICE_TTL', '30d'),
      cookie: env('AUTH_MFA_TRUST_COOKIE', `${cookiePrefix}rawnode_mfa_trust`),
    },
    totp: {
      step: envInt('AUTH_MFA_TOTP_STEP', 30, { min: 15, max: 120 }),
      digits: envInt('AUTH_MFA_TOTP_DIGITS', 6, { min: 6, max: 8 }),
      window: envInt('AUTH_MFA_TOTP_WINDOW', 1, { min: 0, max: 3 }),
      algorithm: env('AUTH_MFA_TOTP_ALGORITHM', 'SHA1'),
    },
  },

  emailVerification: {
    enabled: envBool('AUTH_EMAIL_VERIFICATION', true),
    collection: env('AUTH_EMAIL_VERIFICATIONS_COLLECTION', 'auth_email_verifications'),
    ttl: duration('AUTH_EMAIL_VERIFICATION_TTL', env('EMAIL_VERIFICATION_TTL_HOURS') ? `${env('EMAIL_VERIFICATION_TTL_HOURS')}h` : '24h'),
    signedRoute: envBool('AUTH_EMAIL_VERIFICATION_SIGNED_ROUTE', true),
  },

  authorization: {
    gate: {
      beforeSuperAdmin: envBool('AUTH_GATE_SUPER_ADMIN_BEFORE', true),
      superAdminRole: env('AUTH_SUPER_ADMIN_ROLE', 'super-admin'),
    },
    policies: {},
    abilities: {},
  },

  sessions: {
    invalidateOtherDevicesOnPasswordChange: envBool('AUTH_SESSION_REVOKE_ON_PASSWORD_CHANGE', true),
    requireFreshSessionForSensitiveActions: envBool('AUTH_REQUIRE_FRESH_SESSION', true),
    freshTimeout: duration('AUTH_FRESH_SESSION_TIMEOUT', '15m'),
  },

  middleware: {
    redirectTo: env('AUTH_LOGIN_ROUTE', '/auth-login-cover'),
    redirectAuthenticatedTo: env('AUTH_HOME_ROUTE', '/'),
    failOnConfigurationError: envBool('AUTH_MIDDLEWARE_FAIL_ON_CONFIG', true),
    optionalErrorPolicy: env('AUTH_OPTIONAL_ERROR_POLICY', 'propagate'),
  },

  views: {
    enabled: envBool('AUTH_VIEW_ENABLED', true),
    helpers: envBool('AUTH_VIEW_HELPERS', true),
    directives: envBool('AUTH_VIEW_DIRECTIVES', true),
    composer: envBool('AUTH_VIEW_COMPOSER', true),
    defaultGuard: env('AUTH_VIEW_GUARD', env('AUTH_GUARD', 'web')),
    roleFallback: envBool('AUTH_VIEW_ROLE_FALLBACK', true),
  },

  metrics: {
    enabled: envBool('AUTH_METRICS', true),
    prefix: env('AUTH_METRICS_PREFIX', 'rawnode_auth'),
    includeGuardLabels: envBool('AUTH_METRICS_GUARD_LABELS', true),
    includeProviderLabels: envBool('AUTH_METRICS_PROVIDER_LABELS', true),
  },

  audit: {
    enabled: envBool('AUTH_AUDIT', true),
    redactSecrets: true,
    includeRequestId: envBool('AUTH_AUDIT_REQUEST_ID', true),
    includeIpHash: envBool('AUTH_AUDIT_IP_HASH', true),
    includeUserAgentHash: envBool('AUTH_AUDIT_UA_HASH', true),
    events: {
      login: true,
      logout: true,
      token: true,
      mfa: true,
      gate: true,
      password: true,
    },
  },

  tenancy: {
    enabled: envBool('AUTH_TENANCY', false),
    resolver: null,
    header: env('AUTH_TENANT_HEADER', 'x-tenant-id'),
    hostPattern: optionalEnv('AUTH_TENANT_HOST_PATTERN'),
    defaultTenant: env('AUTH_DEFAULT_TENANT', 'default'),
    tenants: {},
  },

  security: {
    production: isProduction,
    testing: isTesting,
    failFast: envBool('AUTH_FAIL_FAST', isProduction),
    strictProduction: envBool('AUTH_STRICT_PRODUCTION', isProduction),
    requireAppKey: envBool('AUTH_REQUIRE_APP_KEY', isProduction),
    requireDistinctSecrets: envBool('AUTH_REQUIRE_DISTINCT_SECRETS', isProduction),
    allowMemoryProviderInProduction: envBool('AUTH_ALLOW_MEMORY_PROVIDER_IN_PRODUCTION', false),
    allowQueryTokensInProduction: allowTokenQueryInProduction,
    trustProxy: envBool('TRUST_PROXY', isProduction),
    allowedRedirectHosts: envList('AUTH_ALLOWED_REDIRECT_HOSTS', []),
    forceHttps: envBool('AUTH_FORCE_HTTPS', isProduction),
  },

  diagnostics: {
    enabled: envBool('AUTH_DIAGNOSTICS', true),
    logOnBoot: envBool('AUTH_DIAGNOSTICS_LOG', true),
    failFast: envBool('AUTH_FAIL_FAST', isProduction),
    throwOnErrors: envBool('AUTH_DIAGNOSTICS_THROW', isProduction),
    warnOnWeakSecrets: envBool('AUTH_WARN_WEAK_SECRETS', true),
  },

  indexes: {
    autoCreate: envBool('AUTH_INDEXES_AUTO_CREATE', false),
    collections: {
      users: env('AUTH_USERS_COLLECTION', 'users'),
      tokens: env('AUTH_TOKENS_COLLECTION', 'auth_tokens'),
      remember: env('AUTH_REMEMBER_COLLECTION', 'auth_remember_tokens'),
      passwordResets: env('AUTH_PASSWORD_RESETS_COLLECTION', 'auth_password_resets'),
      emailVerifications: env('AUTH_EMAIL_VERIFICATIONS_COLLECTION', 'auth_email_verifications'),
    },
  },
};