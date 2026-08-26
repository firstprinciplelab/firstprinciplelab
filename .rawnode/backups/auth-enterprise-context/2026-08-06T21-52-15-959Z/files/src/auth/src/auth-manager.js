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
