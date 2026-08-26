'use strict';

// src/auth/src/integrations/AuthServiceProvider.js

import { AuthManager } from '../auth-manager.js';
import { AuthRequestContext } from '../context/AuthRequestContext.js';
import { AuthCrypto } from '../crypto.js';
import { Gate } from '../gate.js';
import { AuthMetrics } from '../metrics.js';
import { AuthAudit } from '../audit.js';
import { RateLimiter, MemoryRateLimitStore, RedisRateLimitStore, CacheRateLimitStore } from '../limiter.js';
import { TokenRepository } from '../repositories/token-repository.js';
import { RememberTokenRepository } from '../repositories/remember-token-repository.js';
import { MfaManager } from '../mfa-manager.js';
import { TwoFactor } from '../two-factor.js';
import {
  createAuthContextMiddleware,
  createAuthMiddleware,
  createAnyGuardMiddleware,
  createAllGuardsMiddleware,
  createGuestMiddleware,
  createCanMiddleware,
  createAbilitiesMiddleware,
  createMfaMiddleware,
  createAssuranceMiddleware,
  createVerifiedMiddleware,
  createPasswordConfirmedMiddleware,
  createAccountActiveMiddleware,
  createTokenTypeMiddleware,
  createTenantMiddleware,
  createRiskMiddleware,
} from '../middleware/authenticate.js';
import { AuthConfiguration } from '../configuration/AuthConfiguration.js';
import { IDENTITY_COMMANDS } from '../console/commands.js';
import { IdentityStudioManager } from '../studio/IdentityStudioManager.js';

/* -------------------------------------------------------------------------- */
/* Small zero-dependency provider utilities                                    */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|mfa|totp|recovery/i;

function allowsBackgroundAutoStart(app) {
  try {
    if (typeof app?.allowsBackgroundAutoStart === 'function') return app.allowsBackgroundAutoStart() === true;
    const intent = app?.invocationContext || app?.invocation || app?.bootIntent || null;
    if (intent && typeof intent === 'object') return intent.allowBackgroundAutoStart === true || intent.backgroundAutoStart === true;
  } catch {}
  return false;
}

function middlewareFactory(factory) {
  Object.defineProperty(factory, 'middlewareFactory', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: true,
  });
  return factory;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepGet(obj, path, fallback = undefined) {
  if (!obj || typeof path !== 'string' || path.length === 0) return fallback;
  const parts = path.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur == null) return fallback;
    cur = cur[part];
  }
  return cur === undefined ? fallback : cur;
}

function deepMerge(...objects) {
  const out = {};
  for (const obj of objects) {
    if (!isPlainObject(obj)) continue;
    for (const [key, value] of Object.entries(obj)) {
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
      else if (isPlainObject(value)) out[key] = deepMerge(value);
      else if (Array.isArray(value)) out[key] = value.slice();
      else out[key] = value;
    }
  }
  return out;
}

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim();
  return s.length ? s : undefined;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;
  const s = value.trim().toLowerCase();
  if (TRUE.has(s)) return true;
  if (FALSE.has(s)) return false;
  return fallback;
}

function parseInteger(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, key, fallback);
}

function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
  } catch {}

  try {
    if (typeof app?.container?.has === 'function' && app.container.has(key)) return true;
  } catch {}

  return false;
}

function safeResolve(appOrContainer, key, fallback = null) {
  try {
    if (typeof appOrContainer?.resolve === 'function') {
      const value = appOrContainer.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  try {
    if (typeof appOrContainer?.container?.resolve === 'function') {
      const value = appOrContainer.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  return fallback;
}

function resolveFirst(app, keys, fallback = null) {
  for (const key of keys) {
    if (!safeHas(app, key)) continue;
    const value = safeResolve(app, key, null);
    if (value !== null && value !== undefined) return value;
  }
  return fallback;
}

function resolveLogger(app) {
  const logger = resolveFirst(app, ['logger', 'log'], null);
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function redact(value) {
  if (value == null) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((entry) => redact(entry));
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    out[key] = SECRETISH.test(key) ? '[redacted]' : redact(child);
  }
  return out;
}

function nodeEnv() {
  return envString('APP_ENV') || envString('NODE_ENV') || 'development';
}

function isProduction() {
  return nodeEnv() === 'production';
}

function appName(config) {
  return envString('APP_NAME') || configGet(config, 'app.name', 'RawNode');
}

function resolveAppKey(config, authConfig = {}) {
  return (
    authConfig?.hashing?.secret ||
    configGet(config, 'auth.hashing.secret', null) ||
    configGet(config, 'app.key', null) ||
    configGet(config, 'jwt.secret', null) ||
    envString('AUTH_TOKEN_SECRET') ||
    envString('APP_KEY') ||
    envString('RAWNODE_APP_KEY') ||
    envString('JWT_SECRET') ||
    'rawnode_secret_change_me'
  );
}

function defaultAuthConfig(config) {
  const secret = resolveAppKey(config);

  return {
    profile: envString('AUTH_PROFILE') || (isProduction() ? 'production' : 'enterprise'),

    defaults: {
      guard: envString('AUTH_GUARD') || 'web',
      provider: envString('AUTH_PROVIDER') || 'users',
    },

    context: {
      enabled: parseBool(envString('AUTH_CONTEXT_ENABLED'), true),
      global: parseBool(envString('AUTH_CONTEXT_GLOBAL'), true),
      eager: envString('AUTH_CONTEXT_EAGER') || 'credentials',
      errorPolicy: envString('AUTH_CONTEXT_ERROR_POLICY') || 'propagate',
      resolutionTimeoutMs: parseInteger(envString('AUTH_CONTEXT_TIMEOUT_MS'), isProduction() ? 5_000 : 7_500),
      maxGuards: parseInteger(envString('AUTH_CONTEXT_MAX_GUARDS'), isProduction() ? 8 : 12),
      attachRequestHelpers: parseBool(envString('AUTH_CONTEXT_REQUEST_HELPERS'), true),
      exposeViewState: parseBool(envString('AUTH_CONTEXT_VIEW_STATE'), true),
    },

    guards: {
      web: {
        driver: 'session',
        provider: 'users',
        remember: true,
        rememberTtl: envString('AUTH_REMEMBER_TTL') || '30d',
        destroySessionOnLogout: false,
      },

      api: {
        driver: 'token',
        provider: 'users',
        repository: true,
        header: 'authorization',
        bearerPrefix: 'Bearer ',
      },

      jwt: {
        driver: 'jwt',
        provider: 'users',
        lookupUser: parseBool(envString('AUTH_JWT_LOOKUP_USER'), false),
        secret: envString('JWT_SECRET') || secret,
        verify: {
          algorithms: ['HS256', 'RS256', 'ES256'],
          issuer: envString('JWT_ISSUER'),
          audience: envString('JWT_AUDIENCE'),
          nonBlocking: true,
        },
      },
    },

    providers: {
      users: {
        driver: envString('AUTH_USER_PROVIDER') || 'mongo',
        collection: envString('AUTH_USERS_COLLECTION') || 'users',
        idField: envString('AUTH_USER_ID_FIELD') || '_id',
        passwordField: envString('AUTH_PASSWORD_FIELD') || 'password',
        objectId: envString('AUTH_MONGO_OBJECT_ID') !== 'false',
        rememberTokenField: 'remember_token',
        apiTokenHashField: 'api_token_hash',
        users: [],
      },
    },

    hashing: {
      secret,
      tokenHash: envString('AUTH_TOKEN_HASH') || 'hmac-sha256',
      tokenEncoding: envString('AUTH_TOKEN_ENCODING') || 'hex',
      cost: parseInteger(envString('AUTH_SCRYPT_N'), 16384),
      blockSize: parseInteger(envString('AUTH_SCRYPT_R'), 8),
      parallelization: parseInteger(envString('AUTH_SCRYPT_P'), 1),
      keyLen: parseInteger(envString('AUTH_SCRYPT_KEYLEN'), 64),
      pepper: envString('AUTH_PASSWORD_PEPPER') || envString('HASH_PEPPER') || '',
    },

    tokens: {
      collection: envString('AUTH_TOKENS_COLLECTION') || 'auth_tokens',
      prefix: envString('AUTH_TOKEN_PREFIX') || 'rn_pat_',
      ttl: envString('AUTH_TOKEN_TTL') || '30d',
    },

    remember: {
      collection: envString('AUTH_REMEMBER_COLLECTION') || 'auth_remember_tokens',
      cookie: envString('AUTH_REMEMBER_COOKIE') || 'rawnode_remember',
      ttl: envString('AUTH_REMEMBER_TTL') || '30d',
    },

    limiter: {
      driver: envString('AUTH_LIMITER_DRIVER') || 'memory',
      maxAttempts: parseInteger(envString('AUTH_LOGIN_MAX_ATTEMPTS'), 5),
      decay: envString('AUTH_LOGIN_DECAY') || '60s',
      prefix: 'auth:login:',
      memory: {
        sweepMs: parseInteger(envString('AUTH_LIMITER_SWEEP_MS'), 60_000),
        maxKeys: parseInteger(envString('AUTH_LIMITER_MAX_KEYS'), 250_000),
      },
    },

    mfa: {
      issuer: appName(config),
      recoveryCodeCount: 8,
      totp: { step: 30, digits: 6, window: 1 },
    },

    metrics: {
      enabled: envString('AUTH_METRICS') !== 'false',
      prefix: envString('AUTH_METRICS_PREFIX') || 'rawnode_auth',
    },

    audit: {
      enabled: envString('AUTH_AUDIT') !== 'false',
    },

    tenancy: {
      enabled: parseBool(envString('AUTH_TENANCY'), false),
    },

    middleware: {
      redirectTo: envString('AUTH_LOGIN_ROUTE') || '/login',
      redirectAuthenticatedTo: envString('AUTH_HOME_ROUTE') || '/',
      failOnConfigurationError: true,
      optionalErrorPolicy: envString('AUTH_OPTIONAL_ERROR_POLICY') || 'propagate',
    },

    views: {
      enabled: parseBool(envString('AUTH_VIEW_ENABLED'), true),
      helpers: parseBool(envString('AUTH_VIEW_HELPERS'), true),
      directives: parseBool(envString('AUTH_VIEW_DIRECTIVES'), true),
      composer: parseBool(envString('AUTH_VIEW_COMPOSER'), true),
      defaultGuard: envString('AUTH_VIEW_GUARD') || envString('AUTH_GUARD') || 'web',
    },

    diagnostics: {
      logOnBoot: envString('AUTH_DIAGNOSTICS_LOG') !== 'false',
      failFast: parseBool(envString('AUTH_FAIL_FAST'), isProduction()),
    },
  };
}

function resolveAuthConfig(app) {
  const config = safeResolve(app, 'config', app?.config || null);
  const fromConfig =
    configGet(config, 'auth', null) ||
    configGet(config, 'services.auth', null) ||
    app?.config?.auth ||
    {};

  const merged = deepMerge(defaultAuthConfig(config), fromConfig);
  const secret = resolveAppKey(config, merged);

  merged.hashing = {
    ...(merged.hashing || {}),
    secret,
  };

  if (merged.guards?.jwt) {
    merged.guards.jwt.secret = merged.guards.jwt.secret || envString('JWT_SECRET') || secret;
    merged.guards.jwt.verify = {
      ...(merged.guards.jwt.verify || {}),
      issuer: merged.guards.jwt.verify?.issuer || envString('JWT_ISSUER'),
      audience: merged.guards.jwt.verify?.audience || envString('JWT_AUDIENCE'),
      nonBlocking: merged.guards.jwt.verify?.nonBlocking !== false,
    };
  }

  if (merged.mfa && !merged.mfa.issuer) merged.mfa.issuer = appName(config);

  return merged;
}

function resolveDb(app) {
  return resolveFirst(app, ['db', 'mongo.db', 'database.db', 'rawmongo.db'], null) ||
    (() => {
      const mongo = resolveFirst(app, ['mongo', 'database', 'rawmongo'], null);
      if (mongo && typeof mongo.db === 'function') return mongo.db();
      return mongo;
    })();
}

function resolveJwt(app) {
  return resolveFirst(app, ['jwt.runtime', 'jwt', 'jwt.signer', 'jwt.verifier'], null);
}

function resolveRedis(app) {
  return resolveFirst(app, ['redis', 'redis.client', 'cache.redis'], null);
}

function resolveAccess(app) {
  return resolveFirst(app, ['access', 'access.manager'], null);
}

function resolveSecurity(app) {
  return resolveFirst(app, ['security', 'security.manager'], null);
}

function resolveSession(app) {
  return resolveFirst(app, ['session.manager', 'session'], null);
}

function resolveCache(app) {
  return resolveFirst(app, ['cache', 'cache.store', 'cache.default'], null);
}

function resolveEvents(app) {
  return resolveFirst(app, ['events', 'event.dispatcher', 'event.bus'], null);
}

function createCacheRateLimitStore(cache, options = {}) {
  return new CacheRateLimitStore(cache, options);
}

function createLimiterStore(app, authConfig) {
  const limiterCfg = authConfig.limiter || {};
  const driver = String(limiterCfg.driver || limiterCfg.storeDriver || (typeof limiterCfg.store === 'string' ? limiterCfg.store : '') || 'memory').toLowerCase();

  if (isPlainObject(limiterCfg.store) && (typeof limiterCfg.store.incrementAtomic === 'function' || typeof limiterCfg.store.consume === 'function')) {
    return limiterCfg.store;
  }

  if (driver === 'redis') {
    const redis = resolveRedis(app);
    if (redis) return new RedisRateLimitStore(redis, { prefix: limiterCfg.redis?.prefix || limiterCfg.prefix || '' });
    if (['production', 'strict'].includes(String(authConfig.profile))) {
      throw Object.assign(new Error('Redis auth limiter is configured but the Redis binding is unavailable.'), { code: 'AUTH_LIMITER_REDIS_UNAVAILABLE' });
    }
  }

  if (driver === 'cache') {
    const cache = resolveCache(app);
    if (cache) return createCacheRateLimitStore(cache, { distributed: !!resolveRedis(app) });
    if (['production', 'strict'].includes(String(authConfig.profile))) {
      throw Object.assign(new Error('Cache auth limiter is configured but the cache binding is unavailable.'), { code: 'AUTH_LIMITER_CACHE_UNAVAILABLE' });
    }
  }

  return new MemoryRateLimitStore({
    ...(limiterCfg.memory || {}),
    sweepMs: allowsBackgroundAutoStart(app)
      ? (limiterCfg.memory?.sweepMs ?? 60_000)
      : 0,
  });
}

function makeDeps(app, authConfig) {
  return {
    app,
    appKey: authConfig.hashing?.secret,
    hasher: safeResolve(app, 'auth.hasher'),
    gate: safeResolve(app, 'auth.gate'),
    metrics: safeResolve(app, 'auth.metrics'),
    audit: safeResolve(app, 'auth.audit'),
    limiter: safeResolve(app, 'auth.limiter'),
    tokens: safeResolve(app, 'auth.tokens'),
    remember: safeResolve(app, 'auth.remember'),
    twoFactor: safeResolve(app, 'auth.twoFactor'),
    limiterStore: safeResolve(app, 'auth.limiter.store'),
    db: () => resolveDb(app),
    jwt: () => resolveJwt(app),
    cache: () => resolveCache(app),
    redis: () => resolveRedis(app),
    access: () => resolveAccess(app),
    security: () => resolveSecurity(app),
    session: () => resolveSession(app),
    events: () => resolveEvents(app),
    logger: () => resolveLogger(app),
    tenantResolver: authConfig.tenancy?.resolver || null,
    ownership: {
      metrics: true,
      audit: true,
      gate: true,
      tokens: true,
      remember: true,
      limiter: true,
      identity: true,
      mfa: true,
    },
    contextResolver: (context = {}) => {
      const req = context.req || context.request || safeResolve(app, 'request', null);
      if (req?.authContext) return req.authContext;
      try {
        const resolved = safeResolve(app, 'auth.context', null);
        return resolved && typeof resolved.snapshot === 'function' ? resolved : null;
      } catch {
        return null;
      }
    },
  };
}

function bindSingleton(app, key, factory) {
  if (safeHas(app, key)) return;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof app?.container?.singleton === 'function') app.container.singleton(key, factory);
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
}

function bindRequestScope(app, key, factory) {
  if (safeHas(app, key)) return;
  if (typeof app?.container?.requestScope === 'function') return app.container.requestScope(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, 'request');
}

function alias(app, aliasKey, targetKey) {
  try {
    if (typeof app?.container?.alias === 'function') app.container.alias(aliasKey, targetKey);
  } catch {}
}

function tag(app, key, ...tags) {
  try {
    app?.container?.tag?.(key, ...tags);
  } catch {}
}

function defineGetter(obj, name, getter) {
  if (!obj || Object.prototype.hasOwnProperty.call(obj, name)) return;
  Object.defineProperty(obj, name, {
    configurable: true,
    enumerable: false,
    get: getter,
  });
}

function defineMethod(obj, name, fn) {
  if (!obj || Object.prototype.hasOwnProperty.call(obj, name)) return;
  Object.defineProperty(obj, name, {
    configurable: true,
    enumerable: false,
    writable: false,
    value: fn,
  });
}

function createAuthAccessor(app) {
  const accessor = function authAccessor(guardName = null, context = {}) {
    const manager = safeResolve(app, 'auth');
    if (!manager) throw new Error('[auth] Auth manager is not registered.');
    if (arguments.length === 0) return manager;
    return manager.guard(guardName, context);
  };

  return new Proxy(accessor, {
    get(target, prop) {
      if (prop in target) return target[prop];
      const manager = safeResolve(app, 'auth');
      const value = manager?.[prop];
      return typeof value === 'function' ? value.bind(manager) : value;
    },
    apply(target, thisArg, args) {
      return target.apply(thisArg, args);
    },
  });
}

function looksLikeAuthContext(value) {
  return !!value && typeof value === 'object' && (
    value.req || value.request || value.session || value.authContext || value.raw || value.headers
  );
}

function currentAuthTransport(app, supplied = null) {
  if (looksLikeAuthContext(supplied)) return supplied;
  const req = safeResolve(app, 'request', null);
  const res = safeResolve(app, 'response', null);
  return { req, request: req, res, response: res, session: req?.session || null };
}

async function appCan(app, authorize, ...input) {
  const args = input.slice();
  const context = looksLikeAuthContext(args[0]) && typeof args[1] === 'string'
    ? args.shift()
    : currentAuthTransport(app);
  const ability = args.shift();
  if (!ability) return false;
  const subject = args.shift() ?? null;
  const manager = safeResolve(app, 'auth');
  const user = await manager.user(context);
  const access = safeResolve(app, 'access', null) || safeResolve(app, 'access.manager', null);

  if (access) {
    const method = authorize ? access.authorize : access.can;
    if (typeof method === 'function') return await method.call(access, user, ability, subject, context, ...args);
  }

  if (authorize) return await manager.gate().authorize(ability, user, subject, ...args);
  return !!(await manager.gate().allows(ability, user, subject, ...args));
}

function installAppHelpers(app) {
  defineGetter(app, 'auth', () => createAuthAccessor(app));
  defineGetter(app, 'gate', () => safeResolve(app, 'gate'));

  defineMethod(app, 'authManager', () => safeResolve(app, 'auth'));
  defineMethod(app, 'authContext', (context = null) => safeResolve(app, 'auth').context(currentAuthTransport(app, context), { create: true }));
  defineMethod(app, 'authGuard', (guardName = null, context = null) => safeResolve(app, 'auth').guard(guardName, currentAuthTransport(app, context)));
  defineMethod(app, 'authUser', (context = null, guardName = null) => safeResolve(app, 'auth').user(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'user', (guardName = null, context = null) => safeResolve(app, 'auth').user(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authId', (context = null, guardName = null) => safeResolve(app, 'auth').id(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authCheck', (context = null, guardName = null) => safeResolve(app, 'auth').check(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'guest', (context = null, guardName = null) => safeResolve(app, 'auth').guest(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authHasUser', (context = null, guardName = null) => safeResolve(app, 'auth').hasUser(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authViaRemember', (context = null, guardName = null) => safeResolve(app, 'auth').viaRemember(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authSnapshot', (options = {}, context = null) => safeResolve(app, 'auth').snapshot(currentAuthTransport(app, context), options));
  defineMethod(app, 'authValidate', (credentials = {}, context = null, guardName = null) => safeResolve(app, 'auth').validate(currentAuthTransport(app, context), credentials, guardName));
  defineMethod(app, 'authAttempt', (credentials = {}, options = {}, context = null) => safeResolve(app, 'auth').attempt(currentAuthTransport(app, context), credentials, options));
  defineMethod(app, 'authAttemptWhen', (credentials = {}, condition = null, options = {}, context = null) => safeResolve(app, 'auth').attemptWhen(currentAuthTransport(app, context), credentials, condition, options));
  defineMethod(app, 'authOnce', (credentials = {}, context = null, guardName = null) => safeResolve(app, 'auth').once(currentAuthTransport(app, context), credentials, guardName));
  defineMethod(app, 'authOnceUsingId', (id, context = null, guardName = null) => safeResolve(app, 'auth').onceUsingId(id, currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authSetUser', (user, context = null, guardName = null) => safeResolve(app, 'auth').setUser(user, currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authLogin', (user, options = {}, context = null) => safeResolve(app, 'auth').login(currentAuthTransport(app, context), user, options));
  defineMethod(app, 'authLoginUsingId', (id, remember = false, context = null, guardName = null) => safeResolve(app, 'auth').loginUsingId(id, currentAuthTransport(app, context), remember, guardName));
  defineMethod(app, 'authLogout', (context = null, guardName = null) => safeResolve(app, 'auth').logout(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authLogoutCurrentDevice', (context = null, guardName = null) => safeResolve(app, 'auth').logoutCurrentDevice(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authLogoutOtherDevices', (context = null, guardName = null) => safeResolve(app, 'auth').logoutOtherDevices(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'can', (...args) => appCan(app, false, ...args));
  defineMethod(app, 'cannot', async (...args) => !(await appCan(app, false, ...args)));
  defineMethod(app, 'authorize', (...args) => appCan(app, true, ...args));
  defineMethod(app, 'actingAs', (user, callback, context = null, guardName = null) => safeResolve(app, 'auth').actingAs(user, callback, currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authPrincipal', (context = null, guardName = null) => safeResolve(app, 'auth').principal(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authResult', (context = null, guardName = null) => safeResolve(app, 'auth').result(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'authAssurance', (context = null, guardName = null) => safeResolve(app, 'auth').assurance(currentAuthTransport(app, context), guardName));
  defineMethod(app, 'identity', () => safeResolve(app, 'auth').identity());
}

function installRequestBindings(app) {
  bindRequestScope(app, 'auth.context', (container) => {
    const req = safeResolve(container, 'request', null);
    const res = safeResolve(container, 'response', null);
    if (req?.authContext && typeof req.authContext.snapshot === 'function') return req.authContext;
    const manager = safeResolve(app, 'auth');
    const cfg = resolveAuthConfig(app);
    return new AuthRequestContext(manager, {
      req,
      request: req,
      res,
      response: res,
      session: req?.session || null,
    }, {
      profile: cfg.profile,
      guard: cfg.defaults?.guard,
      maxGuards: cfg.context?.maxGuards,
      resolutionTimeoutMs: cfg.context?.resolutionTimeoutMs,
    });
  });

  bindRequestScope(app, 'auth.request', (container) => safeResolve(container, 'auth.context', null));
  bindRequestScope(app, 'auth.guard', (container) => safeResolve(container, 'auth.context', null)?.guard() || null);
  bindRequestScope(app, 'auth.user', async (container) => safeResolve(container, 'auth.context', null)?.user() || null);
  bindRequestScope(app, 'auth.id', async (container) => safeResolve(container, 'auth.context', null)?.id() || null);
  bindRequestScope(app, 'auth.snapshot', async (container) => safeResolve(container, 'auth.context', null)?.snapshot() || null);
  bindRequestScope(app, 'auth.principal', async (container) => safeResolve(container, 'auth.context', null)?.principal() || null);
  bindRequestScope(app, 'auth.result', async (container) => safeResolve(container, 'auth.context', null)?.result() || null);
  bindRequestScope(app, 'auth.assurance', async (container) => safeResolve(container, 'auth.context', null)?.assurance() || null);
}

function middlewareOptions(authConfig) {
  return {
    redirectTo: authConfig.middleware?.redirectTo || '/login',
    redirectAuthenticatedTo: authConfig.middleware?.redirectAuthenticatedTo || '/',
    failOnConfigurationError: authConfig.middleware?.failOnConfigurationError !== false,
    optionalErrorPolicy: authConfig.middleware?.optionalErrorPolicy || 'propagate',
    json: authConfig.middleware?.json === true,
  };
}

function createMiddlewareFactorySet(auth, authConfig) {
  const opts = middlewareOptions(authConfig);

  return Object.freeze({
    context: (options = {}) => createAuthContextMiddleware(auth, { ...authConfig.context, ...options }),
    auth: (guards = null, options = {}) => createAuthMiddleware(auth, guards, { ...opts, ...options }),
    any: (guards = null, options = {}) => createAnyGuardMiddleware(auth, guards, { ...opts, ...options }),
    all: (guards, options = {}) => createAllGuardsMiddleware(auth, guards, { ...opts, ...options }),
    optional: (guards = null, options = {}) => createAuthMiddleware(auth, guards, { ...opts, optional: true, ...options }),
    guest: (guards = null, options = {}) => createGuestMiddleware(auth, guards, { ...opts, ...options }),
    can: (ability, ...args) => createCanMiddleware(auth, ability, ...args),
    abilities: (abilities, options = {}) => createAbilitiesMiddleware(abilities, options),
    mfa: (options = {}) => createMfaMiddleware(auth, { ...opts, ...options }),
    assurance: (minimum = 'multi-factor', options = {}) => createAssuranceMiddleware(auth, minimum, { ...opts, ...options }),
    verified: (options = {}) => createVerifiedMiddleware(auth, { ...opts, ...options }),
    passwordConfirmed: (options = {}) => createPasswordConfirmedMiddleware(auth, { ...opts, ...options }),
    active: (options = {}) => createAccountActiveMiddleware(auth, { ...opts, ...options }),
    tokenType: (types, options = {}) => createTokenTypeMiddleware(types, { ...opts, ...options }),
    tenant: (options = {}) => createTenantMiddleware(auth, { ...opts, ...options }),
    risk: (threshold = null, options = {}) => createRiskMiddleware(auth, threshold, { ...opts, ...options }),
  });
}

function installContainerMiddleware(app, authConfig) {
  bindSingleton(app, 'auth.middleware', () => createMiddlewareFactorySet(safeResolve(app, 'auth'), resolveAuthConfig(app)));

  bindSingleton(app, 'middleware.auth.context', () => createAuthContextMiddleware(safeResolve(app, 'auth'), resolveAuthConfig(app).context || {}));
  bindSingleton(app, 'middleware.auth-context', () => safeResolve(app, 'middleware.auth.context'));
  bindSingleton(app, 'middleware.auth', () => createAuthMiddleware(safeResolve(app, 'auth'), null, middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.auth.optional', () => createAuthMiddleware(safeResolve(app, 'auth'), null, { ...middlewareOptions(resolveAuthConfig(app)), optional: true }));
  bindSingleton(app, 'middleware.auth.any', () => middlewareFactory((guards, ...rest) => createAnyGuardMiddleware(safeResolve(app, 'auth'), guards, { ...middlewareOptions(resolveAuthConfig(app)), guards: rest })));
  bindSingleton(app, 'middleware.auth.all', () => middlewareFactory((guards) => createAllGuardsMiddleware(safeResolve(app, 'auth'), guards, middlewareOptions(resolveAuthConfig(app)))));
  bindSingleton(app, 'middleware.guest', () => createGuestMiddleware(safeResolve(app, 'auth'), null, middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.mfa', () => createMfaMiddleware(safeResolve(app, 'auth'), middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.mfa.strong', () => createAssuranceMiddleware(safeResolve(app, 'auth'), 'phishing-resistant', middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.verified', () => createVerifiedMiddleware(safeResolve(app, 'auth'), middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.password.confirm', () => createPasswordConfirmedMiddleware(safeResolve(app, 'auth'), middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.account.active', () => createAccountActiveMiddleware(safeResolve(app, 'auth'), middlewareOptions(resolveAuthConfig(app))));
  bindSingleton(app, 'middleware.tenant', () => createTenantMiddleware(safeResolve(app, 'auth'), middlewareOptions(resolveAuthConfig(app))));

  bindSingleton(app, 'middleware.can', () => middlewareFactory((ability, ...args) => createCanMiddleware(safeResolve(app, 'auth'), ability, ...args)));
  bindSingleton(app, 'middleware.abilities', () => middlewareFactory((...abilities) => createAbilitiesMiddleware(abilities)));
  bindSingleton(app, 'middleware.ability.any', () => middlewareFactory((...abilities) => createAbilitiesMiddleware(abilities, { mode: 'any' })));
  bindSingleton(app, 'middleware.assurance', () => middlewareFactory((minimum = 'multi-factor') => createAssuranceMiddleware(safeResolve(app, 'auth'), minimum, middlewareOptions(resolveAuthConfig(app)))));
  bindSingleton(app, 'middleware.token.type', () => middlewareFactory((...types) => createTokenTypeMiddleware(types, middlewareOptions(resolveAuthConfig(app)))));
  bindSingleton(app, 'middleware.risk', () => middlewareFactory((threshold = null) => createRiskMiddleware(safeResolve(app, 'auth'), threshold, middlewareOptions(resolveAuthConfig(app)))));

  for (const guard of Object.keys(authConfig.guards || {})) {
    bindSingleton(app, `middleware.auth.${guard}`, () => createAuthMiddleware(safeResolve(app, 'auth'), guard, middlewareOptions(resolveAuthConfig(app))));
    bindSingleton(app, `middleware.guest.${guard}`, () => createGuestMiddleware(safeResolve(app, 'auth'), guard, middlewareOptions(resolveAuthConfig(app))));
  }
}

function buildRouterMiddlewareMap(app, auth, authConfig) {
  const opts = middlewareOptions(authConfig);
  const map = Object.create(null);
  const guards = Object.keys(authConfig.guards || {});
  const defaultGuard = authConfig.defaults?.guard || null;

  map['auth.context'] = createAuthContextMiddleware(auth, authConfig.context || {});
  map['auth-context'] = map['auth.context'];
  map.auth = createAuthMiddleware(auth, defaultGuard, opts);
  map['auth.optional'] = createAuthMiddleware(auth, defaultGuard, { ...opts, optional: true });
  map['auth.any'] = middlewareFactory((...supplied) => createAnyGuardMiddleware(auth, supplied.join('|'), opts));
  map['auth.all'] = middlewareFactory((...supplied) => createAllGuardsMiddleware(auth, supplied.join('|'), opts));
  map.guest = createGuestMiddleware(auth, defaultGuard, opts);
  map.mfa = createMfaMiddleware(auth, opts);
  map['mfa.strong'] = createAssuranceMiddleware(auth, 'phishing-resistant', opts);
  map.assurance = middlewareFactory((minimum = 'multi-factor') => createAssuranceMiddleware(auth, minimum, opts));
  map.verified = createVerifiedMiddleware(auth, opts);
  map['password.confirm'] = createPasswordConfirmedMiddleware(auth, opts);
  map['account.active'] = createAccountActiveMiddleware(auth, opts);
  map.tenant = createTenantMiddleware(auth, opts);
  map['token.type'] = middlewareFactory((...types) => createTokenTypeMiddleware(types, opts));
  map.risk = middlewareFactory((threshold = null) => createRiskMiddleware(auth, threshold, opts));
  map.can = middlewareFactory((ability, ...args) => createCanMiddleware(auth, ability, ...args));
  map.abilities = middlewareFactory((...abilities) => createAbilitiesMiddleware(abilities));
  map['ability.any'] = middlewareFactory((...abilities) => createAbilitiesMiddleware(abilities, { mode: 'any' }));

  for (const guard of guards) {
    map[`auth:${guard}`] = createAuthMiddleware(auth, guard, opts);
    map[`auth.${guard}`] = createAuthMiddleware(auth, guard, opts);
    map[`auth:${guard}:optional`] = createAuthMiddleware(auth, guard, { ...opts, optional: true });
    map[`auth.${guard}.optional`] = createAuthMiddleware(auth, guard, { ...opts, optional: true });
    map[`guest:${guard}`] = createGuestMiddleware(auth, guard, opts);
    map[`guest.${guard}`] = createGuestMiddleware(auth, guard, opts);
  }

  const abilityAliases = authConfig.middleware?.abilities || authConfig.middleware?.abilityAliases || {};
  for (const [name, abilities] of Object.entries(abilityAliases)) map[name] = createAbilitiesMiddleware(abilities);

  const canAliases = authConfig.middleware?.can || authConfig.middleware?.canAliases || {};
  for (const [name, spec] of Object.entries(canAliases)) {
    const arr = Array.isArray(spec) ? spec : [spec];
    const [ability, ...args] = arr;
    if (ability) map[name] = createCanMiddleware(auth, ability, ...args);
  }

  return map;
}

function installRouterMiddleware(app) {
  const router = safeResolve(app, 'router', null);
  const auth = safeResolve(app, 'auth', null);
  if (!router || !auth) return false;

  const authConfig = resolveAuthConfig(app);
  const existing = router.middlewareMap || Object.create(null);
  const next = {
    ...existing,
    ...buildRouterMiddlewareMap(app, auth, authConfig),
  };

  if (typeof router.setMiddlewareMap === 'function') router.setMiddlewareMap(next);
  else router.middlewareMap = next;

  return true;
}

function installKernelAuthContext(app, kernel = null) {
  const cfg = resolveAuthConfig(app);
  if (cfg.context?.enabled === false || cfg.context?.global === false) return false;
  const target = kernel || safeResolve(app, 'Kernel', null) || safeResolve(app, 'kernel', null) || safeResolve(app, 'http.kernel', null);
  if (!target || typeof target.useAfterSession !== 'function') return false;
  const middleware = safeResolve(app, 'middleware.auth.context', null)
    || createAuthContextMiddleware(safeResolve(app, 'auth'), cfg.context || {});
  target.useAfterSession(middleware, { id: 'auth.context' });
  return true;
}

function installKernelMiddleware(app) {
  const kernel = safeResolve(app, 'Kernel', null) || safeResolve(app, 'kernel', null);
  const auth = safeResolve(app, 'auth', null);
  if (!kernel || !auth) return false;

  const authConfig = resolveAuthConfig(app);
  const map = buildRouterMiddlewareMap(app, auth, authConfig);

  if (!kernel.routeMiddleware) kernel.routeMiddleware = Object.create(null);
  Object.assign(kernel.routeMiddleware, map);

  if (kernel.router) {
    if (typeof kernel.router.setMiddlewareMap === 'function') kernel.router.setMiddlewareMap(kernel.routeMiddleware);
    else kernel.router.middlewareMap = { ...(kernel.router.middlewareMap || {}), ...kernel.routeMiddleware };
  }

  installKernelAuthContext(app, kernel);
  return true;
}

function installMiddlewareResolutionHooks(app) {
  const container = app?.container;
  if (!container || typeof container.onResolved !== 'function') return false;

  container.onResolved('router', (_key, router) => {
    try {
      const auth = safeResolve(app, 'auth', null);
      if (!auth) return;
      const map = buildRouterMiddlewareMap(app, auth, resolveAuthConfig(app));
      const next = { ...(router.middlewareMap || {}), ...map };
      if (typeof router.setMiddlewareMap === 'function') router.setMiddlewareMap(next);
      else router.middlewareMap = next;
    } catch {}
  });

  const applyKernel = (_key, kernel) => {
    try {
      const auth = safeResolve(app, 'auth', null);
      if (!auth || !kernel) return;
      const map = buildRouterMiddlewareMap(app, auth, resolveAuthConfig(app));
      if (!kernel.routeMiddleware) kernel.routeMiddleware = Object.create(null);
      Object.assign(kernel.routeMiddleware, map);
      if (kernel.router) {
        if (typeof kernel.router.setMiddlewareMap === 'function') kernel.router.setMiddlewareMap(kernel.routeMiddleware);
        else kernel.router.middlewareMap = { ...(kernel.router.middlewareMap || {}), ...kernel.routeMiddleware };
      }
      installKernelAuthContext(app, kernel);
    } catch {}
  };

  container.onResolved('Kernel', applyKernel);
  container.onResolved('kernel', applyKernel);
  container.onResolved('http.kernel', applyKernel);
  return true;
}

function hydrateGateFromConfig(app) {
  const authConfig = resolveAuthConfig(app);
  const gate = safeResolve(app, 'gate', null);
  if (!gate) return { abilities: 0, policies: 0, before: 0, after: 0 };

  const abilities = authConfig.abilities || authConfig.gates || authConfig.authorization?.abilities || {};
  const policies = authConfig.policies || authConfig.authorization?.policies || {};
  const before = authConfig.before || authConfig.authorization?.before || [];
  const after = authConfig.after || authConfig.authorization?.after || [];

  let abilityCount = 0;
  for (const [ability, callback] of Object.entries(abilities)) {
    if (typeof callback !== 'function') continue;
    gate.define(ability, callback);
    abilityCount++;
  }

  let policyCount = 0;
  for (const [model, policy] of Object.entries(policies)) {
    if (!policy) continue;
    gate.policy(model, policy);
    policyCount++;
  }

  let beforeCount = 0;
  const beforeList = Array.isArray(before) ? before : [before];
  for (const callback of beforeList) {
    if (typeof callback !== 'function') continue;
    gate.before(callback);
    beforeCount++;
  }

  let afterCount = 0;
  const afterList = Array.isArray(after) ? after : [after];
  for (const callback of afterList) {
    if (typeof callback !== 'function') continue;
    gate.after(callback);
    afterCount++;
  }

  return { abilities: abilityCount, policies: policyCount, before: beforeCount, after: afterCount };
}

function collectionExistsViaConfig(authConfig, collectionName) {
  return !!collectionName && typeof collectionName === 'string' && collectionName.trim().length > 0;
}

function providerDiagnostics(app, authConfig, auth = null) {
  const errors = [];
  const warnings = [];
  const info = [];
  const prod = isProduction();
  const hasDb = !!resolveDb(app);
  const hasCache = !!resolveCache(app);
  const hasEvents = !!resolveEvents(app);
  const hasJwt = !!resolveJwt(app);

  if (!authConfig.defaults?.guard) errors.push('auth.defaults.guard is missing.');
  if (!authConfig.defaults?.provider) errors.push('auth.defaults.provider is missing.');

  if (!authConfig.guards?.[authConfig.defaults?.guard]) {
    errors.push(`Default auth guard [${authConfig.defaults?.guard}] is not configured.`);
  }

  if (!authConfig.providers?.[authConfig.defaults?.provider]) {
    errors.push(`Default auth provider [${authConfig.defaults?.provider}] is not configured.`);
  }

  const secret = authConfig.hashing?.secret;
  if (prod && (!secret || secret === 'rawnode_secret_change_me' || secret === 'rawnode_secret')) {
    errors.push('Production auth requires a strong APP_KEY / RAWNODE_APP_KEY / AUTH_TOKEN_SECRET.');
  }

  if (authConfig.hashing?.tokenHash === 'plain' && prod) {
    errors.push('auth.hashing.tokenHash=plain is not allowed in production.');
  }

  for (const [name, guard] of Object.entries(authConfig.guards || {})) {
    if (!guard.driver) errors.push(`Guard [${name}] is missing driver.`);
    if (guard.provider && !authConfig.providers?.[guard.provider]) {
      errors.push(`Guard [${name}] references missing provider [${guard.provider}].`);
    }
    if (guard.driver === 'session' && !safeHas(app, 'session.middleware')) {
      warnings.push(`Session guard [${name}] is configured but session.middleware is not registered yet.`);
    }
    if (guard.driver === 'jwt' && !hasJwt) {
      warnings.push(`JWT guard [${name}] is configured but no jwt service is currently registered; fallback verification will be used.`);
    }
    if (prod && guard.driver === 'jwt' && !(guard.verify?.issuer || guard.issuer)) {
      warnings.push(`JWT guard [${name}] should configure verify.issuer in production.`);
    }
    if (prod && guard.driver === 'jwt' && !(guard.verify?.audience || guard.audience)) {
      warnings.push(`JWT guard [${name}] should configure verify.audience in production.`);
    }
    if (prod && guard.queryKey) warnings.push(`Guard [${name}] should not accept access tokens from query strings in production.`);
  }

  for (const [name, provider] of Object.entries(authConfig.providers || {})) {
    if (provider.driver === 'mongo' && !hasDb) warnings.push(`Provider [${name}] uses Mongo but db is not currently resolvable.`);
    if (provider.driver === 'memory' && prod && provider.allowInProduction !== true) {
      warnings.push(`Provider [${name}] uses memory storage in production.`);
    }
  }

  const limiterDriver = String(authConfig.limiter?.driver || authConfig.limiter?.store || 'memory').toLowerCase();
  if (prod && limiterDriver === 'memory' && !hasCache) {
    warnings.push('Auth limiter is memory-backed in production; use auth.limiter.driver="cache" when cache is available for multi-worker deployments.');
  }

  if (!hasEvents && authConfig.audit?.enabled !== false) {
    info.push('Auth audit is enabled without an event bus; audit logs will use the logger only.');
  }

  if (!collectionExistsViaConfig(authConfig, authConfig.tokens?.collection)) {
    warnings.push('auth.tokens.collection is empty; personal access tokens may fall back to memory storage.');
  }

  if (!collectionExistsViaConfig(authConfig, authConfig.remember?.collection)) {
    warnings.push('auth.remember.collection is empty; remember-me tokens may fall back to memory storage.');
  }

  const managerDiagnostics = auth?.diagnose?.();
  if (managerDiagnostics?.errors?.length) errors.push(...managerDiagnostics.errors);
  if (managerDiagnostics?.warnings?.length) warnings.push(...managerDiagnostics.warnings);

  return { ok: errors.length === 0, errors, warnings, info };
}

function bindDiagnostics(app) {
  bindSingleton(app, 'auth.diagnostics', () => ({
    inspect: () => providerDiagnostics(app, resolveAuthConfig(app), safeResolve(app, 'auth', null)),
    redactedConfig: () => redact(resolveAuthConfig(app)),
    middlewareAliases: () => Object.keys(safeResolve(app, 'router', {})?.middlewareMap || {}).filter((key) => key === 'auth' || key.startsWith('auth') || key.startsWith('guest') || key.startsWith('mfa')),
  }));
}

function bindIndexPlan(app) {
  bindSingleton(app, 'auth.indexes', () => ({
    plan() {
      const cfg = resolveAuthConfig(app);
      return [
        {
          collection: cfg.tokens?.collection || 'auth_tokens',
          indexes: [
            { keys: { user_id: 1, revoked_at: 1 }, options: { name: 'auth_tokens_user_revoked' } },
            { keys: { expires_at: 1 }, options: { name: 'auth_tokens_expires_at' } },
            { keys: { token_hash: 1 }, options: { name: 'auth_tokens_hash', unique: false } },
          ],
        },
        {
          collection: cfg.remember?.collection || 'auth_remember_tokens',
          indexes: [
            { keys: { user_id: 1, revoked_at: 1 }, options: { name: 'auth_remember_user_revoked' } },
            { keys: { expires_at: 1 }, options: { name: 'auth_remember_expires_at' } },
            { keys: { validator_hash: 1 }, options: { name: 'auth_remember_hash', unique: false } },
          ],
        },
      ];
    },

    async ensure() {
      const db = resolveDb(app);
      if (!db) return { ok: false, reason: 'db_unavailable' };
      const created = [];
      for (const item of this.plan()) {
        const col = typeof db.collection === 'function' ? db.collection(item.collection) : null;
        if (!col) continue;
        for (const index of item.indexes) {
          if (typeof col.createIndex === 'function') {
            await col.createIndex(index.keys, index.options || {});
            created.push({ collection: item.collection, name: index.options?.name || Object.keys(index.keys).join('_') });
          }
        }
      }
      return { ok: true, created };
    },
  }));
}

async function dispatchEvent(app, name, payload = {}) {
  try {
    const events = resolveEvents(app);
    if (events && typeof events.dispatch === 'function') await events.dispatch(name, payload);
  } catch {}
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Foundation AuthServiceProvider
 * ---------------------------------------------------------------------------
 * Bridges the advanced #auth module into the RawNode application lifecycle.
 *
 * Responsibilities:
 * - binds the auth manager plus explicit enterprise sub-services
 * - wires gate, metrics, audit, limiter, MFA, token and remember repositories
 * - registers route/container middleware aliases
 * - installs Laravel-style app helpers/facades
 * - hydrates configured abilities/policies
 * - emits lifecycle events and provider diagnostics
 * - stays zero-dependency and non-blocking
 */
export class AuthServiceProvider {
  static priority = 8;
  static deferred = false;
  static dependencies = ['app'];
  static provides = [
    'auth',
    'auth.manager',
    'auth.context',
    'auth.request',
    'auth.guard',
    'auth.user',
    'auth.id',
    'auth.snapshot',
    'auth.principal',
    'auth.result',
    'auth.assurance',
    'auth.identity',
    'identity',
    'auth.keys',
    'auth.devices',
    'auth.sessions',
    'auth.passkeys',
    'auth.passwords',
    'auth.email-verification',
    'auth.challenges',
    'auth.federation',
    'auth.impersonation',
    'auth.tracer',
    'auth.studio',
    'auth.hasher',
    'auth.gate',
    'gate',
    'auth.metrics',
    'auth.audit',
    'auth.limiter',
    'auth.tokens',
    'auth.remember',
    'auth.mfa',
    'auth.middleware',
    'middleware.auth.context',
    'middleware.auth-context',
    'middleware.auth',
    'middleware.auth.optional',
    'middleware.auth.any',
    'middleware.auth.all',
    'middleware.guest',
    'middleware.can',
    'middleware.abilities',
    'middleware.mfa',
    'middleware.mfa.strong',
    'middleware.assurance',
    'middleware.verified',
    'middleware.password.confirm',
    'middleware.account.active',
    'middleware.token.type',
    'middleware.tenant',
    'middleware.risk',
    'command.auth.doctor',
    'command.auth.indexes',
    'command.auth.metrics',
  ];

  constructor(app) {
    this.app = app;
    this._booted = false;
    this._limiterStore = null;
  }

  register() {
    const app = this.app;
    const authConfig = resolveAuthConfig(app);
    const logger = resolveLogger(app);

    bindSingleton(app, 'auth.config.raw', () => resolveAuthConfig(app));
    bindSingleton(app, 'auth.configuration', () => new AuthConfiguration(resolveAuthConfig(app)));
    bindSingleton(app, 'auth.config', () => safeResolve(app, 'auth.configuration').toJSON());

    bindSingleton(app, 'auth.hasher', () => new AuthCrypto({
      ...(resolveAuthConfig(app).hashing || {}),
      delegate: resolveFirst(app, ['hash.manager', 'hash'], null),
    }));

    bindSingleton(app, 'auth.gate', () => new Gate({
      events: resolveEvents(app),
      logger: resolveLogger(app),
      access: resolveAccess(app),
      audit: safeResolve(app, 'auth.audit', null),
      policyResolver: (Policy) => {
        try { return app?.make?.(Policy) || app?.resolve?.(Policy) || new Policy(); }
        catch { return new Policy(); }
      },
    }));

    bindSingleton(app, 'gate', () => safeResolve(app, 'auth.gate'));

    bindSingleton(app, 'auth.metrics', () => new AuthMetrics(resolveAuthConfig(app).metrics || {}));

    bindSingleton(app, 'auth.audit', () => {
      const cfg = resolveAuthConfig(app);
      return new AuthAudit({
        ...(cfg.audit || {}),
        events: resolveEvents(app),
        logger: resolveLogger(app),
        security: resolveSecurity(app)?.audit || null,
        enabled: cfg.audit?.enabled !== false,
        failClosed: cfg.audit?.failClosed === true || cfg.profile === 'production' || cfg.profile === 'strict',
      });
    });

    bindSingleton(app, 'auth.limiter.store', () => {
      this._limiterStore = createLimiterStore(app, resolveAuthConfig(app));
      return this._limiterStore;
    });

    bindSingleton(app, 'auth.limiter', () => {
      const cfg = resolveAuthConfig(app);
      return new RateLimiter({
        ...(cfg.limiter || {}),
        store: safeResolve(app, 'auth.limiter.store'),
        requireAtomic: ['enterprise', 'production', 'strict'].includes(String(cfg.profile)),
      });
    });

    bindSingleton(app, 'auth.tokens', () => {
      const cfg = resolveAuthConfig(app);
      return new TokenRepository({
        ...(cfg.tokens || {}),
        hasher: safeResolve(app, 'auth.hasher'),
        db: () => resolveDb(app),
        logger: resolveLogger(app),
        events: resolveEvents(app),
        audit: safeResolve(app, 'auth.audit'),
      });
    });

    bindSingleton(app, 'auth.remember', () => {
      const cfg = resolveAuthConfig(app);
      return new RememberTokenRepository({
        ...(cfg.remember || {}),
        hasher: safeResolve(app, 'auth.hasher'),
        db: () => resolveDb(app),
        collection: cfg.remember?.collection || 'auth_remember_tokens',
        cookieName: cfg.remember?.cookie || cfg.remember?.cookieName || 'rawnode_remember',
        ttl: cfg.remember?.ttl || '30d',
        events: resolveEvents(app),
        audit: safeResolve(app, 'auth.audit'),
        logger: resolveLogger(app),
      });
    });

    bindSingleton(app, 'auth.twoFactor', () => new TwoFactor(resolveAuthConfig(app).mfa?.totp || {}));

    bindSingleton(app, 'auth', () => {
      const cfg = resolveAuthConfig(app);
      return new AuthManager(cfg, makeDeps(app, cfg));
    });

    bindSingleton(app, 'auth.manager', () => safeResolve(app, 'auth'));
    bindSingleton(app, 'auth.identity', () => safeResolve(app, 'auth').identity());
    bindSingleton(app, 'identity', () => safeResolve(app, 'auth.identity'));
    bindSingleton(app, 'auth.mfa', () => safeResolve(app, 'auth').mfa());
    bindSingleton(app, 'auth.keys', () => safeResolve(app, 'auth').keys());
    bindSingleton(app, 'auth.devices', () => safeResolve(app, 'auth').devices());
    bindSingleton(app, 'auth.sessions', () => safeResolve(app, 'auth').sessions());
    bindSingleton(app, 'auth.passkeys', () => safeResolve(app, 'auth').passkeys());
    bindSingleton(app, 'auth.passwords', () => safeResolve(app, 'auth').passwords());
    bindSingleton(app, 'auth.email-verification', () => safeResolve(app, 'auth').emailVerification());
    bindSingleton(app, 'auth.challenges', () => safeResolve(app, 'auth').challenges());
    bindSingleton(app, 'auth.federation', () => safeResolve(app, 'auth').federation());
    bindSingleton(app, 'auth.impersonation', () => safeResolve(app, 'auth').impersonation());
    bindSingleton(app, 'auth.tracer', () => safeResolve(app, 'auth').tracer());
    bindSingleton(app, 'auth.studio', () => {
      const cfg = resolveAuthConfig(app).studio || {};
      return new IdentityStudioManager({
        ...cfg,
        app,
        auth: () => safeResolve(app, 'auth'),
        audit: safeResolve(app, 'auth.audit'),
        logger: resolveLogger(app),
        authorize: async (action, options = {}) => {
          if (typeof cfg.authorize === 'function') return await cfg.authorize(action, options);
          const principal = options.principal || null;
          if (!principal) return cfg.mutations !== true;
          return await safeResolve(app, 'auth.gate')?.allows?.('identity.studio.mutate', principal.user || principal, action, options);
        },
      });
    });

    installContainerMiddleware(app, authConfig);
    installMiddlewareResolutionHooks(app);
    installRequestBindings(app);
    installAppHelpers(app);
    bindDiagnostics(app);
    bindIndexPlan(app);

    bindSingleton(app, 'command.auth.doctor', () => new AuthDoctorCommand(app));
    bindSingleton(app, 'command.auth.indexes', () => new AuthIndexCommand(app));
    bindSingleton(app, 'command.auth.metrics', () => new AuthMetricsCommand(app));
    const identityCommandKeys = [];
    for (const Command of IDENTITY_COMMANDS) {
      const probe = new Command(app);
      const name = String(probe.signature || '').trim().split(/\s+/)[0];
      if (!name) continue;
      const key = `command.${name.replaceAll(':', '.')}`;
      bindSingleton(app, key, () => new Command(app));
      identityCommandKeys.push(key);
    }

    // RawNode Console discovers provider-owned commands through the canonical
    // console.command tag. Binding a command alone makes it resolvable by the
    // container, but it does not make the command visible to `node raw`.
    tag(app, 'command.auth.doctor', 'console.command', 'command', 'auth.command');
    tag(app, 'command.auth.indexes', 'console.command', 'command', 'auth.command');
    tag(app, 'command.auth.metrics', 'console.command', 'command', 'auth.command');
    for (const key of identityCommandKeys) tag(app, key, 'console.command', 'command', 'auth.command', 'identity.command');

    alias(app, 'Auth', 'auth');
    alias(app, 'Gate', 'gate');

    tag(app, 'auth', 'auth', 'security');
    tag(app, 'auth.gate', 'auth', 'security');
    tag(app, 'auth.metrics', 'auth', 'observability');
    tag(app, 'auth.audit', 'auth', 'observability');

    log(logger, 'debug', '[AuthServiceProvider] bindings registered', {
      guards: Object.keys(authConfig.guards || {}),
      providers: Object.keys(authConfig.providers || {}),
    });
  }

  async boot() {
    if (this._booted) return;
    this._booted = true;

    const app = this.app;
    const logger = resolveLogger(app);
    const auth = safeResolve(app, 'auth', null);
    const authConfig = resolveAuthConfig(app);

    const gateHydration = hydrateGateFromConfig(app);
    const routerAliases = installRouterMiddleware(app);
    const kernelAliases = installKernelMiddleware(app);
    const globalContext = installKernelAuthContext(app);

    if (authConfig.lifecycle?.warmup !== false) await auth?.warmup?.({ freeze: true });

    const diagnostics = providerDiagnostics(app, authConfig, auth);
    if (authConfig.diagnostics?.logOnBoot !== false) {
      if (diagnostics.errors.length) log(logger, 'error', '[AuthServiceProvider] configuration errors', diagnostics.errors);
      if (diagnostics.warnings.length) log(logger, 'warn', '[AuthServiceProvider] configuration warnings', diagnostics.warnings);
      if (diagnostics.info.length) log(logger, 'info', '[AuthServiceProvider] configuration info', diagnostics.info);
    }

    if (diagnostics.errors.length && authConfig.diagnostics?.failFast === true) {
      throw new Error(`[AuthServiceProvider] Auth configuration failed: ${diagnostics.errors.join('; ')}`);
    }

    try {
      auth?.metrics?.()?.inc?.('provider_boot_total', { env: nodeEnv() });
    } catch {}

    await dispatchEvent(app, 'auth:provider:booted', {
      guards: Object.keys(authConfig.guards || {}),
      providers: Object.keys(authConfig.providers || {}),
      gate: gateHydration,
      routerAliases,
      kernelAliases,
      globalContext,
      profile: auth?.profile?.name || authConfig.profile || null,
      diagnostics: {
        ok: diagnostics.ok,
        errors: diagnostics.errors.length,
        warnings: diagnostics.warnings.length,
      },
    });

    // log(logger, 'info', '[AuthServiceProvider] Ready', {
    //   defaultGuard: authConfig.defaults?.guard,
    //   defaultProvider: authConfig.defaults?.provider,
    //   guards: Object.keys(authConfig.guards || {}),
    //   gate: gateHydration,
    //   routerAliases,
    //   globalContext,
    //   profile: auth?.profile?.name || authConfig.profile || null,
    // });
  }

  async teardown() {
    const app = this.app;
    const logger = resolveLogger(app);
    try { await safeResolve(app, 'auth.studio.server', null)?.close?.(); } catch {}
    try { await safeResolve(app, 'auth.studio', null)?.close?.(); } catch {}
    try { await safeResolve(app, 'auth', null)?.close?.({ drain: true }); }
    catch (error) { log(logger, 'warn', '[AuthServiceProvider] auth close failed:', error?.message || error); }
    await dispatchEvent(app, 'auth:provider:stopped', { at: Date.now() });
  }
}

export default AuthServiceProvider;

/* -------------------------------------------------------------------------- */
/* Built-in auth CLI-style commands                                            */
/* -------------------------------------------------------------------------- */

export class AuthDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'auth:doctor';
    this.description = 'Diagnose RawNode Auth configuration, bindings, middleware, and runtime health.';
  }

  async handle() {
    const app = this.app;
    const auth = safeResolve(app, 'auth', null);
    const diagnostics = providerDiagnostics(app, resolveAuthConfig(app), auth);
    const health = auth && typeof auth.health === 'function' ? await auth.health() : null;
    const router = safeResolve(app, 'router', null);

    const result = {
      ok: diagnostics.ok && (health ? health.ok !== false : true),
      env: nodeEnv(),
      health,
      diagnostics,
      services: {
        auth: safeHas(app, 'auth'),
        gate: safeHas(app, 'gate'),
        sessionMiddleware: safeHas(app, 'session.middleware'),
        db: !!resolveDb(app),
        cache: !!resolveCache(app),
        jwt: !!resolveJwt(app),
        events: !!resolveEvents(app),
      },
      middlewareAliases: Object.keys(router?.middlewareMap || {}).filter((key) => key === 'auth' || key.startsWith('auth') || key.startsWith('guest') || key.startsWith('mfa')),
      config: redact(resolveAuthConfig(app)),
    };

    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

export class AuthIndexCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'auth:indexes';
    this.description = 'Show or ensure recommended RawNode Auth Mongo indexes.';
  }

  async handle({ ensure = false } = {}) {
    const indexes = safeResolve(this.app, 'auth.indexes');
    const result = ensure ? await indexes.ensure() : { ok: true, plan: indexes.plan() };
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

export class AuthMetricsCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'auth:metrics';
    this.description = 'Print RawNode Auth metrics in snapshot or Prometheus format.';
  }

  async handle({ prometheus = false } = {}) {
    const metrics = safeResolve(this.app, 'auth.metrics', null);
    const output = prometheus && typeof metrics?.prometheus === 'function'
      ? metrics.prometheus()
      : JSON.stringify(metrics?.snapshot?.() || {}, null, 2);
    console.log(output);
    return 0;
  }
}
