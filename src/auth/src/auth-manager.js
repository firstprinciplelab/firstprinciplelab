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
import {
  AuthConfigurationException,
  InvalidCredentialsException,
  TooManyAttemptsException,
  MfaRequiredException,
} from './errors.js';
import { authId, safeUser } from './contracts/authenticatable.js';
import {
  AuthRequestContext,
  isAuthRequestContext,
} from './context/AuthRequestContext.js';
import { AuthConfiguration } from './configuration/AuthConfiguration.js';
import { IdentityPlatform } from './identity/runtime/IdentityPlatform.js';
import { AuthPrincipal } from './identity/principal/AuthPrincipal.js';
import { AuthenticationResult } from './identity/results/AuthenticationResult.js';
import { AuthenticationStatus } from './identity/results/AuthenticationStatus.js';
import {
  AuthAttemptBuilder,
  AuthChallengeBuilder,
  AuthContextFacade,
  AuthSessionBuilder,
  AuthTokenBuilder,
} from './identity/fluent/index.js';
import { ipOf } from './support.js';

/**
 * RawNode Identity Platform compatibility facade.
 *
 * Existing AuthManager APIs retain their original return values. Structured
 * principals, outcomes, challenges, device/session control, passkeys, and
 * fluent operations are additive and live behind the same manager.
 */
export class AuthManager {
  constructor(config = {}, deps = {}) {
    this.deps = deps || {};
    this.configuration = config instanceof AuthConfiguration
      ? config
      : new AuthConfiguration(config || {}, {
          strict: deps.strictConfiguration,
          overrides: deps.configurationOverrides,
        });
    this.config = this.configuration.toJSON();
    this.profile = this.configuration.profile;
    this._providerCache = new Map();
    this._tenantManagers = new Map();
    this._closed = false;
    this._closePromise = null;
    this.customGuardCreators = Object.create(null);
    this.customProviderCreators = Object.create(null);
    this.ownership = Object.freeze({
      metrics: !this.deps.metrics,
      audit: !this.deps.audit,
      gate: !this.deps.gate,
      tokens: !this.deps.tokens,
      remember: !this.deps.remember,
      limiter: !this.deps.limiter,
      identity: !this.deps.identity,
      mfa: !this.deps.mfa,
      ...(this.deps.ownership || {}),
    });

    const externalHasher = this.deps.hasher || this.deps.hash || null;
    this.hasher = externalHasher instanceof AuthCrypto
      ? externalHasher
      : new AuthCrypto({ ...(this.config.hashing || {}), delegate: externalHasher });

    this.metricsService = this.deps.metrics || new AuthMetrics({
      ...(this.config.metrics || {}),
      maxSeries: this.config.metrics?.maxSeries || this.profile.limits.maxMetricSeries,
    });

    this.auditService = this.deps.audit || new AuthAudit({
      ...(this.config.audit || {}),
      events: this._dep('events'),
      logger: this._dep('logger') || console,
      security: this._dep('securityAudit') || this._dep('security')?.audit || null,
      enabled: this.config.audit?.enabled !== false,
      failClosed: this.config.audit?.failClosed ?? this.profile.failClosedAudit,
      maxItems: this.config.audit?.maxItems || this.profile.limits.maxAuditQueueItems,
    });

    this.accessGate = this.deps.gate || new Gate({
      events: this._dep('events'),
      logger: this._dep('logger') || console,
      access: this._dep('access'),
      audit: this.auditService,
      policyResolver: this.deps.policyResolver,
    });

    this.tokenRepo = this.deps.tokens || new TokenRepository({
      ...(this.config.tokens || {}),
      hasher: this.hasher,
      db: this._dbResolver(),
      collection: this.config.tokens?.collection || 'auth_tokens',
      prefix: this.config.tokens?.prefix || 'rn_pat_',
      events: this._dep('events'),
      audit: this.auditService,
      logger: this._dep('logger') || console,
      reuseDetection: this.config.refreshTokens?.reuseDetection !== false,
    });

    this.rememberRepo = this.deps.remember || new RememberTokenRepository({
      ...(this.config.remember || {}),
      hasher: this.hasher,
      db: this._dbResolver(),
      collection: this.config.remember?.collection || 'auth_remember_tokens',
      cookieName: this.config.remember?.cookie || this.config.remember?.cookieName || 'rawnode_remember',
      ttl: this.config.remember?.ttl || '30d',
      events: this._dep('events'),
      audit: this.auditService,
      logger: this._dep('logger') || console,
      rotate: this.config.remember?.rotate !== false,
      reuseDetection: this.config.remember?.reuseDetection !== false,
    });

    this.rateLimiter = this.deps.limiter || new RateLimiter({
      ...(this.config.limiter || this.config.throttle || {}),
      store: this.deps.limiterStore || this.config.limiter?.store,
      prefix: this.config.limiter?.prefix || 'auth:login:',
      requireAtomic: this.profile.requireAtomicOneTimeCredentials,
    });

    this._identityPlatform = this.deps.identity || new IdentityPlatform({
      app: this._dep('app') || this.deps.app || null,
      auth: this,
      configuration: this.configuration,
      dependencies: {
        db: this._dbResolver()(),
        redis: this._dep('redis'),
        cache: this._dep('cache'),
        events: this._dep('events'),
        logger: this._dep('logger') || console,
        access: this._dep('access'),
        security: this._dep('security'),
        session: this._dep('session') || this._dep('sessionManager'),
        jwt: this._dep('jwt'),
      },
      hasher: this.hasher,
      metrics: this.metricsService,
      audit: this.auditService,
      atomicStore: this.deps.atomicStore,
      keys: this.deps.keys,
      passwordCredentials: this.deps.passwordCredentials,
      emailCredentials: this.deps.emailCredentials,
      encryptMfaSecret: this.deps.encryptMfaSecret,
      decryptMfaSecret: this.deps.decryptMfaSecret,
    });

    this.mfaService = this.deps.mfa || new MfaManager({
      ...(this.config.mfa || {}),
      twoFactor: this.deps.twoFactor || new TwoFactor(this.config.mfa?.totp || {}),
      hasher: this.hasher,
      issuer: this.config.mfa?.issuer || this.config.appName || 'RawNode',
      recoveryCodeCount: this.config.mfa?.recoveryCodeCount || 8,
      factors: this._identityPlatform.factors,
      challenges: this._identityPlatform.challenges,
      trustedDevices: this._identityPlatform.trustedDevices,
      audit: this.auditService,
      metrics: this.metricsService,
      store: this.deps.mfaStore || this.config.mfa?.storeInstance,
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
        fallbackToPayload: guardConfig.fallbackToPayload ?? auth.profile.jwtPayloadFallback,
        maxHeaderBytes: guardConfig.maxHeaderBytes || auth.profile.limits.maxHeaderBytes,
        maxTokenBytes: guardConfig.maxTokenBytes || auth.profile.limits.maxTokenBytes,
        credentialConflict: guardConfig.credentialConflict || auth.profile.credentialConflictPolicy,
        appKey: auth._dep('appKey') || process.env.APP_KEY,
        jwt: () => auth._dep('jwt') || auth.identity()?.jwtRuntime,
        cache: auth._dep('cache'),
        credentialBroker: auth.identity()?.credentials,
        identity: auth.identity(),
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
  identity() { return this._identityPlatform; }
  keys() { return this._identityPlatform.keys; }
  devices() { return this._identityPlatform.devices; }
  sessions() { return this._identityPlatform.sessions; }
  passkeys() { return this._identityPlatform.passkeys; }
  passwords() { return this._identityPlatform.passwords; }
  emailVerification() { return this._identityPlatform.emailVerification; }
  challenges() { return this._identityPlatform.challenges; }
  federation() { return this._identityPlatform.federation; }
  impersonation() { return this._identityPlatform.impersonation; }
  tracer() { return this._identityPlatform.tracer; }

  getDefaultDriver() { return this.config?.defaults?.guard || 'web'; }
  getDefaultProvider() { return this.config?.defaults?.provider || 'users'; }

  /** Laravel-like fluent entrypoints. */
  for(context = {}) { return new AuthContextFacade(this, context); }
  via(context = {}, guard = null) { return new AuthContextFacade(this, context).via(guard); }
  attempting(credentials = {}) { return new AuthAttemptBuilder(this, credentials); }
  tokensFor(user) { return new AuthTokenBuilder(this, user); }
  sessionsFor(user) { return new AuthSessionBuilder(this, user); }
  challenge(type = 'step-up') { return new AuthChallengeBuilder(this, type); }

  /**
   * Resolve the canonical request-scoped AuthRequestContext.
   */
  context(input = {}, options = {}) {
    this._assertOpen();
    if (isAuthRequestContext(input)) return input;
    const normalized = normalizeContext(input);
    const direct = input?.authContext || normalized.req?.authContext || normalized.req?.auth_context || null;
    if (isAuthRequestContext(direct)) {
      direct.attach(normalized.req, normalized.res);
      return direct;
    }

    const resolver = this.deps?.contextResolver;
    if (typeof resolver === 'function' && options.resolve !== false) {
      try {
        const resolved = resolver(normalized, options);
        if (isAuthRequestContext(resolved)) {
          resolved.attach(normalized.req, normalized.res);
          return resolved;
        }
      } catch (error) {
        if (options.silent !== true && this.profile.strictRequestIsolation) throw error;
      }
    }

    if (options.create === false) return null;
    if (!normalized.req && !normalized.session && options.force !== true) return null;

    return new AuthRequestContext(this, normalized, {
      profile: options.profile || this.profile,
      guard: options.guard || normalized.guard || normalized.guardName,
      tenantId: normalized.tenantId,
      teamId: normalized.teamId,
      maxGuards: options.maxGuards,
      resolutionTimeoutMs: options.resolutionTimeoutMs,
    });
  }

  currentContext(input = {}) { return this.context(input, { create: false, silent: true }); }

  guard(name = null, context = {}) {
    const requestContext = this.context(context, { create: true, guard: name });
    if (requestContext) return requestContext.guard(name);
    const guardName = name || this.getDefaultDriver();
    const guard = this.resolve(guardName, normalizeContext(context));
    if (typeof guard?.setGate === 'function') guard.setGate(this.accessGate);
    return guard;
  }

  shouldUse(name, context = {}) {
    const requestContext = this.context(context, { create: true, guard: name });
    if (requestContext) requestContext.shouldUse(name);
    return this;
  }

  async user(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    return requestContext ? requestContext.user(guardName) : this.guard(guardName, context).user();
  }
  async currentUser(context = {}, guardName = null) { return this.user(context, guardName); }
  async getUser(context = {}, guardName = null) { return this.user(context, guardName); }
  hasUser(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: false, silent: true });
    return requestContext ? requestContext.hasUser(guardName) : false;
  }
  async id(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    return requestContext ? requestContext.id(guardName) : this.guard(guardName, context).id();
  }
  async check(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    return requestContext ? requestContext.check(guardName) : this.guard(guardName, context).check();
  }
  async guest(context = {}, guardName = null) { return !(await this.check(context, guardName)); }

  async principal(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    if (requestContext?.principal) return await requestContext.principal(guardName);
    const ctx = normalizeContext(context);
    const guard = this.guard(guardName, ctx);
    return await this._identityPlatform.principalFromGuard(guard, ctx, { guard: guardName || this.getDefaultDriver() });
  }

  async result(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    if (requestContext?.result) return await requestContext.result(guardName);
    const ctx = normalizeContext(context);
    const guard = this.guard(guardName, ctx);
    return await this._identityPlatform.resultFromGuard(guard, ctx, { guard: guardName || this.getDefaultDriver() });
  }

  async assurance(context = {}, guardName = null) {
    const principal = await this.principal(context, guardName);
    return principal?.assurance || Object.freeze({ level: 0, name: 'anonymous' });
  }

  async viaRemember(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    if (requestContext) {
      await requestContext.user(guardName);
      return requestContext.viaRemember(guardName);
    }
    const guard = this.guard(guardName, context);
    await guard.user();
    return typeof guard.viaRemember === 'function' ? !!guard.viaRemember() : false;
  }

  async can(context = {}, ability, ...args) {
    const explicit = await explicitActor(context);
    if (explicit.provided) return this.accessGate.allows(ability, explicit.user, ...args);
    const requestContext = this.context(context, { create: true });
    return requestContext ? requestContext.can(ability, ...args) : this.guard(null, context).can(ability, ...args);
  }

  async authorize(context = {}, ability, ...args) {
    const explicit = await explicitActor(context);
    if (explicit.provided) return this.accessGate.authorize(ability, explicit.user, ...args);
    const requestContext = this.context(context, { create: true });
    return requestContext ? requestContext.authorize(ability, ...args) : this.guard(null, context).authorize(ability, ...args);
  }

  async snapshot(context = {}, options = {}) {
    const requestContext = this.context(context, { create: true, guard: options.guard });
    if (requestContext) return requestContext.snapshot(options);
    const user = await this.user(context, options.guard);
    const principal = await this.principal(context, options.guard);
    const result = await this.result(context, options.guard);
    return Object.freeze({
      guard: options.guard || this.getDefaultDriver(),
      check: !!user,
      guest: !user,
      id: authId(user),
      user: safeUser(user, options.user || {}),
      viaRemember: await this.viaRemember(context, options.guard),
      principal: principal?.toJSON?.(options.principal || {}) || null,
      result: result?.toJSON?.({ principal: options.principal || {} }) || null,
      assurance: principal?.assurance || { level: 0, name: 'anonymous' },
      profile: this.profile.name,
    });
  }

  /** Structured, non-throwing password authentication. */
  async authenticateCredentials(context = {}, credentials = {}, options = {}) {
    const ctx = normalizeContext(context);
    const guardName = options.guard || this.getDefaultDriver();
    const requestContext = this.context(ctx, { create: true, guard: guardName });
    const guard = requestContext ? requestContext.guard(guardName) : this.guard(guardName, ctx);
    const provider = guard.provider || this.getProvider(options.provider);
    const key = options.throttleKey || loginThrottleKey(ctx.req, credentials);

    const admission = options.throttle === false
      ? { allowed: true, count: 0, remaining: this.rateLimiter.maxAttempts, retryAfterMs: 0 }
      : await this.rateLimiter.consume(key, { cost: 1, maximum: options.maxAttempts });
    if (!admission.allowed) {
      this.metricsService.inc('login_rate_limited_total', { guard: guardName });
      return AuthenticationResult.failure(AuthenticationStatus.RATE_LIMITED, {
        guard: guardName,
        retryAfterMs: admission.retryAfterMs,
        metadata: { remaining: admission.remaining, maximum: admission.maximum },
      });
    }

    await this.auditService.attempting({ guard: guardName, req: ctx.req, reason: 'credentials' });
    const result = await this._identityPlatform.authenticatePassword(provider, credentials, {
      ...ctx,
      guard: guardName,
      timeoutMs: options.timeoutMs ?? this.config.pipeline?.deadlineMs ?? this.config.context?.resolutionTimeoutMs,
    }, {
      guard: guardName,
      condition: options.condition,
      validateOnly: options.validateOnly === true,
    });

    if (result.authenticated) {
      if (options.throttle !== false) await this.rateLimiter.clear(key);
      if (options.login !== false) {
        if (typeof guard.login === 'function') {
          await guard.login(result.user, options.remember === true, {
            principal: result.principal,
            result,
            mechanism: 'password',
            methods: result.principal?.methods || ['password'],
            assurance: result.principal?.assurance,
            deviceId: options.deviceId,
          });
        } else if (typeof guard.setUser === 'function') {
          await guard.setUser(result.user);
        }
      }
      if (requestContext) await requestContext.setAuthentication(result, guardName, { guard, setGuardUser: false });
      await this.auditService.loginSucceeded({ user: result.user, guard: guardName, req: ctx.req, decisionId: result.decisionId });
      this.metricsService.inc('login_succeeded_total', { guard: guardName });
      return result;
    }

    this.metricsService.inc('login_failed_total', { guard: guardName, outcome: result.status });
    return result;
  }

  async validate(context = {}, credentials = {}, guardName = null) {
    const result = await this.authenticateCredentials(context, credentials, {
      guard: guardName,
      validateOnly: true,
      login: false,
      throttle: false,
    });
    return result.authenticated;
  }

  async once(context = {}, credentials = {}, guardName = null) {
    const result = await this.authenticateCredentials(context, credentials, {
      guard: guardName,
      login: false,
      throttle: false,
    });
    if (!result.authenticated) return false;
    const requestContext = this.context(context, { create: true, guard: guardName });
    const guard = requestContext ? requestContext.guard(guardName) : this.guard(guardName, context);
    if (typeof guard.setUser === 'function') await guard.setUser(result.user);
    if (requestContext) await requestContext.setAuthentication(result, guardName, { guard, setGuardUser: false });
    return true;
  }

  async attemptWhen(context = {}, credentials = {}, condition = null, options = {}) {
    const result = await this.authenticateCredentials(context, credentials, { ...options, condition });
    if (!result.authenticated) {
      if (result.status === AuthenticationStatus.RATE_LIMITED) throw tooManyFromResult(result);
      if (result.challengeRequired) return false;
      throw invalidFromResult(result);
    }
    return true;
  }

  async attempt(context = {}, credentials = {}, options = {}) {
    const result = await this.authenticateCredentials(context, credentials, options);
    if (result.authenticated) return result.user;
    if (result.status === AuthenticationStatus.RATE_LIMITED) throw tooManyFromResult(result);
    if (result.status === AuthenticationStatus.MFA_REQUIRED || result.status === AuthenticationStatus.STEP_UP_REQUIRED) {
      throw new MfaRequiredException(result.message, {
        guard: result.guard,
        reason: result.reason,
        challengeId: result.challenge?.id || result.challenge?.challengeId || null,
        details: { status: result.status, decisionId: result.decisionId },
      });
    }
    throw invalidFromResult(result);
  }

  async login(context = {}, user, { guard = null, remember = false, ...options } = {}) {
    const guardName = guard || this.getDefaultDriver();
    const requestContext = this.context(context, { create: true, guard: guardName });
    const guardInstance = requestContext ? requestContext.guard(guardName) : this.guard(guardName, context);
    if (typeof guardInstance.login !== 'function') throw new AuthConfigurationException(`Guard [${guardName}] does not support login().`, { guard: guardName });
    const principal = options.principal instanceof AuthPrincipal
      ? options.principal
      : this._identityPlatform.principalFromUser(user, {
          guard: guardName,
          mechanism: options.mechanism || 'manual',
          methods: options.methods || [options.mechanism || 'manual'],
          assurance: options.assurance || 'single-factor',
          tenantId: normalizeContext(context).tenantId,
          teamId: normalizeContext(context).teamId,
        });
    const result = options.result instanceof AuthenticationResult
      ? options.result
      : AuthenticationResult.authenticated(principal, { guard: guardName, mechanism: principal.mechanism });
    await guardInstance.login(user, remember, { ...options, principal, result });
    if (requestContext) await requestContext.setAuthentication(result, guardName, { guard: guardInstance, setGuardUser: false });
    await this.auditService.loginSucceeded({ user, guard: guardName, req: normalizeContext(context).req });
    return guardInstance;
  }

  async logout(context = {}, guard = null) {
    const guardName = guard || this.getDefaultDriver();
    const requestContext = this.context(context, { create: true, guard: guardName });
    const guardInstance = requestContext ? requestContext.guard(guardName) : this.guard(guardName, context);
    const user = await guardInstance.user().catch(() => null);
    if (typeof guardInstance.logout === 'function') await guardInstance.logout();
    if (requestContext) requestContext.forget(guardName);
    await this.auditService.logout({ user, guard: guardName, req: normalizeContext(context).req });
    return this;
  }

  async loginUsingId(id, context = {}, remember = false, guardName = null) {
    const guard = this.guard(guardName, context);
    const provider = guard.provider || this.getProvider();
    const user = await provider.retrieveById(id, normalizeContext(context));
    if (!user) return false;
    await this.login(context, user, { guard: guardName, remember });
    return user;
  }

  async logoutCurrentDevice(context = {}, guardName = null) { return await this.logout(context, guardName); }

  async logoutOtherDevices(context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    const guard = requestContext ? requestContext.guard(guardName) : this.guard(guardName, context);
    const user = requestContext ? await requestContext.user(guardName) : await guard.user();
    if (!user) return false;
    if (typeof guard.logoutOtherDevices === 'function') await guard.logoutOtherDevices(user);
    else {
      const sessionId = normalizeContext(context).session?.id || normalizeContext(context).session?.sessionId || null;
      await this._identityPlatform.sessions.revokeOther(user, sessionId, { reason: 'logout_other_devices' });
      await this.rememberRepo.revokeForUser(user, 'logout_other_devices');
      await this.tokenRepo.revokeForUser(user, 'logout_other_devices');
    }
    return true;
  }

  async setUser(user, context = {}, guardName = null) {
    const requestContext = this.context(context, { create: true, guard: guardName });
    if (requestContext) {
      await requestContext.setUser(user, guardName);
      return this;
    }
    await this.guard(guardName, context).setUser(user);
    return this;
  }

  async onceUsingId(id, context = {}, guardName = null) {
    const guard = this.guard(guardName, context);
    const provider = guard.provider || this.getProvider();
    const user = await provider.retrieveById(id, normalizeContext(context));
    if (!user) return null;
    await this.setUser(user, context, guardName);
    return user;
  }

  async actingAs(user, callback, context = {}, guardName = null) {
    if (typeof callback !== 'function') throw new TypeError('AuthManager.actingAs() requires a callback.');
    const requestContext = this.context(context, { create: true, force: true, guard: guardName });
    const previous = requestContext ? await requestContext.user(guardName).catch(() => null) : null;
    if (requestContext) await requestContext.setUser(user, guardName);
    try { return await callback(user, requestContext); }
    finally { if (requestContext) await requestContext.setUser(previous, guardName); }
  }

  async createToken(user, options = {}) { return this.tokenRepo.create(user, options); }
  async createRefreshToken(user, options = {}) { return this.tokenRepo.createRefreshToken(user, options); }
  async rotateRefreshToken(token, options = {}) { return this.tokenRepo.rotateRefreshToken(token, options); }

  extend(driver, creator) { this.customGuardCreators[String(driver)] = creator; return this; }
  provider(driver, creator) { this.customProviderCreators[String(driver)] = creator; return this; }

  /** Resolve an uncached guard. Request-level caching belongs to AuthRequestContext. */
  resolve(name, context = {}) {
    const cfg = this.config?.guards?.[name];
    if (!cfg) throw new AuthConfigurationException(`Auth guard [${name}] is not defined.`, { guard: name });
    const driver = cfg.driver;
    if (this.customGuardCreators[driver]) {
      const wantsProvider = driver !== 'jwt' || cfg.lookupUser === true || cfg.lookup === true;
      const provider = wantsProvider ? this.getProvider(cfg.provider || this.getDefaultProvider()) : null;
      const guard = this.customGuardCreators[driver](name, cfg, provider, context, this);
      if (typeof guard?.setGate === 'function') guard.setGate(this.accessGate);
      return guard;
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
    const guard = new SessionGuard(name, provider, session, {
      ...cfg,
      clearInvalidSessionIdentity: cfg.clearInvalidSessionIdentity ?? this.profile.clearInvalidSessionIdentity,
      req: context.req || context.request,
      res: context.res || context.response,
      rememberRepository: cfg.remember === false ? null : this.rememberRepo,
      identity: this._identityPlatform,
      sessions: this._identityPlatform.sessions,
    });
    guard.setGate(this.accessGate);
    return guard;
  }

  createTokenGuard(name, cfg, context) {
    const provider = this.getProvider(cfg.provider || this.getDefaultProvider());
    const req = context.request || context.req;
    if (!req) throw new AuthConfigurationException(`TokenGuard [${name}] requires a request.`, { guard: name });
    const guard = new TokenGuard(name, provider, req, {
      ...cfg,
      requiredAbilities: cfg.requiredAbilities || [],
      allowQueryToken: cfg.allowQueryToken === true && !this.profile.rejectQueryCredentials,
      credentialConflict: cfg.credentialConflict || this.profile.credentialConflictPolicy,
      maxHeaderBytes: cfg.maxHeaderBytes || this.profile.limits.maxHeaderBytes,
      maxTokenBytes: cfg.maxTokenBytes || this.profile.limits.maxTokenBytes,
      tokenRepository: cfg.repository === false ? null : this.tokenRepo,
      credentialBroker: this._identityPlatform.credentials,
      identity: this._identityPlatform,
    });
    guard.setGate(this.accessGate);
    return guard;
  }

  createUserProvider(name) {
    const cfg = this.config?.providers?.[name];
    if (!cfg) throw new AuthConfigurationException(`Auth provider [${name}] is not defined.`);
    const driver = cfg.driver;
    if (this.customProviderCreators[driver]) return this.customProviderCreators[driver](cfg, this.hasher, this.deps, this);
    if (driver === 'memory') return new MemoryUserProvider(this.hasher, cfg.users || [], cfg);
    if (driver === 'mongo' || driver === 'database') {
      const dbResolver = this._dbResolver();
      if (!dbResolver()) throw new AuthConfigurationException(`Mongo provider [${name}] requires deps.db.`);
      return new MongoUserProvider(dbResolver, this.hasher, cfg);
    }
    throw new AuthConfigurationException(`Auth provider driver [${driver}] is not supported.`);
  }

  forTenant(tenantId) {
    const key = String(tenantId || 'default');
    if (this._tenantManagers.has(key)) {
      const current = this._tenantManagers.get(key);
      this._tenantManagers.delete(key);
      this._tenantManagers.set(key, current);
      return current;
    }
    const maximum = Number(this.config.tenancy?.maxManagers || this.profile.limits.maxTenantManagers || 1_000);
    if (this._tenantManagers.size >= maximum) {
      const oldestKey = this._tenantManagers.keys().next().value;
      const oldest = this._tenantManagers.get(oldestKey);
      this._tenantManagers.delete(oldestKey);
      void oldest?.close?.({ reason: 'tenant_manager_evicted' }).catch?.(() => {});
    }
    const tenantCfg = mergeTenantConfig(this.config, key);
    const {
      tokens: _sharedTokens,
      remember: _sharedRemember,
      limiter: _sharedLimiter,
      limiterStore: _sharedLimiterStore,
      identity: _sharedIdentity,
      mfa: _sharedMfa,
      ownership: _parentOwnership,
      ...tenantDependencies
    } = this.deps;
    const scoped = new AuthManager(tenantCfg, {
      ...tenantDependencies,
      hasher: this.hasher,
      gate: this.accessGate,
      metrics: this.metricsService,
      audit: this.auditService,
      ownership: {
        hasher: false,
        gate: false,
        metrics: false,
        audit: false,
        tokens: true,
        remember: true,
        limiter: true,
        identity: true,
        mfa: true,
      },
    });
    this._tenantManagers.set(key, scoped);
    return scoped;
  }

  async resolveTenant(context = {}) {
    if (typeof this.tenantResolver !== 'function') return null;
    return this.tenantResolver(normalizeContext(context));
  }

  async warmup(options = {}) {
    await this._identityPlatform.warmup(options);
    return this;
  }

  async health() {
    const diagnostics = this.diagnose();
    const identity = await this._identityPlatform.health.readiness();
    const limiter = await this.rateLimiter.health();
    const mfa = await this.mfaService.health?.();
    return {
      ok: diagnostics.errors.length === 0 && identity.ok && limiter.ok !== false,
      live: !this._closed,
      ready: this._identityPlatform.state === 'ready' && identity.ok,
      profile: this.profile.name,
      configurationFingerprint: this.configuration.fingerprint,
      context: {
        enabled: this.config.context?.enabled !== false,
        global: this.config.context?.global !== false,
        eager: this.config.context?.eager || this.profile.eagerResolution,
      },
      defaultGuard: this.getDefaultDriver(),
      defaultProvider: this.getDefaultProvider(),
      guards: Object.keys(this.config.guards || {}),
      providers: Object.keys(this.config.providers || {}),
      metrics: this.metricsService.snapshot(),
      audit: this.auditService.health?.(),
      limiter,
      mfa,
      identity,
      diagnostics,
    };
  }

  diagnose() {
    const report = this.configuration.diagnose({ production: this.configuration.environment === 'production' });
    const errors = report.errors.map((entry) => entry.message || String(entry));
    const warnings = report.warnings.map((entry) => entry.message || String(entry));
    for (const [name, guard] of Object.entries(this.config.guards || {})) {
      if (!guard.driver) errors.push(`Guard [${name}] is missing driver.`);
      if (guard.provider && !this.config.providers?.[guard.provider]) errors.push(`Guard [${name}] references missing provider [${guard.provider}].`);
      if (this.configuration.environment === 'production' && guard.driver === 'jwt' && (!guard.issuer && !guard.verify?.issuer)) warnings.push(`JWT guard [${name}] should set issuer in production.`);
      if (this.configuration.environment === 'production' && guard.driver === 'jwt' && (!guard.audience && !guard.verify?.audience)) warnings.push(`JWT guard [${name}] should set audience in production.`);
      if (this.configuration.environment === 'production' && guard.queryKey && guard.allowQueryToken === true) warnings.push(`Guard [${name}] accepts tokens in query strings in production.`);
    }
    for (const [name, provider] of Object.entries(this.config.providers || {})) {
      if (this.configuration.environment === 'production' && provider.driver === 'memory' && provider.allowInProduction !== true) warnings.push(`Provider [${name}] uses memory storage in production.`);
    }
    return { errors, warnings, fingerprint: report.fingerprint, profile: report.profile };
  }

  async close(options = {}) {
    if (this._closePromise) return await this._closePromise;
    if (this._closed) return { ok: true, closed: true };
    this._closePromise = (async () => {
      const errors = [];
      for (const manager of this._tenantManagers.values()) {
        try { await manager.close(options); } catch (error) { errors.push(safeCloseError('tenant', error)); }
      }
      this._tenantManagers.clear();
      const services = [
        ['mfa', this.mfaService],
        ['identity', this._identityPlatform],
        ['tokens', this.tokenRepo],
        ['remember', this.rememberRepo],
        ['limiter', this.rateLimiter],
        ['audit', this.auditService],
        ['metrics', this.metricsService],
      ];
      for (const [name, service] of services) {
        if (this.ownership[name] === false) continue;
        try { await service?.close?.(options); } catch (error) { errors.push(safeCloseError(name, error)); }
      }
      for (const provider of this._providerCache.values()) {
        try { await provider?.close?.(options); } catch (error) { errors.push(safeCloseError('provider', error)); }
      }
      this._providerCache.clear();
      this._closed = true;
      return { ok: errors.length === 0, closed: true, errors };
    })().finally(() => { this._closePromise = null; });
    return await this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }

  _assertOpen() {
    if (this._closed) throw Object.assign(new Error('AuthManager is closed.'), { code: 'AUTH_MANAGER_CLOSED', status: 503 });
  }

  _dep(key) {
    const value = this.deps?.[key];
    return typeof value === 'function' && key !== 'db' && key !== 'contextResolver' && key !== 'tenantResolver'
      ? value()
      : value;
  }

  _dbResolver() {
    if (typeof this.deps.db === 'function') return this.deps.db;
    return () => this.deps.db || null;
  }
}

export function normalizeAuthContext(context = {}) {
  if (isAuthRequestContext(context)) return context.transportContext();
  const source = context && typeof context === 'object' ? context : {};
  const req = source.req || source.request || (source.raw && source.headers ? source : null);
  return {
    ...source,
    req: source.req || source.request || req || null,
    request: source.request || source.req || req || null,
    res: source.res || source.response || null,
    response: source.response || source.res || null,
    session: source.session || req?.session || null,
    signal: source.signal || req?.signal || null,
    tenantId: source.tenantId ?? source.tenant_id ?? req?.tenantId ?? req?.tenant_id ?? req?.tenant?.id ?? null,
    teamId: source.teamId ?? source.team_id ?? req?.teamId ?? req?.team_id ?? req?.team?.id ?? null,
  };
}

function normalizeContext(context = {}) { return normalizeAuthContext(context); }

async function explicitActor(context) {
  if (!context || typeof context !== 'object') return { provided: false, user: null };
  if (!Object.prototype.hasOwnProperty.call(context, 'user') && !Object.prototype.hasOwnProperty.call(context, 'actor')) return { provided: false, user: null };
  const value = Object.prototype.hasOwnProperty.call(context, 'user') ? context.user : context.actor;
  return { provided: true, user: typeof value === 'function' ? await value() : await value };
}

function loginThrottleKey(ctx, credentials) {
  const login = credentials?.email || credentials?.username || credentials?.login || 'unknown';
  const tenant = ctx?.tenantId ?? ctx?.tenant_id ?? ctx?.req?.tenantId ?? ctx?.req?.tenant_id ?? ctx?.req?.tenant?.id ?? 'global';
  return `${String(tenant)}:${ipOf(ctx?.req) || '0.0.0.0'}:${String(login).normalize('NFKC').trim().toLowerCase()}`;
}

function mergeTenantConfig(config, tenantId) {
  const tenant = config.tenants?.[tenantId] || {};
  return {
    ...config,
    ...tenant,
    defaults: { ...(config.defaults || {}), ...(tenant.defaults || {}) },
    guards: { ...(config.guards || {}), ...(tenant.guards || {}) },
    providers: { ...(config.providers || {}), ...(tenant.providers || {}) },
    context: { ...(config.context || {}), ...(tenant.context || {}) },
    tenancy: { ...(config.tenancy || {}), ...(tenant.tenancy || {}), currentTenant: tenantId },
  };
}

function tooManyFromResult(result) {
  return new TooManyAttemptsException(result.message, {
    guard: result.guard,
    retryAfter: Math.ceil(Number(result.retryAfterMs || 0) / 1_000),
    details: { status: result.status, decisionId: result.decisionId },
  });
}

function invalidFromResult(result) {
  return new InvalidCredentialsException('Invalid credentials.', {
    guard: result.guard,
    reason: 'invalid_credentials',
    details: { status: result.status, decisionId: result.decisionId },
  });
}

function safeCloseError(service, error) { return { service, code: error?.code || null, message: error?.message || String(error) }; }

export function createAuth(config, deps) { return new AuthManager(config, deps); }
export { safeUser, authId };
