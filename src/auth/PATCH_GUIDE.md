# RawNode Auth v2 Patch Guide

Module-root paths below assume the auth package/module root. If your framework path is `src/auth`, apply these files under `src/auth`.

## File: `index.js`

**Anchor**: Locate this exact line/block:

```js
export { AuthManager } from './src/auth-manager.js';
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

export { AuthManager, createAuth, authId, safeUser } from './src/auth-manager.js';
export { AuthCrypto } from './src/crypto.js';
export { Gate, AuthorizationResponse } from './src/gate.js';
export { AuthServiceProvider, AuthDoctorCommand } from './src/AuthServiceProvider.js';
export { AuthMetrics } from './src/metrics.js';
export { AuthAudit } from './src/audit.js';
export { RateLimiter, MemoryRateLimitStore } from './src/limiter.js';
export { TwoFactor } from './src/two-factor.js';
export { MfaManager, MemoryMfaStore } from './src/mfa-manager.js';
export { TokenRepository } from './src/repositories/token-repository.js';
export { RememberTokenRepository } from './src/repositories/remember-token-repository.js';
export { Authenticatable } from './src/contracts/authenticatable.js';

export {
  AuthError,
  AuthenticationException,
  InvalidCredentialsException,
  TooManyAttemptsException,
  AuthorizationException,
  MfaRequiredException,
  AuthConfigurationException,
} from './src/errors.js';

export { Guard } from './src/guards/guard.js';
export { SessionGuard } from './src/guards/session-guard.js';
export { TokenGuard } from './src/guards/token-guard.js';
export { JwtGuard } from './src/guards/jwt-guard.js';

export { UserProvider } from './src/providers/user-provider.js';
export { MemoryUserProvider } from './src/providers/memory-provider.js';
export { MongoUserProvider } from './src/providers/mongo-provider.js';

export {
  createAuthMiddleware,
  createGuestMiddleware,
  createCanMiddleware,
  createAbilitiesMiddleware,
  createMfaMiddleware,
  handleAuthError,
} from './src/middleware/authenticate.js';
```

## File: `config/auth.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

export default {
  defaults: {
    guard: process.env.AUTH_GUARD || 'web',
    provider: process.env.AUTH_PROVIDER || 'users',
  },

  guards: {
    web: {
      driver: 'session',
      provider: 'users',
      remember: true,
      rememberTtl: process.env.AUTH_REMEMBER_TTL || '30d',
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
      lookupUser: process.env.AUTH_JWT_LOOKUP_USER === 'true',
      secret: process.env.JWT_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
      verify: {
        algorithms: ['HS256', 'RS256', 'ES256'],
        issuer: process.env.JWT_ISSUER || undefined,
        audience: process.env.JWT_AUDIENCE || undefined,
        nonBlocking: true,
      },
    },
  },

  providers: {
    users: {
      driver: process.env.AUTH_USER_PROVIDER || 'mongo',
      collection: process.env.AUTH_USERS_COLLECTION || 'users',
      idField: process.env.AUTH_USER_ID_FIELD || '_id',
      passwordField: process.env.AUTH_PASSWORD_FIELD || 'password',
      objectId: process.env.AUTH_MONGO_OBJECT_ID !== 'false',
      rememberTokenField: 'remember_token',
      apiTokenHashField: 'api_token_hash',
      users: [],
    },
  },

  hashing: {
    secret: process.env.AUTH_TOKEN_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
    tokenHash: 'hmac-sha256',
    tokenEncoding: 'hex',
    cost: Number(process.env.AUTH_SCRYPT_N || 16384),
    blockSize: Number(process.env.AUTH_SCRYPT_R || 8),
    parallelization: Number(process.env.AUTH_SCRYPT_P || 1),
    keyLen: Number(process.env.AUTH_SCRYPT_KEYLEN || 64),
    pepper: process.env.AUTH_PASSWORD_PEPPER || '',
  },

  tokens: {
    collection: process.env.AUTH_TOKENS_COLLECTION || 'auth_tokens',
    prefix: process.env.AUTH_TOKEN_PREFIX || 'rn_pat_',
    ttl: process.env.AUTH_TOKEN_TTL || '30d',
  },

  remember: {
    collection: process.env.AUTH_REMEMBER_COLLECTION || 'auth_remember_tokens',
    cookie: process.env.AUTH_REMEMBER_COOKIE || 'rawnode_remember',
    ttl: process.env.AUTH_REMEMBER_TTL || '30d',
  },

  limiter: {
    maxAttempts: Number(process.env.AUTH_LOGIN_MAX_ATTEMPTS || 5),
    decay: process.env.AUTH_LOGIN_DECAY || '60s',
    prefix: 'auth:login:',
  },

  mfa: {
    issuer: process.env.APP_NAME || 'RawNode',
    recoveryCodeCount: 8,
    totp: { step: 30, digits: 6, window: 1 },
  },

  metrics: {
    enabled: process.env.AUTH_METRICS !== 'false',
    prefix: 'rawnode_auth',
  },

  audit: {
    enabled: process.env.AUTH_AUDIT !== 'false',
  },

  tenancy: {
    enabled: process.env.AUTH_TENANCY === 'true',
  },
};
```

## File: `src/AuthServiceProvider.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { AuthManager } from './auth-manager.js';
import { AuthCrypto } from './crypto.js';
import { Gate } from './gate.js';
import { AuthMetrics } from './metrics.js';
import { AuthAudit } from './audit.js';
import { RateLimiter } from './limiter.js';
import { createAuthMiddleware, createGuestMiddleware, createCanMiddleware, createAbilitiesMiddleware, createMfaMiddleware } from './middleware/authenticate.js';

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function safeConfig(config, key, fallback) { try { const v = config?.get?.(key); return v === undefined ? fallback : v; } catch { return fallback; } }

export class AuthServiceProvider {
  static dependencies = ['app'];
  static priority = 8;

  constructor(app) { this.app = app; }

  register() {
    const app = this.app;

    app.singleton?.('auth.hasher', () => new AuthCrypto(resolveAuthConfig(app).hashing || {}));
    app.singleton?.('auth.gate', () => new Gate({ events: safeResolve(app, 'events'), logger: safeResolve(app, 'logger', console) }));
    app.singleton?.('auth.metrics', () => new AuthMetrics(resolveAuthConfig(app).metrics || {}));
    app.singleton?.('auth.audit', () => new AuthAudit({ events: safeResolve(app, 'events'), logger: safeResolve(app, 'logger', console), enabled: resolveAuthConfig(app).audit?.enabled !== false }));
    app.singleton?.('auth.limiter', () => new RateLimiter(resolveAuthConfig(app).limiter || {}));

    app.singleton?.('auth', () => new AuthManager(resolveAuthConfig(app), {
      app,
      hasher: app.resolve('auth.hasher'),
      gate: app.resolve('auth.gate'),
      metrics: app.resolve('auth.metrics'),
      audit: app.resolve('auth.audit'),
      limiter: app.resolve('auth.limiter'),
      db: () => safeResolve(app, 'db') || safeResolve(app, 'database') || safeResolve(app, 'rawmongo'),
      jwt: () => safeResolve(app, 'jwt'),
      cache: () => safeResolve(app, 'cache'),
      events: () => safeResolve(app, 'events'),
      logger: () => safeResolve(app, 'logger', console),
      appKey: process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
    }));

    app.singleton?.('auth.manager', () => app.resolve('auth'));
    app.singleton?.('gate', () => app.resolve('auth').gate());

    app.singleton?.('middleware.auth', () => createAuthMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.guest', () => createGuestMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.mfa', () => createMfaMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.can', () => (ability, ...args) => createCanMiddleware(app.resolve('auth'), ability, ...args));
    app.singleton?.('middleware.abilities', () => (abilities) => createAbilitiesMiddleware(abilities));

    app.singleton?.('command.auth.doctor', () => new AuthDoctorCommand(app));
  }

  async boot() {
    const auth = safeResolve(this.app, 'auth');
    const diagnostics = auth?.diagnose?.();
    const logger = safeResolve(this.app, 'logger', console);
    if (diagnostics?.errors?.length) logger.warn?.('[auth] configuration errors', diagnostics.errors);
    if (diagnostics?.warnings?.length) logger.warn?.('[auth] configuration warnings', diagnostics.warnings);

    registerRouterAliases(this.app);
    await safeResolve(this.app, 'events')?.dispatch?.('auth:ready', { guards: Object.keys(resolveAuthConfig(this.app).guards || {}) });
  }
}

export default AuthServiceProvider;

export class AuthDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'auth:doctor'; this.description = 'Diagnose RawNode Auth configuration.'; }
  async handle() {
    const auth = this.app.resolve('auth');
    const result = await auth.health();
    const output = JSON.stringify(result, null, 2);
    console.log(output);
    return result.ok ? 0 : 1;
  }
}

function resolveAuthConfig(app) {
  const config = safeResolve(app, 'config');
  return safeConfig(config, 'auth', null) || safeConfig(config, 'services.auth', null) || app?.config?.auth || defaultAuthConfig();
}

function defaultAuthConfig() {
  return {
    defaults: { guard: 'web', provider: 'users' },
    guards: {
      web: { driver: 'session', provider: 'users' },
      api: { driver: 'token', provider: 'users' },
      jwt: { driver: 'jwt', provider: 'users', lookupUser: false },
    },
    providers: { users: { driver: 'memory', users: [] } },
    hashing: { tokenHash: 'hmac-sha256' },
  };
}

function registerRouterAliases(app) {
  const router = safeResolve(app, 'router');
  const auth = safeResolve(app, 'auth');
  if (!router || !auth) return;

  const alias = router.aliasMiddleware || router.middlewareAlias || router.alias || router.middleware;
  if (typeof alias !== 'function') return;

  try {
    alias.call(router, 'auth', (guards = null) => createAuthMiddleware(auth, guards));
    alias.call(router, 'guest', (guards = null) => createGuestMiddleware(auth, guards));
    alias.call(router, 'mfa', () => createMfaMiddleware(auth));
    alias.call(router, 'can', (ability, ...args) => createCanMiddleware(auth, ability, ...args));
    alias.call(router, 'abilities', (abilities) => createAbilitiesMiddleware(abilities));
  } catch {}
}
```

## File: `src/audit.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { safeAuthPayload } from './support.js';

export class AuthAudit {
  constructor({ events = null, logger = console, enabled = true } = {}) {
    this.events = events;
    this.logger = logger || console;
    this.enabled = enabled !== false;
  }

  async record(event, payload = {}) {
    if (!this.enabled) return;
    const name = event.startsWith('auth:') ? event : `auth:${event}`;
    const safe = sanitizeAuditPayload(payload);

    try {
      if (this.events && typeof this.events.dispatch === 'function') {
        await this.events.dispatch(name, safe);
      }
    } catch (err) {
      this.logger?.warn?.('[auth:audit] event dispatch failed', { event: name, error: err?.message });
    }

    try {
      this.logger?.info?.(`[auth] ${name}`, safe);
    } catch {}
  }

  attempting(ctx = {}) { return this.record('attempting', safeAuthPayload(ctx)); }
  loginSucceeded(ctx = {}) { return this.record('login:succeeded', safeAuthPayload(ctx)); }
  loginFailed(ctx = {}) { return this.record('login:failed', safeAuthPayload(ctx)); }
  logout(ctx = {}) { return this.record('logout', safeAuthPayload(ctx)); }
  denied(ctx = {}) { return this.record('gate:denied', safeAuthPayload(ctx)); }
}

const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|mfa|totp|recovery/i;

function sanitizeAuditPayload(value, depth = 0) {
  if (value == null) return value;
  if (depth > 4) return '[truncated]';
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 30).map((x) => sanitizeAuditPayload(x, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRETISH.test(k) ? '[redacted]' : sanitizeAuditPayload(v, depth + 1);
  }
  return out;
}
```

## File: `src/auth-manager.js`

**Anchor**: Locate this exact line/block:

```js
import { AuthCrypto } from './crypto.js';
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { AuthCrypto } from './crypto.js';
import { Gate } from './gate.js';
import { AuthMetrics } from './metrics.js';
import { AuthAudit } from './audit.js';
import { RateLimiter } from './limiter.js';
import { TokenRepository } from './repositories/token-repository.js';
import { RememberTokenRepository } from './repositories/remember-token-repository.js';
import { MfaManager } from './mfa-manager.js';
import { TwoFactor } from './two-factor.js';
import { MemoryUserProvider } from './providers/memory-provider.js';
import { MongoUserProvider } from './providers/mongo-provider.js';
import { SessionGuard } from './guards/session-guard.js';
import { TokenGuard } from './guards/token-guard.js';
import { JwtGuard } from './guards/jwt-guard.js';
import { AuthConfigurationException, InvalidCredentialsException, TooManyAttemptsException } from './errors.js';
import { authId, safeUser } from './contracts/authenticatable.js';
import { ipOf, safeAuthPayload } from './support.js';

export class AuthManager {
  constructor(config = {}, deps = {}) {
    this.config = config || {};
    this.deps = deps || {};
    this._providerCache = new Map();
    this._tenantManagers = new Map();
    this.customGuardCreators = Object.create(null);
    this.customProviderCreators = Object.create(null);

    this.hasher = this.deps.hasher || new AuthCrypto(this.config.hashing || {});
    this.accessGate = this.deps.gate || new Gate({ events: this._dep('events'), logger: this._dep('logger') || console });
    this.metricsService = this.deps.metrics || new AuthMetrics(this.config.metrics || {});
    this.auditService = this.deps.audit || new AuthAudit({
      events: this._dep('events'),
      logger: this._dep('logger') || console,
      enabled: this.config.audit?.enabled !== false,
    });

    this.tokenRepo = this.deps.tokens || new TokenRepository({
      hasher: this.hasher,
      db: this._dbResolver(),
      collection: this.config.tokens?.collection || 'auth_tokens',
      prefix: this.config.tokens?.prefix || 'rn_pat_',
    });

    this.rememberRepo = this.deps.remember || new RememberTokenRepository({
      hasher: this.hasher,
      db: this._dbResolver(),
      collection: this.config.remember?.collection || 'auth_remember_tokens',
      cookieName: this.config.remember?.cookie || this.config.remember?.cookieName || 'rawnode_remember',
      ttl: this.config.remember?.ttl || '30d',
    });

    this.rateLimiter = this.deps.limiter || new RateLimiter({
      ...(this.config.limiter || this.config.throttle || {}),
      store: this.deps.limiterStore || this.config.limiter?.store,
      prefix: this.config.limiter?.prefix || 'auth:login:',
    });

    this.mfaService = this.deps.mfa || new MfaManager({
      twoFactor: this.deps.twoFactor || new TwoFactor(this.config.mfa?.totp || {}),
      hasher: this.hasher,
      issuer: this.config.mfa?.issuer || this.config.appName || 'RawNode',
      recoveryCodeCount: this.config.mfa?.recoveryCodeCount || 8,
    });

    this.tenantResolver = this.config.tenancy?.resolver || this.deps.tenantResolver || null;

    this.extend('jwt', (guardName, guardConfig, provider, context = {}, auth = this) => {
      const req = context.request || context.req || null;
      let resolvedProvider = provider;
      if (!resolvedProvider && (guardConfig?.lookupUser === true || guardConfig?.lookup === true)) {
        const providerName = guardConfig?.provider || auth.getDefaultProvider();
        resolvedProvider = providerName ? auth.getProvider(providerName) : null;
      }
      return new JwtGuard(guardName, resolvedProvider, req, {
        ...guardConfig,
        appKey: auth._dep('appKey') || process.env.APP_KEY,
        jwt: auth._dep('jwt'),
        cache: auth._dep('cache'),
      });
    });
  }

  gate() { return this.accessGate; }
  tokens() { return this.tokenRepo; }
  token() { return this.tokenRepo; }
  remember() { return this.rememberRepo; }
  mfa() { return this.mfaService; }
  limiter(name = null) { return name ? this.rateLimiter.for(name) : this.rateLimiter; }
  metrics() { return this.metricsService; }
  audit() { return this.auditService; }

  getDefaultDriver() { return this.config?.defaults?.guard || 'web'; }
  getDefaultProvider() { return this.config?.defaults?.provider || 'users'; }

  guard(name = null, context = {}) {
    const guardName = name || this.getDefaultDriver();
    const guard = this.resolve(guardName, normalizeContext(context));
    if (typeof guard?.setGate === 'function') guard.setGate(this.accessGate);
    return guard;
  }

  async user(context = {}, guardName = null) { return this.guard(guardName, context).user(); }
  async id(context = {}, guardName = null) { return this.guard(guardName, context).id(); }
  async check(context = {}, guardName = null) { return this.guard(guardName, context).check(); }
  async guest(context = {}, guardName = null) { return this.guard(guardName, context).guest(); }
  async can(context = {}, ability, ...args) { return this.guard(null, context).can(ability, ...args); }
  async authorize(context = {}, ability, ...args) { return this.guard(null, context).authorize(ability, ...args); }

  async attempt(context = {}, credentials = {}, { guard = null, remember = false, throttleKey = null } = {}) {
    const ctx = normalizeContext(context);
    const guardName = guard || this.getDefaultDriver();
    const key = throttleKey || loginThrottleKey(ctx.req, credentials);

    if (await this.rateLimiter.tooManyAttempts(key)) {
      const retryAfter = await this.rateLimiter.availableIn(key);
      this.metricsService.inc('login_rate_limited_total', { guard: guardName });
      throw new TooManyAttemptsException('Too many login attempts.', { guard: guardName, retryAfter });
    }

    await this.auditService.attempting({ guard: guardName, req: ctx.req, reason: 'credentials' });
    const start = performance?.now?.() ?? Date.now();
    const g = this.guard(guardName, ctx);
    const ok = await g.attempt(credentials, remember);
    this.metricsService.observe('login_attempt_ms', (performance?.now?.() ?? Date.now()) - start, { guard: guardName });

    if (ok) {
      await this.rateLimiter.clear(key);
      const user = await g.user();
      await this.auditService.loginSucceeded({ user, guard: guardName, req: ctx.req });
      this.metricsService.inc('login_succeeded_total', { guard: guardName });
      return user;
    }

    await this.rateLimiter.hit(key);
    await this.auditService.loginFailed({ guard: guardName, req: ctx.req, reason: 'invalid_credentials' });
    this.metricsService.inc('login_failed_total', { guard: guardName });
    throw new InvalidCredentialsException('Invalid credentials.', { guard: guardName });
  }

  async login(context = {}, user, { guard = null, remember = false } = {}) {
    const g = this.guard(guard, context);
    if (typeof g.login !== 'function') throw new AuthConfigurationException(`Guard [${guard || this.getDefaultDriver()}] does not support login().`);
    await g.login(user, remember);
    await this.auditService.loginSucceeded({ user, guard: guard || this.getDefaultDriver(), req: normalizeContext(context).req });
    return g;
  }

  async logout(context = {}, guard = null) {
    const g = this.guard(guard, context);
    const user = await g.user().catch(() => null);
    if (typeof g.logout === 'function') await g.logout();
    await this.auditService.logout({ user, guard: guard || this.getDefaultDriver(), req: normalizeContext(context).req });
  }

  async createToken(user, options = {}) { return this.tokenRepo.create(user, options); }

  extend(driver, creator) { this.customGuardCreators[String(driver)] = creator; return this; }
  provider(driver, creator) { this.customProviderCreators[String(driver)] = creator; return this; }

  resolve(name, context = {}) {
    const cfg = this.config?.guards?.[name];
    if (!cfg) throw new AuthConfigurationException(`Auth guard [${name}] is not defined.`, { guard: name });
    const driver = cfg.driver;

    if (this.customGuardCreators[driver]) {
      const wantsProvider = driver !== 'jwt' || cfg.lookupUser === true || cfg.lookup === true;
      const provider = wantsProvider ? this.getProvider(cfg.provider || this.getDefaultProvider()) : null;
      return this.customGuardCreators[driver](name, cfg, provider, context, this);
    }

    if (driver === 'session') return this.createSessionGuard(name, cfg, context);
    if (driver === 'token') return this.createTokenGuard(name, cfg, context);
    throw new AuthConfigurationException(`Auth driver [${driver}] is not supported.`, { guard: name });
  }

  getProvider(providerName = null) {
    const name = providerName || this.getDefaultProvider();
    if (this._providerCache.has(name)) return this._providerCache.get(name);
    const provider = this.createUserProvider(name);
    this._providerCache.set(name, provider);
    return provider;
  }

  createSessionGuard(name, cfg, context) {
    const provider = this.getProvider(cfg.provider || this.getDefaultProvider());
    const session = context.session || context.request?.session || context.req?.session;
    if (!session) throw new AuthConfigurationException(`SessionGuard [${name}] requires a session.`, { guard: name });
    return new SessionGuard(name, provider, session, {
      ...cfg,
      req: context.req || context.request,
      res: context.res || context.response,
      rememberRepository: cfg.remember === false ? null : this.rememberRepo,
    });
  }

  createTokenGuard(name, cfg, context) {
    const provider = this.getProvider(cfg.provider || this.getDefaultProvider());
    const req = context.request || context.req;
    if (!req) throw new AuthConfigurationException(`TokenGuard [${name}] requires a request.`, { guard: name });
    return new TokenGuard(name, provider, req, { ...cfg, tokenRepository: cfg.repository === false ? null : this.tokenRepo });
  }

  createUserProvider(name) {
    const cfg = this.config?.providers?.[name];
    if (!cfg) throw new AuthConfigurationException(`Auth provider [${name}] is not defined.`);
    const driver = cfg.driver;

    if (this.customProviderCreators[driver]) return this.customProviderCreators[driver](cfg, this.hasher, this.deps, this);
    if (driver === 'memory') return new MemoryUserProvider(this.hasher, cfg.users || [], cfg);
    if (driver === 'mongo') {
      const dbResolver = this._dbResolver();
      if (!dbResolver()) throw new AuthConfigurationException(`Mongo provider [${name}] requires deps.db.`);
      return new MongoUserProvider(dbResolver, this.hasher, cfg);
    }
    throw new AuthConfigurationException(`Auth provider driver [${driver}] is not supported.`);
  }

  forTenant(tenantId) {
    const key = String(tenantId || 'default');
    if (this._tenantManagers.has(key)) return this._tenantManagers.get(key);
    const tenantCfg = mergeTenantConfig(this.config, key);
    const scoped = new AuthManager(tenantCfg, { ...this.deps, hasher: this.hasher, gate: this.accessGate, metrics: this.metricsService, audit: this.auditService });
    this._tenantManagers.set(key, scoped);
    return scoped;
  }

  async resolveTenant(context = {}) {
    if (typeof this.tenantResolver !== 'function') return null;
    return this.tenantResolver(normalizeContext(context));
  }

  async health() {
    const diagnostics = this.diagnose();
    return {
      ok: diagnostics.errors.length === 0,
      defaultGuard: this.getDefaultDriver(),
      defaultProvider: this.getDefaultProvider(),
      guards: Object.keys(this.config.guards || {}),
      providers: Object.keys(this.config.providers || {}),
      metrics: this.metricsService.snapshot(),
      diagnostics,
    };
  }

  diagnose() {
    const errors = [];
    const warnings = [];
    const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';
    const prod = env === 'production';

    if (!this.config.guards?.[this.getDefaultDriver()]) errors.push(`Default guard [${this.getDefaultDriver()}] is not defined.`);
    if (!this.config.providers?.[this.getDefaultProvider()]) errors.push(`Default provider [${this.getDefaultProvider()}] is not defined.`);
    if (prod && (!process.env.APP_KEY && !process.env.RAWNODE_APP_KEY && !process.env.JWT_SECRET)) errors.push('Production auth requires APP_KEY, RAWNODE_APP_KEY, or JWT_SECRET.');
    if (prod && this.hasher.options?.secret === 'rawnode_secret_change_me') errors.push('Production auth cannot use the default auth secret.');

    for (const [name, guard] of Object.entries(this.config.guards || {})) {
      if (!guard.driver) errors.push(`Guard [${name}] is missing driver.`);
      if (guard.provider && !this.config.providers?.[guard.provider]) errors.push(`Guard [${name}] references missing provider [${guard.provider}].`);
      if (prod && guard.driver === 'jwt' && (!guard.issuer && !guard.verify?.issuer)) warnings.push(`JWT guard [${name}] should set issuer in production.`);
      if (prod && guard.driver === 'jwt' && (!guard.audience && !guard.verify?.audience)) warnings.push(`JWT guard [${name}] should set audience in production.`);
      if (prod && guard.queryKey) warnings.push(`Guard [${name}] should not accept tokens in query strings in production.`);
    }

    for (const [name, provider] of Object.entries(this.config.providers || {})) {
      if (prod && provider.driver === 'memory' && provider.allowInProduction !== true) warnings.push(`Provider [${name}] uses memory storage in production.`);
    }

    return { errors, warnings };
  }

  _dep(key) {
    const value = this.deps?.[key];
    return typeof value === 'function' && key !== 'db' ? value() : value;
  }

  _dbResolver() {
    if (typeof this.deps.db === 'function') return this.deps.db;
    return () => this.deps.db || null;
  }
}

function normalizeContext(context = {}) {
  const req = context.req || context.request || context;
  return {
    ...context,
    req: context.req || context.request || null,
    request: context.request || context.req || null,
    res: context.res || context.response || null,
    response: context.response || context.res || null,
    session: context.session || req?.session || null,
  };
}

function loginThrottleKey(ctx, credentials) {
  const login = credentials?.email || credentials?.username || credentials?.login || 'unknown';
  return `${ipOf(ctx.req) || '0.0.0.0'}:${String(login).toLowerCase()}`;
}

function mergeTenantConfig(config, tenantId) {
  const tenant = config.tenants?.[tenantId] || {};
  return {
    ...config,
    ...tenant,
    defaults: { ...(config.defaults || {}), ...(tenant.defaults || {}) },
    guards: { ...(config.guards || {}), ...(tenant.guards || {}) },
    providers: { ...(config.providers || {}), ...(tenant.providers || {}) },
  };
}

export function createAuth(config, deps) { return new AuthManager(config, deps); }
export { safeUser, authId };
```

## File: `src/contracts/authenticatable.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

const DEFAULT_HIDDEN = new Set([
  'password', 'password_hash', 'remember_token', 'rememberToken',
  'api_token', 'api_token_hash', 'apiTokenHash', 'token_hash',
  'mfa_secret', 'totp_secret', 'two_factor_secret', 'recovery_codes',
  'security_stamp', '__provider', '__meta'
]);

export function authId(user) {
  if (!user) return null;
  if (typeof user.getAuthIdentifier === 'function') return user.getAuthIdentifier();
  return user.id ?? user._id ?? user.uuid ?? null;
}

export function authPassword(user, field = 'password') {
  if (!user) return null;
  if (typeof user.getAuthPassword === 'function') return user.getAuthPassword();
  return user[field] ?? user.password_hash ?? user.password ?? null;
}

export function safeUser(user, options = {}) {
  if (!user) return null;
  if (typeof user.toAuthJSON === 'function') return user.toAuthJSON(options);

  const hidden = new Set([...(options.hidden || []), ...DEFAULT_HIDDEN]);
  const out = {};
  for (const [key, value] of Object.entries(user)) {
    if (hidden.has(key)) continue;
    if (key.startsWith('_') && key !== '_id') continue;
    if (typeof value === 'function' || typeof value === 'symbol') continue;
    if (key === '_id' && out.id === undefined) {
      out.id = String(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

export class Authenticatable {
  getAuthIdentifier() { return this.id ?? this._id ?? null; }
  getAuthPassword() { return this.password_hash ?? this.password ?? null; }
  getRememberToken() { return this.remember_token ?? null; }
  setRememberToken(token) { this.remember_token = token; return this; }
  getAuthPasswordName() { return 'password'; }
  toAuthJSON(options = {}) { return safeUser(this, options); }
}
```

## File: `src/crypto.js`

**Anchor**: Locate this exact line/block:

```js
'use strict';

// src/auth/src/crypto.js
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

// src/auth/src/crypto.js

import { scrypt, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const randomBytesAsync = promisify(randomBytes);

function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

function parseParams(paramsStr) {
  const out = {};
  for (const part of String(paramsStr || '').split(',')) {
    const [k, v] = part.split('=');
    if (!k) continue;
    const n = Number(v);
    out[k.trim()] = Number.isFinite(n) ? n : v;
  }
  return out;
}

function safeTimingEqual(a, b) {
  const aa = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const bb = Buffer.isBuffer(b) ? b : Buffer.from(b);
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

/**
 * RawNode Auth Crypto Module
 * - Async scrypt password hashing
 * - Backwards-compatible verification of legacy hashes
 * - Token hashing helpers (sha256 / hmac-sha256)
 */
export class AuthCrypto {
  constructor(options = {}) {
    const secret =
      options.secret ||
      process.env.APP_KEY ||
      process.env.RAWNODE_APP_KEY ||
      'rawnode_secret_change_me';

    this.options = {
      // Password hashing (scrypt)
      saltLen: 16,
      keyLen: 64,
      cost: 16384,
      blockSize: 8,
      parallelization: 1,
      maxmem: 32 * 1024 * 1024,

      // Optional pepper (never stored in DB)
      pepper: '',

      // Token hashing defaults
      tokenHash: 'hmac-sha256', // 'sha256' | 'hmac-sha256' | 'plain'
      tokenEncoding: 'hex', // 'hex' | 'base64url'
      secret,

      ...options,
    };
  }

  _applyPepper(password) {
    const pepper = this.options.pepper;
    return pepper ? `${password}${pepper}` : password;
  }

  /**
   * New format:
   * $scrypt$N=...,r=...,p=...,dkLen=...$saltHex$hashHex
   */
  async hash(password) {
    if (!isNonEmptyString(password)) {
      throw new TypeError('AuthCrypto.hash(password) expects a non-empty string.');
    }

    const salt = await randomBytesAsync(this.options.saltLen);

    const derivedKey = await scryptAsync(
      this._applyPepper(password),
      salt,
      this.options.keyLen,
      {
        N: this.options.cost,
        r: this.options.blockSize,
        p: this.options.parallelization,
        maxmem: this.options.maxmem,
      }
    );

    const params = `N=${this.options.cost},r=${this.options.blockSize},p=${this.options.parallelization},dkLen=${this.options.keyLen}`;
    return `$scrypt$${params}$${salt.toString('hex')}$${Buffer.from(derivedKey).toString('hex')}`;
  }

  /**
   * Supports:
   * - $scrypt$...$salt$hash  (new)
   * - scrypt:saltHex:hashHex (legacy)
   */
  async verify(password, storedHash) {
    if (!isNonEmptyString(password) || !isNonEmptyString(storedHash)) return false;

    // New format
    if (storedHash.startsWith('$scrypt$')) {
      const parts = storedHash.split('$'); // ["", "scrypt", "params", "saltHex", "hashHex"]
      if (parts.length !== 5) return false;

      const params = parseParams(parts[2]);
      const salt = Buffer.from(parts[3], 'hex');
      const originalHash = Buffer.from(parts[4], 'hex');

      const dkLen = Number(params.dkLen);
      if (!Number.isFinite(dkLen) || dkLen <= 0) return false;

      const derivedKey = await scryptAsync(
        this._applyPepper(password),
        salt,
        dkLen,
        {
          N: Number(params.N) || this.options.cost,
          r: Number(params.r) || this.options.blockSize,
          p: Number(params.p) || this.options.parallelization,
          maxmem: this.options.maxmem,
        }
      );

      return safeTimingEqual(originalHash, Buffer.from(derivedKey));
    }

    // Legacy format
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;

      const salt = Buffer.from(parts[1], 'hex');
      const originalHash = Buffer.from(parts[2], 'hex');
      const dkLen = originalHash.length;

      const derivedKey = await scryptAsync(
        this._applyPepper(password),
        salt,
        dkLen,
        {
          N: this.options.cost,
          r: this.options.blockSize,
          p: this.options.parallelization,
          maxmem: this.options.maxmem,
        }
      );

      return safeTimingEqual(originalHash, Buffer.from(derivedKey));
    }

    return false;
  }

  needsRehash(storedHash) {
    if (!isNonEmptyString(storedHash)) return true;
    if (!storedHash.startsWith('$scrypt$')) return true;

    const parts = storedHash.split('$');
    if (parts.length !== 5) return true;

    const params = parseParams(parts[2]);
    return (
      Number(params.N) !== this.options.cost ||
      Number(params.r) !== this.options.blockSize ||
      Number(params.p) !== this.options.parallelization ||
      Number(params.dkLen) !== this.options.keyLen
    );
  }

  async generateToken(bytes = 32, encoding = 'hex') {
    const buf = await randomBytesAsync(bytes);
    if (encoding === 'base64url') return buf.toString('base64url');
    return buf.toString('hex');
  }

  sign(data, secret = this.options.secret) {
    return createHmac('sha256', secret).update(String(data)).digest('hex');
  }

  /**
   * Hash tokens for DB storage (API tokens / remember tokens).
   */
  tokenHash(token, { method = this.options.tokenHash, encoding = this.options.tokenEncoding, secret = this.options.secret } = {}) {
    if (!isNonEmptyString(token)) return '';
    if (method === 'plain') return token;

    const digest =
      method === 'hmac-sha256'
        ? createHmac('sha256', secret).update(token).digest()
        : createHash('sha256').update(token).digest();

    if (encoding === 'base64url') return digest.toString('base64url');
    return digest.toString('hex');
  }

  secureCompare(a, b) {
    if (!isNonEmptyString(a) || !isNonEmptyString(b)) return false;
    if (a.length !== b.length) return false;
    return safeTimingEqual(Buffer.from(a), Buffer.from(b));
  }
}
```

## File: `src/errors.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

/**
 * Structured Auth errors for framework middleware, APIs, and diagnostics.
 * These classes intentionally carry safe metadata only. Do not attach raw
 * tokens, passwords, cookies, MFA secrets, or password hashes.
 */
export class AuthError extends Error {
  constructor(message = 'Authentication error.', options = {}) {
    super(message);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'AUTH_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.guard = options.guard || null;
    this.reason = options.reason || null;
    this.details = sanitizeDetails(options.details || null);
    this.redirectTo = options.redirectTo || null;
    this.headers = options.headers || null;
    this.cause = options.cause;
  }

  toJSON() {
    return {
      error: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      guard: this.guard,
      reason: this.reason,
      details: this.details,
    };
  }
}

export class AuthenticationException extends AuthError {
  constructor(message = 'Unauthenticated.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_UNAUTHENTICATED',
      status: options.status || 401,
      name: 'AuthenticationException',
    });
  }
}

export class InvalidCredentialsException extends AuthenticationException {
  constructor(message = 'Invalid credentials.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_INVALID_CREDENTIALS',
      reason: options.reason || 'invalid_credentials',
    });
  }
}

export class TooManyAttemptsException extends AuthenticationException {
  constructor(message = 'Too many authentication attempts.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_TOO_MANY_ATTEMPTS',
      status: options.status || 429,
      reason: options.reason || 'rate_limited',
      headers: {
        ...(options.retryAfter ? { 'Retry-After': String(options.retryAfter) } : {}),
        ...(options.headers || {}),
      },
    });
    this.retryAfter = options.retryAfter || 0;
  }
}

export class AuthorizationException extends AuthError {
  constructor(message = 'This action is unauthorized.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_FORBIDDEN',
      status: options.status || 403,
      name: 'AuthorizationException',
    });
    this.ability = options.ability || null;
  }
}

export class MfaRequiredException extends AuthenticationException {
  constructor(message = 'Multi-factor authentication is required.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_MFA_REQUIRED',
      status: options.status || 423,
      reason: options.reason || 'mfa_required',
      name: 'MfaRequiredException',
    });
    this.challengeId = options.challengeId || null;
  }
}

export class AuthConfigurationException extends AuthError {
  constructor(message = 'Auth configuration error.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_CONFIGURATION_ERROR',
      status: options.status || 500,
      name: 'AuthConfigurationException',
    });
  }
}

const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|mfa|totp|recovery/i;

export function sanitizeDetails(value, depth = 0) {
  if (value == null) return null;
  if (depth > 3) return '[truncated]';
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeDetails(v, depth + 1));

  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRETISH.test(key) ? '[redacted]' : sanitizeDetails(item, depth + 1);
  }
  return out;
}

export function isAuthError(err) {
  return err instanceof AuthError || (err && typeof err === 'object' && String(err.code || '').startsWith('AUTH_'));
}
```

## File: `src/facades/Auth.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { Facade, createFacade } from '#support/Facade.js';

class AuthFacade extends Facade {
  static getAccessor() { return 'auth'; }
}

export const Auth = createFacade(AuthFacade);
export default Auth;
```

## File: `src/foundation/providers/AuthServiceProvider.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

export { AuthServiceProvider, AuthDoctorCommand, default } from '../../AuthServiceProvider.js';
```

## File: `src/gate.js`

**Anchor**: Locate this exact line/block:

```js
/**
 * Authorization Gate
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { AuthorizationException } from './errors.js';

export class AuthorizationResponse {
  constructor(allowed, message = null, status = 403, code = null, meta = null) {
    this.allowed = !!allowed;
    this.message = message || (allowed ? 'Allowed.' : 'This action is unauthorized.');
    this.status = status;
    this.code = code || (allowed ? 'AUTH_ALLOWED' : 'AUTH_DENIED');
    this.meta = meta;
  }

  static allow(message = 'Allowed.', meta = null) { return new AuthorizationResponse(true, message, 200, 'AUTH_ALLOWED', meta); }
  static deny(message = 'This action is unauthorized.', status = 403, code = 'AUTH_DENIED', meta = null) { return new AuthorizationResponse(false, message, status, code, meta); }
  static denyWithStatus(status, message = 'This action is unauthorized.', code = 'AUTH_DENIED', meta = null) { return new AuthorizationResponse(false, message, status, code, meta); }
  static denyAsNotFound(message = 'Not found.', meta = null) { return new AuthorizationResponse(false, message, 404, 'AUTH_DENIED_NOT_FOUND', meta); }
}

/**
 * Laravel-inspired authorization gate with abilities, policies, before/after
 * hooks, inspect/authorize responses, and closed-by-default behavior.
 */
export class Gate {
  constructor({ userResolver = null, events = null, logger = console } = {}) {
    this.abilities = new Map();
    this.policies = new Map();
    this.beforeCallbacks = [];
    this.afterCallbacks = [];
    this.userResolver = userResolver;
    this.events = events;
    this.logger = logger || console;
  }

  define(ability, callback) {
    if (typeof callback !== 'function') throw new TypeError('Gate.define(ability, callback) requires a function.');
    this.abilities.set(String(ability), callback);
    return this;
  }

  policy(modelOrName, PolicyClassOrInstance) {
    this.policies.set(policyKey(modelOrName), PolicyClassOrInstance);
    return this;
  }

  before(callback) { this.beforeCallbacks.push(callback); return this; }
  after(callback) { this.afterCallbacks.push(callback); return this; }

  async allows(ability, user, ...args) { return (await this.inspect(ability, user, ...args)).allowed; }
  async denies(ability, user, ...args) { return !(await this.allows(ability, user, ...args)); }

  async authorize(ability, user, ...args) {
    const response = await this.inspect(ability, user, ...args);
    if (response.allowed) return response;
    throw new AuthorizationException(response.message, { status: response.status, code: response.code, ability, details: response.meta });
  }

  async inspect(ability, user = undefined, ...args) {
    const actualUser = user === undefined && this.userResolver ? await this.userResolver() : user;
    if (!actualUser) return AuthorizationResponse.deny('Unauthenticated.', 401, 'AUTH_UNAUTHENTICATED');

    let result;
    let threw = null;

    try {
      for (const hook of this.beforeCallbacks) {
        const before = await hook(actualUser, ability, ...args);
        if (before !== undefined) {
          result = normalizeResponse(before);
          await this._after(actualUser, ability, result, args);
          return result;
        }
      }

      const callback = this._resolveCallback(ability, args);
      if (!callback) {
        result = AuthorizationResponse.deny(`Ability [${ability}] is not defined.`, 403, 'AUTH_ABILITY_UNDEFINED');
      } else {
        result = normalizeResponse(await callback(actualUser, ...args));
      }

      await this._after(actualUser, ability, result, args);
      return result;
    } catch (err) {
      threw = err;
      try { await this._after(actualUser, ability, AuthorizationResponse.deny(err.message), args); } catch {}
      throw err;
    } finally {
      if (threw) this.logger?.debug?.('[auth:gate] check failed', { ability, error: threw.message });
    }
  }

  async allowIf(condition, message = 'Allowed.') {
    return normalizeResponse(typeof condition === 'function' ? await condition() : condition, message);
  }

  async denyIf(condition, message = 'This action is unauthorized.') {
    const yes = typeof condition === 'function' ? await condition() : condition;
    return yes ? AuthorizationResponse.deny(message) : AuthorizationResponse.allow();
  }

  _resolveCallback(ability, args) {
    const direct = this.abilities.get(String(ability));
    if (direct) return direct;

    const target = args[0];
    if (!target) return null;
    const policy = this._resolvePolicy(target);
    if (!policy) return null;

    const method = normalizePolicyMethod(ability);
    if (typeof policy[method] === 'function') return policy[method].bind(policy);
    if (typeof policy[String(ability)] === 'function') return policy[String(ability)].bind(policy);
    return null;
  }

  _resolvePolicy(target) {
    const key = policyKey(target);
    const candidate = this.policies.get(key) || this.policies.get(target?.constructor?.name) || null;
    if (!candidate) return null;
    return typeof candidate === 'function' ? new candidate() : candidate;
  }

  async _after(user, ability, response, args) {
    for (const hook of this.afterCallbacks) {
      await hook(user, ability, response.allowed, args, response);
    }
    try { await this.events?.dispatch?.('auth:gate:checked', { ability, allowed: response.allowed, status: response.status }); } catch {}
  }
}

function normalizeResponse(value, fallbackMessage) {
  if (value instanceof AuthorizationResponse) return value;
  if (value && typeof value === 'object' && 'allowed' in value) {
    return new AuthorizationResponse(value.allowed, value.message || fallbackMessage, value.status || (value.allowed ? 200 : 403), value.code, value.meta);
  }
  return value ? AuthorizationResponse.allow(fallbackMessage) : AuthorizationResponse.deny(fallbackMessage);
}

function policyKey(target) {
  if (typeof target === 'string') return target;
  if (typeof target === 'function') return target.name;
  return target?.constructor?.name || String(target);
}

function normalizePolicyMethod(ability) {
  return String(ability).replace(/[-:.]([a-z])/g, (_, c) => c.toUpperCase());
}
```

## File: `src/guards/guard.js`

**Anchor**: Locate this exact line/block:

```js
/**
 * Abstract Authentication Guard
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

export class Guard {
  constructor() {
    if (this.constructor === Guard) throw new Error("Abstract class 'Guard' cannot be instantiated directly.");
    this.gate = null;
  }

  async check() { return (await this.user()) !== null; }
  async guest() { return !(await this.check()); }

  async id() {
    const user = await this.user();
    return user ? (user.id ?? user._id ?? null) : null;
  }

  async user() { throw new Error("Method 'user' must be implemented."); }
  async validate(_credentials = {}) { throw new Error("Method 'validate' must be implemented."); }
  async setUser(_user) { throw new Error("Method 'setUser' must be implemented."); }

  setGate(gate) { this.gate = gate; return this; }

  async can(ability, ...args) {
    if (!this.gate) throw new Error('Gate is not defined on this guard.');
    return this.gate.allows(ability, await this.user(), ...args);
  }

  async cannot(ability, ...args) { return !(await this.can(ability, ...args)); }

  async inspect(ability, ...args) {
    if (!this.gate) throw new Error('Gate is not defined on this guard.');
    return this.gate.inspect(ability, await this.user(), ...args);
  }

  async authorize(ability, ...args) {
    if (!this.gate) throw new Error('Gate is not defined on this guard.');
    return this.gate.authorize(ability, await this.user(), ...args);
  }
}
```

## File: `src/guards/jwt-guard.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
import jwt from '#jwt';
import { Guard } from './guard.js';

function resolveMaybe(value) {
    return typeof value === 'function' ? value() : value;
}

function normalizeHeaderValue(v) {
    return Array.isArray(v) ? v[0] : v;
}

function getHeader(req, nameLower) {
    if (!req) return undefined;

    const name = String(nameLower).toLowerCase();

    // Optional Request wrapper API
    if (typeof req.getHeader === 'function') {
        try {
            return req.getHeader(name);
        } catch {
            // ignore
        }
    }

    const headers = req.headers && typeof req.headers === 'object' ? req.headers : null;
    if (!headers) return undefined;

    return headers[name];
}

function readCookie(cookieHeader, cookieName) {
    if (typeof cookieHeader !== 'string' || !cookieName) return undefined;

    const target = `${cookieName}=`;
    const idx = cookieHeader.indexOf(target);
    if (idx === -1) return undefined;

    let start = idx + target.length;
    let end = cookieHeader.indexOf(';', start);
    if (end === -1) end = cookieHeader.length;

    const raw = cookieHeader.slice(start, end).trim();
    if (!raw) return undefined;

    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

function unwrapVerifyResult(result) {
    // RawNode jwt.verify can return { header, payload } when options.complete = true
    if (result && typeof result === 'object' && 'payload' in result) {
        return result.payload;
    }
    return result;
}

function isJwtAuthError(err) {
    const name = err?.name;
    if (!name) return false;

    return (
        name === 'JWTError' ||
        name === 'InvalidTokenError' ||
        name === 'InvalidHeaderError' ||
        name === 'InvalidPayloadError' ||
        name === 'InvalidSignatureError' ||
        name === 'InvalidAlgorithmError' ||
        name === 'InvalidKeyError' ||
        name === 'KeyNotFoundError' ||
        name === 'TokenExpiredError' ||
        name === 'NotBeforeError' ||
        name === 'InvalidClaimError' ||
        name === 'TokenRevokedError'
    );
}

function claimToString(payload, claim) {
    if (!payload || typeof payload !== 'object') return undefined;
    const v = payload[claim];
    if (v === undefined || v === null) return undefined;
    return typeof v === 'string' ? v : String(v);
}

function payloadAsUser(payload, idClaim) {
    if (!payload || typeof payload !== 'object') return null;

    const id =
        claimToString(payload, idClaim) ??
        claimToString(payload, 'sub') ??
        claimToString(payload, 'id');

    // Ensure `id` exists for downstream DX (Gate checks, views, etc.)
    if (id !== undefined && payload.id === undefined) {
        return { id, ...payload };
    }

    return payload;
}

/**
 * Stateless JWT guard.
 *
 * Defaults:
 * - reads token from Authorization: Bearer <token>
 * - verifies using `jwt` service from req.app if available, otherwise falls back to core #jwt with secret/key
 * - returns payload as "user" (fast path), unless lookupUser=true
 */
export class JwtGuard extends Guard {
    constructor(name, provider, req, options = {}) {
        super();

        this.name = name;
        this.provider = provider || null;
        this.req = req || null;
        this.options = options || {};

        this._resolved = false;
        this.currentUser = null;
        this.currentPayload = null;
        this._token = null;

        // Token extraction
        this._headerName = String(this.options.tokenHeader || this.options.headerName || 'authorization').toLowerCase();
        this._cookieName = this.options.tokenCookie || this.options.cookieName || null;
        this._bearerPrefix = String(this.options.bearerPrefix || 'Bearer ');
        this._acceptBearer = this.options.acceptBearer !== false;
        this._acceptRaw = this.options.acceptRaw === true;

        // Payload -> user mapping
        this._idClaim = this.options.idClaim || this.options.subjectClaim || 'sub';
        this._lookupUser = this.options.lookupUser === true || this.options.lookup === true;
        this._fallbackToPayload = this.options.fallbackToPayload !== false;
        this._mapUser = typeof this.options.mapUser === 'function' ? this.options.mapUser : null;

        // Optional injected resolvers (from AuthManager deps)
        this._jwtResolver = this.options.jwt || null;     // () => jwt facade
        this._cacheResolver = this.options.cache || null; // () => cache instance

        // Fallback verify key (used only if no jwt facade is available)
        this._fallbackKey =
            this.options.verifyKey ||
            this.options.secret ||
            this.options.key ||
            this.options.publicKey ||
            this.options.appKey ||
            process.env.JWT_SECRET ||
            process.env.APP_KEY ||
            process.env.RAWNODE_APP_KEY ||
            null;

        // Verify defaults
        const v = this.options.verify || this.options.verifyOptions || this.options.jwtVerify || {};
        this._verifyBase = v && typeof v === 'object' ? { ...v } : {};
        if (this._verifyBase.nonBlocking === undefined) this._verifyBase.nonBlocking = true;
    }

    token() {
        return this._token;
    }

    payload() {
        return this.currentPayload;
    }

    async user() {
        if (this._resolved) return this.currentUser;

        this._resolved = true;
        this.currentUser = null;
        this.currentPayload = null;

        const token = this._extractToken();
        this._token = token;

        if (!token) return null;

        const payload = await this._verify(token);
        if (!payload) return null;

        this.currentPayload = payload;

        if (this._mapUser) {
            this.currentUser = (await this._mapUser(payload, { token, guard: this })) || null;
            return this.currentUser;
        }

        if (this._lookupUser && this.provider && typeof this.provider.retrieveById === 'function') {
            const id = claimToString(payload, this._idClaim);
            if (id !== undefined) {
                const u = await this.provider.retrieveById(id);
                if (u) {
                    this.currentUser = u;
                    return u;
                }
            }
            if (!this._fallbackToPayload) return null;
        }

        // Fast path (default): treat payload as the "user"
        this.currentUser = payloadAsUser(payload, this._idClaim);
        return this.currentUser;
    }

    async validate(credentials = {}) {
        const token =
            credentials && typeof credentials === 'object' && typeof credentials.token === 'string'
                ? credentials.token
                : this._extractToken();

        if (!token) return false;

        const payload = await this._verify(token);
        return !!payload;
    }

    async setUser(user) {
        this._resolved = true;
        this.currentUser = user || null;
        return this.currentUser;
    }

    _extractToken() {
        const req = this.req;
        if (!req) return null;

        // 1) Authorization header
        const raw = normalizeHeaderValue(getHeader(req, this._headerName));
        if (typeof raw === 'string' && raw.length > 0) {
            const h = raw.trim();

            if (this._acceptBearer) {
                const p = this._bearerPrefix;

                if (h.length > p.length && h.slice(0, p.length).toLowerCase() === p.toLowerCase()) {
                    const t = h.slice(p.length).trim();
                    if (t) return t;
                }

                // fallback for "Bearer " (standard)
                if (h.length > 7 && h.slice(0, 7).toLowerCase() === 'bearer ') {
                    const t = h.slice(7).trim();
                    if (t) return t;
                }
            }

            if (this._acceptRaw) return h;
        }

        // 2) Cookie fallback (opt-in)
        if (this._cookieName) {
            const cookieHeader = normalizeHeaderValue(getHeader(req, 'cookie'));
            const c = readCookie(cookieHeader, this._cookieName);
            if (typeof c === 'string' && c.length > 0) return c;
        }

        return null;
    }

    _resolveJwtFacade() {
        const injected = resolveMaybe(this._jwtResolver);
        if (injected && typeof injected === 'object') return injected;

        const app = this.req && this.req.app;
        if (app && typeof app.resolve === 'function') {
            try {
                const facade = app.resolve('jwt');
                if (facade && typeof facade === 'object') return facade;
            } catch {
                // ignore
            }
        }

        return null;
    }

    _resolveCache() {
        const injected = resolveMaybe(this._cacheResolver);
        if (injected) return injected;

        const app = this.req && this.req.app;
        if (app && typeof app.resolve === 'function') {
            try {
                return app.resolve('cache');
            } catch {
                // ignore
            }
        }

        return null;
    }

    async _verify(token) {
        const facade = this._resolveJwtFacade();
        const cache = this._resolveCache();

        let verifyOptions = this._verifyBase;
        if (cache && verifyOptions.cache === undefined) {
            verifyOptions = { ...verifyOptions, cache };
        }

        try {
            if (facade && typeof facade.verify === 'function') {
                const decoded = await facade.verify(token, verifyOptions);
                return unwrapVerifyResult(decoded);
            }

            if (!this._fallbackKey) {
                throw new Error(
                    `[auth][jwt] Missing verification key/secret. Provide guards.${this.name}.secret (or .verifyKey/.publicKey) or set JWT_SECRET/APP_KEY.`
                );
            }

            const decoded = await jwt.verify(token, this._fallbackKey, verifyOptions);
            return unwrapVerifyResult(decoded);
        } catch (err) {
            if (isJwtAuthError(err)) return null;
            throw err;
        }
    }
}
```

## File: `src/guards/session-guard.js`

**Anchor**: Locate this exact line/block:

```js
import { Guard } from './guard.js';
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { Guard } from './guard.js';
import { appendSetCookie, readCookie, serializeCookie } from '../support.js';

export class SessionGuard extends Guard {
  constructor(name, provider, session, options = {}) {
    super();
    this.name = name;
    this.provider = provider;
    this.session = session;
    this.options = options || {};
    this.currentUser = null;
    this.viaRememberToken = false;
    this.sessionKey = this.options.sessionKey || this.getName();
    this.remember = this.options.rememberRepository || null;
    this.req = this.options.req || this.options.request || null;
    this.res = this.options.res || this.options.response || null;
  }

  async user() {
    if (this.currentUser) return this.currentUser;

    const id = this.session?.get?.(this.sessionKey);
    if (id) {
      this.currentUser = await this.provider.retrieveById(id);
      if (this.currentUser) return this.currentUser;
    }

    if (this.remember && this.options.remember !== false) {
      const cookie = readCookie(this.req?.headers?.cookie, this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember');
      if (cookie) {
        const consumed = await this.remember.consume(cookie, { req: this.req, rotate: true });
        if (consumed?.userId) {
          const user = await this.provider.retrieveById(consumed.userId);
          if (user) {
            await this.login(user, true);
            this.viaRememberToken = true;
            return this.currentUser;
          }
        }
      }
    }

    return null;
  }

  async attempt(credentials = {}, remember = false) {
    const user = await this.provider.retrieveByCredentials(credentials);
    if (!user) return false;
    const ok = await this.provider.validateCredentials(user, credentials);
    if (!ok) return false;
    await this.login(user, remember);
    return true;
  }

  async login(user, remember = false) {
    if (!user) throw new Error('SessionGuard.login(user) requires a user.');
    if (typeof this.session?.regenerate === 'function') await this.session.regenerate();
    const id = user.id ?? user._id;
    if (id == null) throw new Error('SessionGuard.login(user): user.id (or user._id) is required.');
    await this.session?.set?.(this.sessionKey, String(id));
    this.currentUser = user;

    if (remember && this.remember) {
      const issued = await this.remember.create(user, { req: this.req, ttl: this.options.rememberTtl || this.options.rememberTTL || '30d' });
      const cookie = serializeCookie(this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember', issued.token, {
        maxAge: Math.floor((new Date(issued.expiresAt).getTime() - Date.now()) / 1000),
        httpOnly: true,
        secure: this.options.rememberSecure ?? this.options.cookie?.secure ?? false,
        sameSite: this.options.rememberSameSite || this.options.cookie?.sameSite || 'Lax',
        path: this.options.rememberPath || '/',
      });
      appendSetCookie(this.res, cookie);
    }

    return this;
  }

  async logout() {
    this.currentUser = null;
    await this.session?.remove?.(this.sessionKey);

    if (this.remember) {
      const cookieName = this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember';
      const raw = readCookie(this.req?.headers?.cookie, cookieName);
      if (raw) await this.remember.revoke(raw, 'logout');
      appendSetCookie(this.res, serializeCookie(cookieName, '', { maxAge: 0, path: '/', httpOnly: true, sameSite: 'Lax' }));
    }

    if (this.options.destroySessionOnLogout && typeof this.session?.destroy === 'function') await this.session.destroy();
    else if (typeof this.session?.regenerate === 'function') await this.session.regenerate();
  }

  async logoutOtherDevices(user) {
    if (this.remember) await this.remember.revokeForUser(user, 'logout_other_devices');
  }

  async validate(credentials = {}) {
    const user = await this.provider.retrieveByCredentials(credentials);
    return user ? this.provider.validateCredentials(user, credentials) : false;
  }

  async setUser(user) { this.currentUser = user; return this; }
  viaRemember() { return this.viaRememberToken; }
  getName() { return `login_${this.name}`; }
}
```

## File: `src/guards/token-guard.js`

**Anchor**: Locate this exact line/block:

```js
import { Guard } from './guard.js';
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { Guard } from './guard.js';

export class TokenGuard extends Guard {
  constructor(name, provider, req, options = {}) {
    super();
    this.name = name;
    this.provider = provider;
    this.req = req;
    this.options = { header: 'authorization', bearerPrefix: 'Bearer ', queryKey: null, ...options };
    this.currentUser = null;
    this.currentAccessToken = null;
    this.tokenRepository = this.options.tokenRepository || null;
  }

  async user() {
    if (this.currentUser) return this.currentUser;
    const tokenString = this.getTokenFromRequest();
    if (!tokenString) return null;

    if (this.tokenRepository) {
      const accessToken = await this.tokenRepository.findValid(tokenString, { type: this.options.type || 'api', req: this.req });
      if (!accessToken) return null;
      const user = await this.provider.retrieveById(accessToken.user_id);
      if (!user) return null;
      this.currentAccessToken = accessToken;
      this.currentUser = user;
      return user;
    }

    if (tokenString.includes('|')) {
      const [id, value] = tokenString.split('|');
      if (!id || !value) return null;
      this.currentUser = await this.provider.retrieveByToken(id, value, 'api');
      return this.currentUser;
    }

    this.currentUser = await this.provider.retrieveByToken(null, tokenString, 'api');
    return this.currentUser;
  }

  token() { return this.getTokenFromRequest(); }

  tokenCan(abilities) {
    if (!this.currentAccessToken) return false;
    const granted = this.currentAccessToken.abilities || [];
    if (granted.includes('*')) return true;
    const required = Array.isArray(abilities) ? abilities : String(abilities).split(',').map((x) => x.trim()).filter(Boolean);
    return required.every((ability) => granted.includes(ability));
  }

  getTokenFromRequest() {
    const headerName = String(this.options.header || 'authorization').toLowerCase();
    const headerVal = this.req?.headers?.[headerName];
    const prefix = this.options.bearerPrefix || 'Bearer ';
    const read = (v) => typeof v === 'string' && v.startsWith(prefix) ? v.slice(prefix.length).trim() : null;
    if (typeof headerVal === 'string') return read(headerVal);
    if (Array.isArray(headerVal)) for (const v of headerVal) { const t = read(v); if (t) return t; }

    if (this.options.queryKey && typeof this.req?.url === 'string' && this.req.url.includes('?')) {
      try {
        const u = new URL(this.req.url, `http://${this.req?.headers?.host || 'localhost'}`);
        return u.searchParams.get(this.options.queryKey);
      } catch {}
    }
    return null;
  }

  async validate() { return (await this.user()) !== null; }
  async setUser(user) { this.currentUser = user; return this; }
}
```

## File: `src/limiter.js`

**Anchor**: Locate this exact line/block:

```js
/**
 * Rate Limiter (Throttler)
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { parseDurationMs } from './support.js';

export class MemoryRateLimitStore {
  constructor({ sweepMs = 60_000, maxKeys = 250_000 } = {}) {
    this.hits = new Map();
    this.maxKeys = maxKeys;
    this._timer = sweepMs > 0 ? setInterval(() => this.sweep(), sweepMs) : null;
    this._timer?.unref?.();
  }

  async get(key) {
    const rec = this.hits.get(String(key));
    if (!rec) return { count: 0, expiresAt: null };
    if (rec.expiresAt && Date.now() > rec.expiresAt) {
      this.hits.delete(String(key));
      return { count: 0, expiresAt: null };
    }
    return { ...rec };
  }

  async put(key, rec) {
    if (this.hits.size > this.maxKeys) this.sweep(4, 2000);
    this.hits.set(String(key), { count: rec.count || 0, expiresAt: rec.expiresAt || null });
  }

  async delete(key) { this.hits.delete(String(key)); }

  sweep(budgetMs = 4, max = 10_000) {
    const start = performance?.now?.() ?? Date.now();
    const now = Date.now();
    let i = 0;
    for (const [key, rec] of this.hits) {
      if (rec.expiresAt && now > rec.expiresAt) this.hits.delete(key);
      if (++i >= max || ((performance?.now?.() ?? Date.now()) - start) >= budgetMs) break;
    }
  }

  async close() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this.hits.clear();
  }
}

/**
 * Async-safe rate limiter with memory/cache/redis-like stores.
 * The store only needs get(key), put(key, rec), and delete(key).
 */
export class RateLimiter {
  constructor(options = {}, maybeDecaySeconds = undefined) {
    if (typeof options === 'number') {
      options = { maxAttempts: options, decay: `${maybeDecaySeconds ?? 60}s` };
    }

    this.maxAttempts = Math.max(1, Number(options.maxAttempts ?? options.max ?? 5));
    this.decayMs = parseDurationMs(options.decayMs ?? options.decay ?? options.window ?? '60s', 60_000);
    this.store = options.store || new MemoryRateLimitStore(options.memory || {});
    this.prefix = options.prefix || 'auth:limiter:';
  }

  key(raw) { return `${this.prefix}${String(raw || 'global')}`; }

  async hit(rawKey, increment = 1) {
    const key = this.key(rawKey);
    const rec = await this.store.get(key);
    const now = Date.now();
    const expiresAt = rec.expiresAt && rec.expiresAt > now ? rec.expiresAt : now + this.decayMs;
    const next = { count: (rec.expiresAt && rec.expiresAt > now ? rec.count : 0) + increment, expiresAt };
    await this.store.put(key, next, this.decayMs);
    return next.count;
  }

  async tooManyAttempts(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    return !!(rec.expiresAt && rec.expiresAt > Date.now() && rec.count >= this.maxAttempts);
  }

  async remaining(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    return Math.max(0, this.maxAttempts - (rec.count || 0));
  }

  async availableIn(rawKey) {
    const rec = await this.store.get(this.key(rawKey));
    if (!rec.expiresAt) return 0;
    return Math.max(0, Math.ceil((rec.expiresAt - Date.now()) / 1000));
  }

  async clear(rawKey) { await this.store.delete(this.key(rawKey)); }

  async attempt(rawKey, callback) {
    if (await this.tooManyAttempts(rawKey)) return false;
    await this.hit(rawKey);
    const out = await callback();
    if (out) await this.clear(rawKey);
    return out;
  }

  for(rawKey) {
    const parent = this;
    return {
      hit: (n) => parent.hit(rawKey, n),
      tooMany: () => parent.tooManyAttempts(rawKey),
      remaining: () => parent.remaining(rawKey),
      availableIn: () => parent.availableIn(rawKey),
      clear: () => parent.clear(rawKey),
      attempt: (cb) => parent.attempt(rawKey, cb),
    };
  }
}
```

## File: `src/metrics.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

export class AuthMetrics {
  constructor({ prefix = 'rawnode_auth', enabled = true } = {}) {
    this.prefix = prefix;
    this.enabled = enabled !== false;
    this.counters = new Map();
    this.timings = new Map();
    this.lastError = null;
    this.startedAt = Date.now();
  }

  inc(name, labels = {}, value = 1) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + value);
  }

  observe(name, ms, labels = {}) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    const rec = this.timings.get(key) || { count: 0, totalMs: 0, maxMs: 0, minMs: Infinity };
    const n = Number(ms) || 0;
    rec.count++;
    rec.totalMs += n;
    rec.maxMs = Math.max(rec.maxMs, n);
    rec.minMs = Math.min(rec.minMs, n);
    this.timings.set(key, rec);
  }

  error(err, labels = {}) {
    this.lastError = { message: err?.message || String(err), code: err?.code || null, at: Date.now() };
    this.inc('errors_total', { ...labels, code: err?.code || 'error' });
  }

  async time(name, labels, fn) {
    const start = performance?.now?.() ?? Date.now();
    try {
      return await fn();
    } catch (err) {
      this.error(err, labels);
      throw err;
    } finally {
      this.observe(name, (performance?.now?.() ?? Date.now()) - start, labels);
    }
  }

  snapshot() {
    return {
      prefix: this.prefix,
      enabled: this.enabled,
      uptimeMs: Date.now() - this.startedAt,
      counters: Object.fromEntries(this.counters),
      timings: Object.fromEntries(this.timings),
      lastError: this.lastError,
    };
  }

  prometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      lines.push(`${this.prefix}_${key} ${value}`);
    }
    for (const [key, rec] of this.timings) {
      lines.push(`${this.prefix}_${key}_count ${rec.count}`);
      lines.push(`${this.prefix}_${key}_sum ${rec.totalMs}`);
      lines.push(`${this.prefix}_${key}_max ${rec.maxMs}`);
      lines.push(`${this.prefix}_${key}_min ${Number.isFinite(rec.minMs) ? rec.minMs : 0}`);
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  _key(name, labels = {}) {
    const safe = String(name).replace(/[^a-zA-Z0-9_:]/g, '_');
    const pairs = Object.entries(labels || {})
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${String(k).replace(/[^a-zA-Z0-9_]/g, '_')}=${String(v).replace(/[^a-zA-Z0-9_.:-]/g, '_')}`)
      .sort();
    return pairs.length ? `${safe}{${pairs.join(',')}}` : safe;
  }
}
```

## File: `src/mfa-manager.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { TwoFactor } from './two-factor.js';
import { authId } from './contracts/authenticatable.js';

export class MfaManager {
  constructor({ twoFactor = new TwoFactor(), hasher, provider = null, store = null, issuer = 'RawNode', recoveryCodeCount = 8 } = {}) {
    this.twoFactor = twoFactor;
    this.hasher = hasher;
    this.provider = provider;
    this.store = store || new MemoryMfaStore();
    this.issuer = issuer;
    this.recoveryCodeCount = recoveryCodeCount;
  }

  async enroll(user, { label = null } = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:mfa] user id is required');
    const secret = this.twoFactor.generateSecret();
    const provisioningUri = this.twoFactor.generateUrl(label || `${this.issuer}:${user.email || userId}`, secret);
    const recoveryCodes = await this.generateRecoveryCodes();
    await this.store.put(userId, {
      enabled: false,
      pending_secret: secret,
      secret: null,
      recovery_hashes: recoveryCodes.map((c) => this.hashRecoveryCode(c)),
      confirmed_at: null,
      updated_at: new Date(),
    });
    return { secret, provisioningUri, recoveryCodes };
  }

  async confirm(user, code) {
    const userId = authId(user);
    const rec = await this.store.get(userId);
    if (!rec?.pending_secret) return false;
    if (!this.twoFactor.verify(String(code || ''), rec.pending_secret)) return false;
    await this.store.put(userId, { ...rec, enabled: true, secret: rec.pending_secret, pending_secret: null, confirmed_at: new Date(), updated_at: new Date() });
    return true;
  }

  async isEnabled(user) {
    const rec = await this.store.get(authId(user));
    return !!(rec?.enabled && rec?.secret);
  }

  async verify(user, code) {
    const userId = authId(user);
    const rec = await this.store.get(userId);
    if (!rec?.enabled || !rec.secret) return false;
    const value = String(code || '').replace(/\s+/g, '');
    if (this.twoFactor.verify(value, rec.secret)) return true;
    return this.verifyRecoveryCode(userId, value, rec);
  }

  async disable(user) {
    await this.store.delete(authId(user));
  }

  async regenerateRecoveryCodes(user) {
    const userId = authId(user);
    const rec = await this.store.get(userId);
    if (!rec) return [];
    const codes = await this.generateRecoveryCodes();
    await this.store.put(userId, { ...rec, recovery_hashes: codes.map((c) => this.hashRecoveryCode(c)), updated_at: new Date() });
    return codes;
  }

  async generateRecoveryCodes(count = this.recoveryCodeCount) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = await this.hasher.generateToken(4, 'hex');
      const b = await this.hasher.generateToken(4, 'hex');
      out.push(`${a}-${b}`);
    }
    return out;
  }

  hashRecoveryCode(code) {
    return this.hasher.tokenHash(String(code || '').replace(/\s+/g, '').toLowerCase(), { method: 'hmac-sha256' });
  }

  async verifyRecoveryCode(userId, code, rec) {
    if (!Array.isArray(rec?.recovery_hashes) || rec.recovery_hashes.length === 0) return false;
    const hash = this.hashRecoveryCode(code);
    const idx = rec.recovery_hashes.findIndex((h) => this.hasher.secureCompare(h, hash));
    if (idx === -1) return false;
    const next = rec.recovery_hashes.slice();
    next.splice(idx, 1);
    await this.store.put(userId, { ...rec, recovery_hashes: next, updated_at: new Date() });
    return true;
  }
}

export class MemoryMfaStore {
  constructor() { this.map = new Map(); }
  async get(userId) { return userId == null ? null : (this.map.get(String(userId)) || null); }
  async put(userId, value) { if (userId != null) this.map.set(String(userId), value); }
  async delete(userId) { if (userId != null) this.map.delete(String(userId)); }
}
```

## File: `src/middleware/authenticate.js`

**Anchor**: Locate this exact line/block:

```js
/**
 * Authentication Middleware Factory
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { AuthenticationException, AuthorizationException, isAuthError } from '../errors.js';

export function createAuthMiddleware(authManager, guardNames = null, options = {}) {
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);

  return async function authMiddleware(req, res, next) {
    const context = { session: req.session, req, request: req, res, response: res };
    req.authManager = authManager;

    const errors = [];
    for (const guardName of opts.guards) {
      try {
        const guard = authManager.guard(guardName, context);
        req.auth = guard;
        if (await guard.check()) {
          req.user = await guard.user();
          req.guard = guardName;
          return next();
        }
      } catch (err) {
        errors.push(err);
        if (opts.failOnConfigurationError !== false) return handleAuthError(req, res, err, opts);
      }
    }

    if (opts.optional) return next();

    return handleAuthError(req, res, new AuthenticationException('Unauthenticated.', {
      guard: opts.guards.join(','),
      redirectTo: opts.redirectTo,
      details: errors.length ? { errors: errors.map((e) => e.message) } : null,
    }), opts);
  };
}

export function createGuestMiddleware(authManager, guardNames = null, options = {}) {
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);
  return async function guestMiddleware(req, res, next) {
    const context = { session: req.session, req, request: req, res, response: res };
    for (const guardName of opts.guards) {
      try {
        const guard = authManager.guard(guardName, context);
        if (await guard.check()) return redirectOrJson(req, res, opts.redirectAuthenticatedTo || '/', 409, { message: 'Already authenticated.' });
      } catch {}
    }
    return next();
  };
}

export function createCanMiddleware(authManager, ability, ...args) {
  return async function canMiddleware(req, res, next) {
    const guard = req.auth || authManager.guard(null, { req, request: req, session: req.session, res, response: res });
    const user = await guard.user();
    const allowed = await authManager.gate().allows(ability, user, ...resolveRouteArgs(req, args));
    if (allowed) return next();
    return handleAuthError(req, res, new AuthorizationException('This action is unauthorized.', { ability }), {});
  };
}

export function createAbilitiesMiddleware(required = []) {
  const abilities = Array.isArray(required) ? required : String(required).split(',').map((x) => x.trim()).filter(Boolean);
  return async function abilitiesMiddleware(req, res, next) {
    if (!req.auth || typeof req.auth.tokenCan !== 'function') return handleAuthError(req, res, new AuthorizationException('Token abilities are not available.'), {});
    if (req.auth.tokenCan(abilities)) return next();
    return handleAuthError(req, res, new AuthorizationException('Token lacks required abilities.', { details: { abilities } }), {});
  };
}

export function createMfaMiddleware(authManager, options = {}) {
  return async function mfaMiddleware(req, res, next) {
    const guard = req.auth || authManager.guard(null, { req, request: req, session: req.session, res, response: res });
    const user = await guard.user();
    if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
    if (!(await authManager.mfa().isEnabled(user))) return next();
    if (req.session?.get?.('mfa_passed') || req.session?.mfa_passed) return next();
    return handleAuthError(req, res, new AuthenticationException('MFA challenge required.', { code: 'AUTH_MFA_REQUIRED', status: 423 }), options);
  };
}

export function handleAuthError(req, res, err, options = {}) {
  const status = err?.status || 401;
  const headers = err?.headers || {};
  const wantsJson = wantsJsonResponse(req) || options.json === true;

  for (const [k, v] of Object.entries(headers)) res.setHeader?.(k, v);

  if (!wantsJson && status === 401) {
    const to = err?.redirectTo || options.redirectTo || '/login';
    if (typeof res.redirect === 'function') return res.redirect(to);
    res.writeHead?.(302, { Location: to });
    return res.end?.();
  }

  const body = isAuthError(err) ? err.toJSON() : { error: 'AuthError', code: 'AUTH_ERROR', message: err?.message || 'Auth error.', status };
  if (status === 401 && !res.getHeader?.('WWW-Authenticate')) res.setHeader?.('WWW-Authenticate', 'Bearer realm="rawnode"');

  if (typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(body);
  res.statusCode = status;
  res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
  return res.end?.(JSON.stringify(body));
}

function normalizeAuthMiddlewareOptions(guardNames, options) {
  const guards = guardNames == null
    ? [null]
    : (Array.isArray(guardNames) ? guardNames : String(guardNames).split(',')).map((g) => g === '' ? null : g);
  return { guards, optional: false, redirectTo: '/login', ...options };
}

function wantsJsonResponse(req) {
  const accept = req?.headers?.accept || '';
  return accept.includes('application/json') || req?.headers?.['x-requested-with'] === 'XMLHttpRequest' || req?.headers?.['x-rawnode-json'] === '1';
}

function redirectOrJson(req, res, to, status, body) {
  if (wantsJsonResponse(req)) {
    if (typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(body);
    res.statusCode = status;
    res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
    return res.end?.(JSON.stringify(body));
  }
  if (typeof res.redirect === 'function') return res.redirect(to);
  res.writeHead?.(302, { Location: to });
  return res.end?.();
}

function resolveRouteArgs(req, args) {
  return args.map((arg) => {
    if (typeof arg !== 'string') return arg;
    if (arg.startsWith(':')) return req.params?.[arg.slice(1)];
    if (req.params && Object.prototype.hasOwnProperty.call(req.params, arg)) return req.params[arg];
    return arg;
  });
}
```

## File: `src/providers/memory-provider.js`

**Anchor**: Locate this exact line/block:

```js
import { UserProvider } from './user-provider.js';
```

**Action**: Replace the entire file with:

**Payload**:

```js
import { UserProvider } from './user-provider.js';

/**
 * Memory User Provider
 * Stores users in a native Map. Ideal for testing or stateless microservices.
 */
export class MemoryUserProvider extends UserProvider {
  /**
   * @param {import('../crypto.js').AuthCrypto} hasher
   * @param {Array<Object>} [users=[]]
   * @param {Object} [options={}]
   */
  constructor(hasher, users = [], options = {}) {
    super();
    this.hasher = hasher;

    this.options = {
      idField: options.idField || 'id',
      passwordField: options.passwordField, // optional override
      rememberTokenField: options.rememberTokenField || 'remember_token',
      apiTokenField: options.apiTokenField || 'api_token_hash',
      tokenHash: options.tokenHash, // optional override (uses hasher default if missing)
    };

    this.users = new Map();
    for (const user of users) {
      const id = user?.[this.options.idField] ?? user?.id;
      if (id == null) continue;
      this.users.set(String(id), user);
    }
  }

  async retrieveById(identifier) {
    return this.users.get(String(identifier)) || null;
  }

  /**
   * Preferred: retrieveByToken(identifier, token, type)
   * Fallback: retrieveByToken(token)
   */
  async retrieveByToken(identifier, token, type = 'api') {
    if (token === undefined) {
      token = identifier;
      identifier = null;
    }

    if (!token) return null;

    if (identifier != null) {
      const user = await this.retrieveById(identifier);
      return this._matchToken(user, token, type) ? user : null;
    }

    // No identifier: scan (fine for memory provider)
    for (const user of this.users.values()) {
      if (this._matchToken(user, token, type)) return user;
    }

    return null;
  }

  _matchToken(user, token, type) {
    if (!user) return false;

    if (type === 'remember') {
      const field = this.options.rememberTokenField;
      return user[field] === token;
    }

    // API token: compare stored hash
    const field = this.options.apiTokenField;
    const storedHash = user[field];
    if (!storedHash) return false;

    const incomingHash = this.hasher.tokenHash(token, { method: this.options.tokenHash });
    return this.hasher.secureCompare(incomingHash, storedHash);
  }

  async updateRememberToken(user, token) {
    return this.updateToken(user, token, { type: 'remember' });
  }

  async updateToken(user, token, { type = 'api', field } = {}) {
    if (!user) return;

    const id = user?.[this.options.idField] ?? user?.id;
    const storedUser = this.users.get(String(id));
    if (!storedUser) return;

    if (type === 'remember') {
      storedUser[field || this.options.rememberTokenField] = token;
    } else {
      const hash = this.hasher.tokenHash(token, { method: this.options.tokenHash });
      storedUser[field || this.options.apiTokenField] = hash;
    }

    this.users.set(String(id), storedUser);
  }

  async retrieveByCredentials(credentials = {}) {
    if (!credentials || typeof credentials !== 'object') return null;

    for (const user of this.users.values()) {
      let matches = true;

      for (const [k, v] of Object.entries(credentials)) {
        if (k === 'password' || k === 'password_confirmation') continue;
        if (user[k] !== v) {
          matches = false;
          break;
        }
      }

      if (matches) return user;
    }

    return null;
  }

  async validateCredentials(user, credentials = {}) {
    const plain = credentials.password;
    if (typeof plain !== 'string') return false;

    const pf = this.options.passwordField;
    const stored =
      (pf && user?.[pf]) ||
      user?.password_hash ||
      user?.password ||
      null;

    if (!stored) return false;
    const ok = await this.hasher.verify(plain, stored);
    if (ok && this.hasher.needsRehash(stored)) {
      const next = await this.hasher.hash(plain);
      const id = user?.[this.options.idField] ?? user?.id;
      const storedUser = this.users.get(String(id));
      if (storedUser) storedUser[this.options.passwordField || 'password'] = next;
    }
    return ok;
  }
}
```

## File: `src/providers/mongo-provider.js`

**Anchor**: Locate this exact line/block:

```js
import { UserProvider } from './user-provider.js';
```

**Action**: Replace the entire file with:

**Payload**:

```js
import { UserProvider } from './user-provider.js';
import { ObjectId } from '#rawmongo';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

const subtle = globalThis.crypto?.subtle ?? null;
const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function isSafeFieldName(name) {
    return typeof name === 'string' && name.length > 0 && !name.includes('.') && !name.startsWith('$');
}

function isScalar(value) {
    const t = typeof value;
    return (
        value === null ||
        t === 'string' ||
        t === 'number' ||
        t === 'boolean'
    );
}

function maybeObjectId(value, enabled) {
    if (!enabled) return value;
    if (value instanceof ObjectId) return value;

    if (typeof value === 'string' && value.length === 24) {
        // Cheap hex check (avoid regex)
        for (let i = 0; i < 24; i++) {
            const c = value.charCodeAt(i);
            const isNum = c >= 48 && c <= 57;
            const isLower = c >= 97 && c <= 102;
            const isUpper = c >= 65 && c <= 70;
            if (!isNum && !isLower && !isUpper) return value;
        }
        try {
            return new ObjectId(value);
        } catch {
            return value;
        }
    }

    return value;
}

async function sha256Hex(input) {
    const s = typeof input === 'string' ? input : String(input ?? '');
    if (subtle && encoder) {
        const ab = await subtle.digest('SHA-256', encoder.encode(s));
        return Buffer.from(new Uint8Array(ab)).toString('hex');
    }
    return createHash('sha256').update(s).digest('hex');
}

function normalizeUser(doc, idField) {
    if (!doc) return null;

    // Keep the doc mostly as-is, but ensure `id` exists (DX + guard compatibility)
    // If idField is "_id", map it to string `id`
    if (doc.id === undefined) {
        if (idField === '_id' && doc._id != null) {
            return { ...doc, id: String(doc._id) };
        }
        if (doc[idField] != null) {
            return { ...doc, id: String(doc[idField]) };
        }
    }

    return doc;
}

/**
 * Mongo-backed provider for RawMongo.
 *
 * Expected config shape (matches your config/auth.js):
 * {
 *   driver: "mongo",
 *   collection: "users",
 *   idField: "_id",
 *   passwordField: "password",
 *   rememberTokenField: "remember_token",
 *   apiTokenHashField: "api_token_hash",
 *   objectId: true
 * }
 */
export class MongoUserProvider extends UserProvider {
    /**
     * @param {Function} dbResolver () => rawmongo db
     * @param {import('../crypto.js').AuthCrypto} hasher
     * @param {object} options
     */
    constructor(dbResolver, hasher, options = {}) {
        super();

        if (typeof dbResolver !== 'function') {
            throw new Error(`[auth][mongo-provider] dbResolver must be a function returning a db instance.`);
        }

        this.dbResolver = dbResolver;
        this.hasher = hasher;

        this.collection = options.collection || 'users';
        this.idField = options.idField || '_id';

        this.passwordField = options.passwordField || 'password';
        this.rememberTokenField = options.rememberTokenField || 'remember_token';
        this.apiTokenHashField = options.apiTokenHashField || 'api_token_hash';

        // If false, do not auto-convert 24-hex strings into ObjectId
        this.objectId = options.objectId !== false;
    }

    _col() {
        const db = this.dbResolver();
        if (!db || typeof db.collection !== 'function') {
            throw new Error(`[auth][mongo-provider] dbResolver() did not return a db with .collection().`);
        }
        return db.collection(this.collection);
    }

    _normalizeId(identifier) {
        return maybeObjectId(identifier, this.objectId && this.idField === '_id');
    }

    async retrieveById(identifier) {
        const col = this._col();
        const id = this._normalizeId(identifier);

        const doc = await col.findOne({ [this.idField]: id });
        return normalizeUser(doc, this.idField);
    }

    async retrieveByToken(identifier, token) {
        if (!token) return null;

        const user = await this.retrieveById(identifier);
        if (!user) return null;

        // Remember-token style (plain compare)
        const remember = user[this.rememberTokenField];
        if (typeof remember === 'string' && remember.length > 0) {
            if (this.hasher.secureCompare(String(remember), String(token))) return user;
        }

        // API token style (sha256 compare)
        const storedHash = user[this.apiTokenHashField];
        if (typeof storedHash === 'string' && storedHash.length > 0) {
            const tokenHash = await sha256Hex(token);
            if (this.hasher.secureCompare(String(storedHash), String(tokenHash))) return user;
        }

        return null;
    }

    async updateRememberToken(user, token) {
        if (!user) return;

        const col = this._col();

        // Determine identifier to update by
        const identifier =
            user[this.idField] ??
            user._id ??
            user.id;

        if (identifier === undefined || identifier === null) return;

        const id = this._normalizeId(identifier);

        await col.updateOne(
            { [this.idField]: id },
            { $set: { [this.rememberTokenField]: String(token ?? '') } }
        );
    }

    async retrieveByCredentials(credentials) {
        if (!credentials || typeof credentials !== 'object') return null;

        // Build a safe filter:
        // - exclude password field
        // - drop mongo-operator keys ($...) and dotted keys
        const filter = {};

        for (const [k, v] of Object.entries(credentials)) {
            if (k === this.passwordField || k === 'password') continue;
            if (!isSafeFieldName(k)) continue;
            if (v === undefined) continue;
            if (!isScalar(v)) continue;

            filter[k] = v;
        }

        if (Object.keys(filter).length === 0) return null;

        const col = this._col();
        const doc = await col.findOne(filter);
        return normalizeUser(doc, this.idField);
    }

    async validateCredentials(user, credentials) {
        if (!user || !credentials || typeof credentials !== 'object') return false;

        const plain = credentials.password ?? credentials[this.passwordField];
        if (typeof plain !== 'string' || plain.length === 0) return false;

        const hashed = user[this.passwordField] ?? user.password;
        if (typeof hashed !== 'string' || hashed.length === 0) return false;

        const ok = await this.hasher.verify(plain, hashed);
        if (ok && this.hasher.needsRehash(hashed)) {
            const next = await this.hasher.hash(plain);
            const identifier = user[this.idField] ?? user._id ?? user.id;
            if (identifier !== undefined && identifier !== null) {
                await this._col().updateOne(
                    { [this.idField]: this._normalizeId(identifier) },
                    { $set: { [this.passwordField]: next } }
                );
            }
        }
        return ok;
    }

    async updateToken(user, token, { type = 'api', field } = {}) {
        if (!user) return;
        const identifier = user[this.idField] ?? user._id ?? user.id;
        if (identifier === undefined || identifier === null) return;
        const id = this._normalizeId(identifier);
        const updateField = type === 'remember' ? (field || this.rememberTokenField) : (field || this.apiTokenHashField);
        const value = type === 'remember'
            ? String(token ?? '')
            : this.hasher.tokenHash(String(token ?? ''), { method: this.options?.tokenHash });
        await this._col().updateOne({ [this.idField]: id }, { $set: { [updateField]: value } });
    }
}
```

## File: `src/providers/user-provider.js`

**Anchor**: Locate this exact line/block:

```js
/**
 * Abstract Base Class for User Providers.
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

export class UserProvider {
  constructor() {
    if (this.constructor === UserProvider) throw new Error("Abstract class 'UserProvider' cannot be instantiated directly.");
  }
  async retrieveById(_identifier) { throw new Error("Method 'retrieveById' must be implemented."); }
  async retrieveByToken(_identifier, _token, _type = 'api') { throw new Error("Method 'retrieveByToken' must be implemented."); }
  async updateRememberToken(_user, _token) { throw new Error("Method 'updateRememberToken' must be implemented."); }
  async updateToken(user, token, { type = 'remember' } = {}) {
    if (type === 'remember') return this.updateRememberToken(user, token);
    throw new Error("Method 'updateToken' must be implemented for type='api'.");
  }
  async retrieveByCredentials(_credentials) { throw new Error("Method 'retrieveByCredentials' must be implemented."); }
  async validateCredentials(_user, _credentials) { throw new Error("Method 'validateCredentials' must be implemented."); }
  async rehashPasswordIfNeeded(_user, _plainPassword) { return false; }
}
```

## File: `src/repositories/remember-token-repository.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { authId } from '../contracts/authenticatable.js';
import { futureDate, randomId, safeFingerprint, toDate } from '../support.js';

export class RememberTokenRepository {
  constructor({ hasher, db = null, collection = 'auth_remember_tokens', cookieName = 'rawnode_remember', ttl = '30d' } = {}) {
    if (!hasher) throw new Error('[auth:remember] hasher is required');
    this.hasher = hasher;
    this.dbResolver = typeof db === 'function' ? db : () => db;
    this.collection = collection;
    this.cookieName = cookieName;
    this.ttl = ttl;
    this.memory = new Map();
  }

  _col() {
    const db = this.dbResolver?.();
    if (!db) return null;
    if (typeof db.collection === 'function') return db.collection(this.collection);
    if (typeof db.table === 'function') return db.table(this.collection);
    return null;
  }

  async create(user, { req = null, expiresAt = null, ttl = this.ttl } = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:remember] cannot create token without user id');
    const selector = randomId('rem');
    const validator = await this.hasher.generateToken(32, 'base64url');
    const doc = {
      id: selector,
      _id: selector,
      user_id: String(userId),
      validator_hash: this.hasher.tokenHash(validator, { method: 'hmac-sha256' }),
      fingerprint: req ? safeFingerprint(req) : null,
      expires_at: toDate(expiresAt) || futureDate(ttl),
      used_at: null,
      revoked_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    };
    await this._insert(doc);
    return { token: `${selector}|${validator}`, selector, expiresAt: doc.expires_at };
  }

  async consume(tokenString, { req = null, rotate = true } = {}) {
    const parsed = parseRemember(tokenString);
    if (!parsed) return null;
    const doc = await this._findById(parsed.selector);
    if (!doc || doc.revoked_at) return null;
    if (doc.expires_at && new Date(doc.expires_at) <= new Date()) return null;
    if (doc.fingerprint && req && doc.fingerprint !== safeFingerprint(req)) return null;

    const hash = this.hasher.tokenHash(parsed.validator, { method: 'hmac-sha256' });
    if (!this.hasher.secureCompare(hash, doc.validator_hash)) return null;

    await this._update(doc.id || doc._id, { used_at: new Date(), updated_at: new Date(), ...(rotate ? { revoked_at: new Date(), revoked_reason: 'rotated' } : {}) });
    return { userId: doc.user_id, tokenId: doc.id || doc._id, rotate };
  }

  async revoke(tokenStringOrId, reason = 'revoked') {
    const parsed = parseRemember(tokenStringOrId);
    const id = parsed ? parsed.selector : tokenStringOrId;
    if (!id) return;
    await this._update(String(id), { revoked_at: new Date(), revoked_reason: reason, updated_at: new Date() });
  }

  async revokeForUser(user, reason = 'user_remember_tokens_revoked') {
    const userId = String(authId(user));
    const col = this._col();
    const now = new Date();
    if (col?.updateMany) return col.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    for (const doc of this.memory.values()) if (doc.user_id === userId && !doc.revoked_at) Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now });
  }

  async _insert(doc) {
    const col = this._col();
    if (col?.insertOne) return col.insertOne(doc);
    if (col?.insert) return col.insert(doc);
    this.memory.set(String(doc.id || doc._id), doc);
  }

  async _findById(id) {
    const col = this._col();
    if (col?.findOne) return col.findOne({ $or: [{ id: String(id) }, { _id: String(id) }] });
    if (col?.find) return col.find(String(id));
    return this.memory.get(String(id)) || null;
  }

  async _update(id, set) {
    const col = this._col();
    if (col?.updateOne) return col.updateOne({ $or: [{ id }, { _id: id }] }, { $set: set });
    if (col?.where) return col.where('id', id).update(set);
    const doc = this.memory.get(id);
    if (doc) Object.assign(doc, set);
  }
}

function parseRemember(tokenString) {
  if (typeof tokenString !== 'string') return null;
  const idx = tokenString.indexOf('|');
  if (idx <= 0 || idx === tokenString.length - 1) return null;
  return { selector: tokenString.slice(0, idx), validator: tokenString.slice(idx + 1) };
}
```

## File: `src/repositories/token-repository.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { authId, safeUser } from '../contracts/authenticatable.js';
import { abilityAllows, futureDate, normalizeAbilities, randomId, safeFingerprint, toDate } from '../support.js';

export class TokenRepository {
  constructor({ hasher, db = null, collection = 'auth_tokens', logger = console, prefix = 'rn_pat_', now = () => new Date() } = {}) {
    if (!hasher) throw new Error('[auth:tokens] hasher is required');
    this.hasher = hasher;
    this.dbResolver = typeof db === 'function' ? db : () => db;
    this.collection = collection;
    this.logger = logger || console;
    this.prefix = prefix;
    this.now = now;
    this.memory = new Map();
  }

  _col() {
    const db = this.dbResolver?.();
    if (!db) return null;
    if (typeof db.collection === 'function') return db.collection(this.collection);
    if (typeof db.table === 'function') return db.table(this.collection);
    return null;
  }

  async create(user, options = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:tokens] cannot create a token without a user id');

    const plain = options.plainTextToken || `${this.prefix}${await this.hasher.generateToken(options.bytes || 32, 'base64url')}`;
    const tokenId = options.id || randomId('tok');
    const now = this.now();
    const doc = {
      id: tokenId,
      _id: tokenId,
      user_id: String(userId),
      name: options.name || 'default',
      type: options.type || 'api',
      token_hash: this.hasher.tokenHash(plain, tokenHashOptions(options)),
      abilities: normalizeAbilities(options.abilities ?? options.scopes ?? ['*']),
      meta: safeMeta(options.meta),
      fingerprint: options.req ? safeFingerprint(options.req) : (options.fingerprint || null),
      expires_at: toDate(options.expiresAt) || futureDate(options.expiresIn || options.ttl || null),
      last_used_at: null,
      revoked_at: null,
      created_at: now,
      updated_at: now,
    };

    await this._insert(doc);

    return {
      token: `${tokenId}|${plain}`,
      plainTextToken: `${tokenId}|${plain}`,
      accessToken: doc,
      user: safeUser(user),
    };
  }

  async findValid(tokenString, { type = 'api', requiredAbilities = null, req = null } = {}) {
    const parsed = parseTokenString(tokenString);
    if (!parsed) return null;

    const doc = await this._findById(parsed.id);
    if (!doc || doc.type !== type) return null;
    if (doc.revoked_at) return null;
    if (doc.expires_at && new Date(doc.expires_at) <= new Date()) return null;

    const hash = this.hasher.tokenHash(parsed.token, tokenHashOptions(doc));
    if (!this.hasher.secureCompare(hash, doc.token_hash)) return null;
    if (requiredAbilities && !abilityAllows(doc.abilities, requiredAbilities)) return null;

    if (req && doc.fingerprint && doc.fingerprint !== safeFingerprint(req)) return null;

    await this.touch(doc.id || doc._id);
    return doc;
  }

  async can(tokenOrDoc, abilities) {
    if (!tokenOrDoc) return false;
    const doc = typeof tokenOrDoc === 'string' ? await this.findValid(tokenOrDoc) : tokenOrDoc;
    return !!doc && abilityAllows(doc.abilities, abilities);
  }

  async revoke(tokenId, reason = null) {
    const now = this.now();
    await this._update(String(tokenId), { revoked_at: now, revoked_reason: reason, updated_at: now });
  }

  async revokeCurrent(tokenString, reason = 'current_token_revoked') {
    const parsed = parseTokenString(tokenString);
    if (parsed) await this.revoke(parsed.id, reason);
  }

  async revokeForUser(user, reason = 'user_tokens_revoked') {
    const userId = String(authId(user));
    const col = this._col();
    const now = this.now();
    if (col?.updateMany) return col.updateMany({ user_id: userId, revoked_at: null }, { $set: { revoked_at: now, revoked_reason: reason, updated_at: now } });
    for (const doc of this.memory.values()) if (doc.user_id === userId && !doc.revoked_at) Object.assign(doc, { revoked_at: now, revoked_reason: reason, updated_at: now });
  }

  async pruneExpired({ before = new Date() } = {}) {
    const col = this._col();
    if (col?.deleteMany) return col.deleteMany({ expires_at: { $lte: before } });
    let count = 0;
    for (const [id, doc] of this.memory) {
      if (doc.expires_at && new Date(doc.expires_at) <= before) { this.memory.delete(id); count++; }
    }
    return { deletedCount: count };
  }

  async touch(id) {
    await this._update(String(id), { last_used_at: this.now(), updated_at: this.now() });
  }

  async _insert(doc) {
    const col = this._col();
    if (col?.insertOne) return col.insertOne(doc);
    if (col?.insert) return col.insert(doc);
    this.memory.set(String(doc.id || doc._id), doc);
  }

  async _findById(id) {
    const col = this._col();
    if (col?.findOne) return col.findOne({ $or: [{ id: String(id) }, { _id: String(id) }] });
    if (col?.find) return col.find(String(id));
    return this.memory.get(String(id)) || null;
  }

  async _update(id, set) {
    const col = this._col();
    if (col?.updateOne) return col.updateOne({ $or: [{ id }, { _id: id }] }, { $set: set });
    if (col?.where) return col.where('id', id).update(set);
    const doc = this.memory.get(id);
    if (doc) Object.assign(doc, set);
  }
}

function parseTokenString(tokenString) {
  if (typeof tokenString !== 'string') return null;
  const idx = tokenString.indexOf('|');
  if (idx <= 0 || idx === tokenString.length - 1) return null;
  return { id: tokenString.slice(0, idx), token: tokenString.slice(idx + 1) };
}

function tokenHashOptions(options = {}) {
  return {
    method: options.tokenHash || options.hash || options.hashMethod,
    secret: options.tokenSecret || options.secret,
    encoding: options.tokenEncoding || options.encoding,
  };
}

function safeMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/token|password|secret|cookie|authorization|hash/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}
```

## File: `src/support.js`

**Anchor**: This file does not currently exist in the auth module.

**Action**: Create it with:

**Payload**:

```js
'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { authId } from './contracts/authenticatable.js';

export function nowMs() { return Date.now(); }

export function randomId(prefix = 'rn') {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`;
}

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const s = String(value).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/);
  if (!m) return fallback;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : unit === 'd' ? 86_400_000 : 604_800_000;
  return Math.max(0, Math.trunc(n * mult));
}

export function toDate(value) {
  if (value == null || value === false) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function futureDate(ttl) {
  const ms = parseDurationMs(ttl, 0);
  return ms > 0 ? new Date(Date.now() + ms) : null;
}

export function sha256(value, encoding = 'hex') {
  return createHash('sha256').update(String(value ?? '')).digest(encoding);
}

export function ipOf(req) {
  const xf = req?.headers?.['x-forwarded-for'];
  if (typeof xf === 'string' && xf) return xf.split(',')[0].trim();
  return req?.socket?.remoteAddress || req?.ip || null;
}

export function userAgentOf(req) {
  return req?.headers?.['user-agent'] || null;
}

export function safeFingerprint(req) {
  const ip = ipOf(req) || '';
  const ua = userAgentOf(req) || '';
  return sha256(`${ip}\n${ua}`);
}

export function normalizeAbilities(value) {
  if (value == null) return ['*'];
  if (value === '*') return ['*'];
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return arr.map((x) => String(x).trim()).filter(Boolean);
}

export function abilityAllows(granted, required) {
  const g = normalizeAbilities(granted);
  const r = normalizeAbilities(required);
  if (g.includes('*')) return true;
  return r.every((ability) => g.includes(ability));
}

export function getRequestId(req) {
  return req?.id || req?.requestId || req?.headers?.['x-request-id'] || null;
}

export function safeAuthPayload({ user = null, guard = null, provider = null, req = null, reason = null, extra = null } = {}) {
  const id = authId(user);
  return {
    userId: id == null ? null : String(id),
    guard,
    provider,
    reason,
    requestId: getRequestId(req),
    ipHash: ipOf(req) ? sha256(ipOf(req)) : null,
    userAgentHash: userAgentOf(req) ? sha256(userAgentOf(req)) : null,
    ...(extra && typeof extra === 'object' ? extra : {}),
  };
}

export function readCookie(cookieHeader, name) {
  if (!name || typeof cookieHeader !== 'string') return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== name) continue;
    const raw = part.slice(idx + 1).trim();
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return null;
}

export function serializeCookie(name, value, options = {}) {
  const chunks = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge != null) chunks.push(`Max-Age=${Math.max(0, Math.trunc(Number(options.maxAge)))}`);
  if (options.expires) chunks.push(`Expires=${new Date(options.expires).toUTCString()}`);
  chunks.push(`Path=${options.path || '/'}`);
  if (options.domain) chunks.push(`Domain=${options.domain}`);
  if (options.httpOnly !== false) chunks.push('HttpOnly');
  if (options.secure === true) chunks.push('Secure');
  const sameSite = options.sameSite || 'Lax';
  if (sameSite) chunks.push(`SameSite=${sameSite}`);
  return chunks.join('; ');
}

export function appendSetCookie(res, cookie) {
  if (!res || !cookie) return;
  if (typeof res.cookie === 'function') return res.cookie(cookie);
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : null;
  const next = existing ? (Array.isArray(existing) ? [...existing, cookie] : [existing, cookie]) : cookie;
  if (typeof res.setHeader === 'function') res.setHeader('Set-Cookie', next);
  else if (typeof res.header === 'function') res.header('Set-Cookie', next);
}
```

## File: `src/two-factor.js`

**Anchor**: Locate this exact line/block:

```js
import { createHmac, randomBytes } from 'node:crypto';
```

**Action**: Replace the entire file with:

**Payload**:

```js
'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export class TwoFactor {
  constructor({ step = 30, digits = 6, window = 1, issuer = 'RawNode' } = {}) {
    this.step = step;
    this.digits = digits;
    this.window = window;
    this.issuer = issuer;
  }

  generateSecret(length = 20) {
    return this.base32Encode(randomBytes(length));
  }

  verify(token, secret, { window = this.window } = {}) {
    if (!token || !secret) return false;
    const clean = String(token).replace(/\s+/g, '');
    if (!/^\d+$/.test(clean)) return false;
    const current = Math.floor(Date.now() / 1000 / this.step);
    for (let i = -window; i <= window; i++) {
      const expected = this.generateCode(secret, current + i);
      if (safeEqual(expected, clean)) return true;
    }
    return false;
  }

  generateCode(secret, counterValue) {
    const key = this.base32Decode(secret);
    const counter = Buffer.alloc(8);
    counter.writeBigInt64BE(BigInt(counterValue), 0);
    const hmac = createHmac('sha1', key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    return String(binary % 10 ** this.digits).padStart(this.digits, '0');
  }

  generateUrl(label, secret, { issuer = this.issuer, algorithm = 'SHA1' } = {}) {
    const q = new URLSearchParams({ secret, issuer, algorithm, digits: String(this.digits), period: String(this.step) });
    return `otpauth://totp/${encodeURIComponent(label)}?${q.toString()}`;
  }

  base32Encode(buffer) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let output = '', bits = 0, value = 0;
    for (let i = 0; i < buffer.length; i++) {
      value = (value << 8) | buffer[i];
      bits += 8;
      while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
    return output;
  }

  base32Decode(input) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const cleaned = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    const length = Math.floor((cleaned.length * 5) / 8);
    const buffer = Buffer.alloc(length);
    let bits = 0, value = 0, index = 0;
    for (let i = 0; i < cleaned.length; i++) {
      const charValue = alphabet.indexOf(cleaned[i]);
      if (charValue < 0) continue;
      value = (value << 5) | charValue;
      bits += 5;
      if (bits >= 8) { buffer[index++] = (value >>> (bits - 8)) & 0xff; bits -= 8; }
    }
    return buffer;
  }
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}
```
