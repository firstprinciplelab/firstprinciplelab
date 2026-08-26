'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const production = environment === 'production' || environment === 'prod';

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

export default Object.freeze({
  profile: process.env.AUTH_PROFILE || (production ? 'production' : 'enterprise'),
  environment,

  defaults: Object.freeze({
    guard: process.env.AUTH_GUARD || 'web',
    provider: process.env.AUTH_PROVIDER || 'users',
  }),

  /**
   * One request-scoped authentication owner for HTTP, Views, Live, SDSPA and
   * application helpers. The global middleware never rejects guests; it only
   * establishes and optionally hydrates the current guard after Session.
   */
  context: Object.freeze({
    enabled: bool('AUTH_CONTEXT_ENABLED', true),
    global: bool('AUTH_CONTEXT_GLOBAL', true),
    eager: process.env.AUTH_CONTEXT_EAGER || 'credentials',
    errorPolicy: process.env.AUTH_CONTEXT_ERROR_POLICY || 'propagate',
    resolutionTimeoutMs: int('AUTH_CONTEXT_TIMEOUT_MS', production ? 5_000 : 7_500, 0, 120_000),
    maxGuards: int('AUTH_CONTEXT_MAX_GUARDS', production ? 8 : 12, 1, 256),
    attachRequestHelpers: bool('AUTH_CONTEXT_REQUEST_HELPERS', true),
    exposeViewState: bool('AUTH_CONTEXT_VIEW_STATE', true),
  }),

  guards: Object.freeze({
    web: Object.freeze({
      driver: 'session',
      provider: 'users',
      remember: true,
      rememberTtl: process.env.AUTH_REMEMBER_TTL || '30d',
      destroySessionOnLogout: false,
      clearInvalidSessionIdentity: bool('AUTH_CLEAR_INVALID_SESSION_IDENTITY', true),
    }),

    api: Object.freeze({
      driver: 'token',
      provider: 'users',
      repository: true,
      header: 'authorization',
      bearerPrefix: 'Bearer ',
      allowQueryToken: false,
    }),

    jwt: Object.freeze({
      driver: 'jwt',
      provider: 'users',
      lookupUser: bool('AUTH_JWT_LOOKUP_USER', false),
      secret: process.env.JWT_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
      verify: Object.freeze({
        algorithms: Object.freeze(['HS256', 'RS256', 'ES256']),
        issuer: process.env.JWT_ISSUER || undefined,
        audience: process.env.JWT_AUDIENCE || undefined,
        nonBlocking: true,
      }),
    }),
  }),

  providers: Object.freeze({
    users: Object.freeze({
      driver: process.env.AUTH_USER_PROVIDER || 'mongo',
      collection: process.env.AUTH_USERS_COLLECTION || 'users',
      idField: process.env.AUTH_USER_ID_FIELD || '_id',
      passwordField: process.env.AUTH_PASSWORD_FIELD || 'password_hash',
      objectId: process.env.AUTH_MONGO_OBJECT_ID !== 'false',
      rememberTokenField: 'remember_token',
      apiTokenHashField: 'api_token_hash',
      users: Object.freeze([]),
    }),
  }),

  hashing: Object.freeze({
    secret: process.env.AUTH_TOKEN_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
    tokenHash: 'hmac-sha256',
    tokenEncoding: 'hex',
    cost: Number(process.env.AUTH_SCRYPT_N || 16384),
    blockSize: Number(process.env.AUTH_SCRYPT_R || 8),
    parallelization: Number(process.env.AUTH_SCRYPT_P || 1),
    keyLen: Number(process.env.AUTH_SCRYPT_KEYLEN || 64),
    pepper: process.env.AUTH_PASSWORD_PEPPER || '',
  }),

  tokens: Object.freeze({
    collection: process.env.AUTH_TOKENS_COLLECTION || 'auth_tokens',
    prefix: process.env.AUTH_TOKEN_PREFIX || 'rn_pat_',
    ttl: process.env.AUTH_TOKEN_TTL || '30d',
  }),

  remember: Object.freeze({
    collection: process.env.AUTH_REMEMBER_COLLECTION || 'auth_remember_tokens',
    cookie: process.env.AUTH_REMEMBER_COOKIE || 'rawnode_remember',
    ttl: process.env.AUTH_REMEMBER_TTL || '30d',
  }),

  limiter: Object.freeze({
    driver: process.env.AUTH_LIMITER_DRIVER || 'memory',
    maxAttempts: Number(process.env.AUTH_LOGIN_MAX_ATTEMPTS || 5),
    decay: process.env.AUTH_LOGIN_DECAY || '60s',
    prefix: 'auth:login:',
  }),

  mfa: Object.freeze({
    issuer: process.env.APP_NAME || 'RawNode',
    recoveryCodeCount: 8,
    totp: Object.freeze({ step: 30, digits: 6, window: 1 }),
  }),

  middleware: Object.freeze({
    redirectTo: process.env.AUTH_LOGIN_ROUTE || '/login',
    redirectAuthenticatedTo: process.env.AUTH_HOME_ROUTE || '/',
    failOnConfigurationError: true,
    optionalErrorPolicy: process.env.AUTH_OPTIONAL_ERROR_POLICY || 'propagate',
  }),

  views: Object.freeze({
    enabled: bool('AUTH_VIEW_ENABLED', true),
    helpers: bool('AUTH_VIEW_HELPERS', true),
    directives: bool('AUTH_VIEW_DIRECTIVES', true),
    composer: bool('AUTH_VIEW_COMPOSER', true),
    defaultGuard: process.env.AUTH_VIEW_GUARD || process.env.AUTH_GUARD || 'web',
    roleFallback: bool('AUTH_VIEW_ROLE_FALLBACK', true),
  }),

  metrics: Object.freeze({
    enabled: process.env.AUTH_METRICS !== 'false',
    prefix: process.env.AUTH_METRICS_PREFIX || 'rawnode_auth',
  }),

  audit: Object.freeze({
    enabled: process.env.AUTH_AUDIT !== 'false',
  }),

  tenancy: Object.freeze({
    enabled: bool('AUTH_TENANCY', false),
  }),

  diagnostics: Object.freeze({
    logOnBoot: process.env.AUTH_DIAGNOSTICS_LOG !== 'false',
    failFast: bool('AUTH_FAIL_FAST', production),
  }),
});
