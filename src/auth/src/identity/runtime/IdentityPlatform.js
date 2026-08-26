'use strict';

import { AuthConfiguration } from '../../configuration/AuthConfiguration.js';
import { CredentialBroker } from '../credentials/CredentialBroker.js';
import { AssuranceManager } from '../assurance/AssuranceManager.js';
import { AccountEligibilityPolicy } from '../account/AccountEligibilityPolicy.js';
import { AuthSecurityBridge } from '../security/AuthSecurityBridge.js';
import { AuthKeyCoordinator } from '../keys/AuthKeyCoordinator.js';
import { MemoryAtomicStore } from '../stores/MemoryAtomicStore.js';
import { RedisAtomicStore } from '../stores/RedisAtomicStore.js';
import { PasswordAuthenticator } from '../passwords/PasswordAuthenticator.js';
import { PasswordBroker } from '../passwords/PasswordBroker.js';
import { EmailVerificationBroker } from '../email/EmailVerificationBroker.js';
import { IdentitySessionManager } from '../sessions/IdentitySessionManager.js';
import { DeviceRegistry } from '../devices/DeviceRegistry.js';
import { MfaFactorRegistry } from '../mfa/MfaFactorRegistry.js';
import { TrustedDeviceManager } from '../mfa/TrustedDeviceManager.js';
import { AuthChallengeManager } from '../challenges/AuthChallengeManager.js';
import { PasskeyManager } from '../passkeys/PasskeyManager.js';
import { FederationProviderRegistry } from '../federation/FederationProviderRegistry.js';
import { ImpersonationManager } from '../impersonation/ImpersonationManager.js';
import { AccessGateAdapter } from '../authorization/AccessGateAdapter.js';
import { AuthTracer } from '../observability/AuthTracer.js';
import { AuthFlightRecorder } from '../observability/AuthFlightRecorder.js';
import { IdentityHealth } from '../observability/IdentityHealth.js';
import { AuthPrincipal } from '../principal/AuthPrincipal.js';
import { AuthenticationResult } from '../results/AuthenticationResult.js';
import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { deepFreeze, safeResolve } from '../support.js';

export class IdentityPlatform {
  constructor(options = {}) {
    this.app = options.app || null;
    this.auth = options.auth || null;
    this.configuration = options.configuration instanceof AuthConfiguration
      ? options.configuration
      : new AuthConfiguration(options.configuration || options.config || this.auth?.config || {});
    this.profile = this.configuration.profile;
    this.deps = options.dependencies || options.deps || {};
    this.events = options.events || this.deps.events || safeResolve(this.app, 'events');
    this.logger = options.logger || this.deps.logger || safeResolve(this.app, 'logger') || console;
    this.hasher = options.hasher || this.deps.hasher || this.auth?.hasher;
    if (!this.hasher) throw new TypeError('IdentityPlatform requires a hash service.');
    this.database = options.database || options.db || this.deps.db || safeResolve(this.app, 'db') || safeResolve(this.app, 'database') || null;
    this.redis = options.redis || this.deps.redis || safeResolve(this.app, 'redis') || null;
    this.cache = options.cache || this.deps.cache || safeResolve(this.app, 'cache') || null;
    this.securityRuntime = options.security || this.deps.security || safeResolve(this.app, 'security') || null;
    this.accessRuntime = options.access || this.deps.access || safeResolve(this.app, 'access') || null;
    this.sessionRuntime = options.session || this.deps.session || safeResolve(this.app, 'session.manager') || safeResolve(this.app, 'session') || null;
    this.jwtRuntime = options.jwt || this.deps.jwt || safeResolve(this.app, 'jwt.runtime') || safeResolve(this.app, 'jwt') || null;
    this.metrics = options.metrics || this.auth?.metrics?.() || this.deps.metrics || null;
    this.audit = options.audit || this.auth?.audit?.() || this.deps.audit || null;
    this.ownership = Object.freeze({
      tracer: !options.tracer,
      flightRecorder: !options.flightRecorder,
      atomic: !options.atomicStore,
      keys: !options.keys,
      credentials: !options.credentials,
      assurance: !options.assurance,
      accountPolicy: !options.accountPolicy,
      security: !options.securityBridge,
      sessions: !options.sessions,
      devices: !options.devices,
      challenges: !options.challenges,
      factors: !options.factors,
      trustedDevices: !options.trustedDevices,
      passwordAuthenticator: !options.passwordAuthenticator,
      passwords: !options.passwords,
      emailVerification: !options.emailVerification,
      passkeys: !options.passkeys,
      federation: !options.federation,
      access: !options.accessAdapter,
      impersonation: !options.impersonation,
      health: !options.health,
      ...(options.ownership || {}),
    });

    this.tracer = options.tracer || new AuthTracer({ ...(this.configuration.get('tracing') || {}), events: this.events });
    this.flightRecorder = options.flightRecorder || new AuthFlightRecorder(this.configuration.get('diagnostics.flightRecorder', {}));
    this.atomic = options.atomicStore || createAtomicStore({ configuration: this.configuration, redis: this.redis });
    this.keys = options.keys || new AuthKeyCoordinator({ ...(this.configuration.get('keys') || {}), masterKey: this.configuration.get('keys.masterKey'), events: this.events });
    this.credentials = options.credentials || new CredentialBroker({ ...(this.configuration.get('credentials') || {}), maxSources: this.profile.limits.maxCredentialSources });
    this.assuranceManager = options.assurance || new AssuranceManager(this.configuration.get('mfa.assurance', {}));
    this.accountPolicy = options.accountPolicy || new AccountEligibilityPolicy({ ...(this.configuration.get('providers.users') || {}), ...(this.configuration.get('passwords') || {}) });
    this.security = options.securityBridge || new AuthSecurityBridge({ security: this.securityRuntime, failClosed: this.profile.failClosedRisk, events: this.events, audit: this.audit, metrics: this.metrics });
    this.sessions = options.sessions || new IdentitySessionManager({ manager: this.sessionRuntime, registry: safeResolve(this.app, 'session.registry'), revocation: safeResolve(this.app, 'session.revocation'), events: this.events, audit: this.audit });
    this.devices = options.devices || new DeviceRegistry({ ...(this.configuration.get('devices') || {}), db: () => this.database, audit: this.audit });
    this.challenges = options.challenges || new AuthChallengeManager({ hasher: this.hasher, atomicStore: this.atomic, audit: this.audit, metrics: this.metrics, ttl: this.configuration.get('mfa.challengeTtl', '10m') });
    this.factors = options.factors || new MfaFactorRegistry({ ...(this.configuration.get('mfa') || {}), db: () => this.database, encrypt: options.encryptMfaSecret, decrypt: options.decryptMfaSecret });
    this.trustedDevices = options.trustedDevices || new TrustedDeviceManager({ ...(this.configuration.get('devices.trust') || {}), devices: this.devices, challenges: this.challenges, audit: this.audit, hasher: this.hasher });
    this.passwordAuthenticator = options.passwordAuthenticator || new PasswordAuthenticator({ hasher: this.hasher, eligibility: this.accountPolicy, security: this.security, assurance: this.assuranceManager, metrics: this.metrics, audit: this.audit, tracer: this.tracer, rehashOnLogin: this.configuration.get('pipeline.rehashOnLogin', true), dummyHash: this.configuration.get('pipeline.dummyHash') });
    this.passwords = options.passwords || new PasswordBroker({ ...(this.configuration.get('passwords.reset') || {}), hasher: this.hasher, credentials: options.passwordCredentials, sessions: this.sessions, tokens: this.auth?.tokens?.(), remember: this.auth?.remember?.(), audit: this.audit });
    this.emailVerification = options.emailVerification || new EmailVerificationBroker({ ...(this.configuration.get('emailVerification') || {}), hasher: this.hasher, credentials: options.emailCredentials, audit: this.audit });
    this.passkeys = options.passkeys || new PasskeyManager({ ...(this.configuration.get('passkeys') || {}), hasher: this.hasher, atomicStore: this.atomic, db: () => this.database, audit: this.audit, metrics: this.metrics, providerResolver: async (name) => this.auth?.getProvider?.(name || this.auth?.getDefaultProvider?.()) });
    this.federation = options.federation || new FederationProviderRegistry(this.configuration.get('federation', {}));
    this.access = options.accessAdapter || new AccessGateAdapter({ gate: this.auth?.gate?.(), access: this.accessRuntime, events: this.events, audit: this.audit });
    this.impersonation = options.impersonation || new ImpersonationManager({ ...(this.configuration.get('impersonation') || {}), gate: this.access, audit: this.audit });
    this.health = options.health || new IdentityHealth({ platform: this, configuration: this.configuration, dependencies: {
      hash: this.hasher, jwt: this.jwtRuntime, session: this.sessionRuntime, access: this.accessRuntime,
      security: this.securityRuntime, database: this.database, redis: this.redis, atomic: this.atomic,
      devices: this.devices, factors: this.factors, passkeys: this.passkeys,
    } });
    this.state = 'created';
    this.startedAt = null;
    this.closedAt = null;
    this._startPromise = null;
    this._closePromise = null;
  }

  start(options = {}) {
    if (this.state === 'ready') return Promise.resolve(this);
    if (this._startPromise) return this._startPromise;
    if (this.state === 'closed') return Promise.reject(Object.assign(new Error('IdentityPlatform is closed.'), { code: 'AUTH_IDENTITY_CLOSED' }));
    this.state = 'starting';
    this._startPromise = (async () => {
      const diagnostics = this.configuration.diagnose({ production: this.configuration.environment === 'production' });
      if (!diagnostics.ok && this.configuration.get('diagnostics.failFast', false)) throw Object.assign(new Error('RawNode Identity configuration failed validation.'), { code: 'AUTH_IDENTITY_CONFIG_INVALID', diagnostics });
      if (this.profile.requirePurposeSeparatedKeys) {
        const strictKeys = this.configuration.environment === 'production' || this.profile.name === 'strict';
        const keyStatus = this.keys.validate({ production: strictKeys });
        if (!keyStatus.ok) this.keys.assertReady({ production: true });
        if (keyStatus.warnings?.length) {
          this.flightRecorder.record('identity:keys:warning', { warnings: keyStatus.warnings }, { severity: 'warning' });
          try { this.logger?.warn?.('[auth:identity] key configuration warnings', keyStatus.warnings); } catch {}
        }
      }
      await this.passwordAuthenticator.warmup?.();
      if (options.freeze !== false && ['production', 'strict'].includes(this.profile.name)) this.federation.freeze();
      this.startedAt = Date.now();
      this.state = 'ready';
      this.flightRecorder.record('identity:started', { profile: this.profile.name, fingerprint: this.configuration.fingerprint });
      await emit(this.events, 'auth:identity:started', { profile: this.profile.name, fingerprint: this.configuration.fingerprint });
      return this;
    })().catch((error) => { this.state = 'failed'; throw error; }).finally(() => { this._startPromise = null; });
    return this._startPromise;
  }

  warmup(options = {}) { return this.start(options); }

  async authenticatePassword(provider, credentials, context = {}, options = {}) {
    const span = this.tracer.start('auth.password.authenticate', context, { guard: options.guard || null });
    try {
      const result = await this.passwordAuthenticator.authenticate({ provider, credentials, context, ...options });
      this.flightRecorder.record('password:authentication', { status: result.status, guard: result.guard, decisionId: result.decisionId });
      span.end(result.authenticated ? 'ok' : 'denied', { status: result.status });
      return result;
    } catch (error) {
      span.fail(error);
      this.flightRecorder.record('password:error', { code: error.code || null, message: error.message }, { severity: 'error' });
      throw error;
    }
  }

  principalFromUser(user, input = {}) { return user ? AuthPrincipal.fromUser(user, input) : AuthPrincipal.guest(input); }

  async principalFromGuard(guard, context = {}, options = {}) {
    if (!guard) return AuthPrincipal.guest({ guard: options.guard });
    if (typeof guard.principal === 'function') {
      const principal = await guard.principal(context, options);
      if (principal instanceof AuthPrincipal) return principal;
    }
    const user = await guard.user();
    if (!user) return AuthPrincipal.guest({ guard: options.guard || guard.name });
    return AuthPrincipal.fromUser(user, {
      guard: options.guard || guard.name,
      mechanism: inferMechanism(guard),
      methods: [inferMechanism(guard)],
      assurance: inferMechanism(guard) === 'session' ? 'single-factor' : 'single-factor',
      tenantId: context.tenantId,
      teamId: context.teamId,
      sessionId: context.session?.id || context.request?.session?.id || null,
      tokenId: guard.currentAccessToken?.id || guard.currentAccessToken?._id || null,
      abilities: guard.currentAccessToken?.abilities || [],
      requestId: context.request?.id || context.req?.id || null,
    });
  }

  async resultFromGuard(guard, context = {}, options = {}) {
    if (typeof guard?.result === 'function') {
      const result = await guard.result(context, options);
      if (result instanceof AuthenticationResult) return result;
    }
    const principal = await this.principalFromGuard(guard, context, options);
    return principal.authenticated
      ? AuthenticationResult.authenticated(principal, { guard: principal.guard, mechanism: principal.mechanism })
      : AuthenticationResult.guest({ guard: options.guard || guard?.name });
  }

  async diagnose(options = {}) {
    const configuration = this.configuration.diagnose(options);
    const readiness = await this.health.readiness();
    const keyStatus = this.keys.validate({ minimumBytes: this.configuration.get('keys.minimumBytes', 32) });
    const errors = [...configuration.errors];
    const warnings = [...configuration.warnings];
    if (!keyStatus.ok) errors.push(...keyStatus.errors.map((entry) => ({ code: entry?.code || 'AUTH_KEY_INVALID', message: entry?.message || String(entry) })));
    if (!readiness.ok) warnings.push({ code: 'AUTH_IDENTITY_DEGRADED', message: `Identity dependencies unavailable: ${readiness.critical.join(', ')}` });
    return deepFreeze({ ok: errors.length === 0, state: this.state, profile: this.profile.name, configuration, readiness, keys: keyStatus, errors, warnings, services: this.snapshot().services });
  }

  snapshot() {
    return deepFreeze({
      state: this.state,
      profile: this.profile.name,
      configurationFingerprint: this.configuration.fingerprint,
      startedAt: this.startedAt,
      closedAt: this.closedAt,
      services: {
        credentials: this.credentials.snapshot(),
        assurance: this.assuranceManager.snapshot(),
        keys: this.keys.snapshot(),
        tracer: this.tracer.snapshot(),
        flightRecorder: this.flightRecorder.snapshot(),
        federation: this.federation.snapshot(),
      },
    });
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.state === 'closed') return Promise.resolve(this.snapshot());
    this.state = 'closing';
    this._closePromise = (async () => {
      const services = [
        ['passkeys', this.passkeys],
        ['passwords', this.passwords],
        ['emailVerification', this.emailVerification],
        ['trustedDevices', this.trustedDevices],
        ['factors', this.factors],
        ['devices', this.devices],
        ['challenges', this.challenges],
        ['federation', this.federation],
        ['impersonation', this.impersonation],
        ['sessions', this.sessions],
        ['security', this.security],
        ['assurance', this.assuranceManager],
        ['credentials', this.credentials],
        ['keys', this.keys],
        ['atomic', this.atomic],
        ['tracer', this.tracer],
        ['flightRecorder', this.flightRecorder],
      ];
      const errors = [];
      for (const [name, service] of services) {
        if (this.ownership[name] === false) continue;
        try { await service?.close?.(options); }
        catch (error) { errors.push({ name, service: service?.constructor?.name || null, code: error.code || null, message: error.message }); }
      }
      this.state = 'closed';
      this.closedAt = Date.now();
      await emit(this.events, 'auth:identity:closed', { errors, at: this.closedAt });
      return deepFreeze({ ...this.snapshot(), errors });
    })().finally(() => { this._closePromise = null; });
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

function createAtomicStore({ configuration, redis }) {
  const driver = configuration.get('atomic.driver', configuration.get('limiter.driver') === 'redis' ? 'redis' : 'memory');
  if (driver === 'redis' && redis) return new RedisAtomicStore(redis, { prefix: configuration.get('atomic.prefix', 'rawnode:auth:atomic:'), strict: configuration.profile.requireAtomicOneTimeCredentials });
  return new MemoryAtomicStore({ name: 'identity-atomic', maxKeys: configuration.get('atomic.maxKeys', 250_000), sweepMs: configuration.get('atomic.sweepMs', 60_000) });
}
function inferMechanism(guard) { const name = guard?.constructor?.name || ''; return /Jwt/i.test(name) ? 'jwt' : /Token/i.test(name) ? 'token' : /Session/i.test(name) ? 'session' : 'custom'; }
async function emit(events, name, payload) { try { return await (events?.dispatch?.(name, payload) ?? events?.emit?.(name, payload)); } catch { return false; } }
export default IdentityPlatform;
