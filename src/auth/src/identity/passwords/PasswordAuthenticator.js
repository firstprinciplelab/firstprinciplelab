'use strict';

import { performance } from 'node:perf_hooks';
import { AuthPrincipal } from '../principal/AuthPrincipal.js';
import { AuthenticationResult } from '../results/AuthenticationResult.js';
import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { AuthExecutionContext } from '../context/AuthExecutionContext.js';
import { AccountEligibilityPolicy } from '../account/AccountEligibilityPolicy.js';
import { AssuranceManager } from '../assurance/AssuranceManager.js';
import { deepFreeze } from '../support.js';

export class PasswordAuthenticator {
  constructor(options = {}) {
    if (!options.hasher) throw new TypeError('PasswordAuthenticator requires a hasher.');
    this.hasher = options.hasher;
    this.eligibility = options.eligibility || new AccountEligibilityPolicy(options.account || {});
    this.assurance = options.assurance || new AssuranceManager(options.assuranceOptions || {});
    this.security = options.security || null;
    this.audit = options.audit || null;
    this.metrics = options.metrics || null;
    this.rehashOnLogin = options.rehashOnLogin !== false;
    this.dummyPassword = options.dummyPassword || 'RawNode:Identity:Dummy:Password:Never:Use';
    this.dummyHash = options.dummyHash || null;
    this._dummyPromise = null;
  }

  async warmup() { await this._dummy(); return this; }

  async authenticate(input = {}) {
    const context = AuthExecutionContext.from(input.context || input, { timeoutMs: input.timeoutMs, guard: input.guard });
    const provider = input.provider;
    const credentials = input.credentials || {};
    const guard = input.guard || context.guard || null;
    const started = performance.now();
    context.throwIfAborted();

    if (!provider || typeof provider.retrieveByCredentials !== 'function' || typeof provider.validateCredentials !== 'function') {
      return AuthenticationResult.failure(AuthenticationStatus.CONFIGURATION_ERROR, { guard, reason: 'provider_contract_missing' });
    }

    let user = null;
    let retrieved = false;
    try {
      user = await provider.retrieveByCredentials(credentials, { signal: context.signal, context });
      retrieved = true;
    } catch (error) {
      return AuthenticationResult.failure(AuthenticationStatus.DEPENDENCY_ERROR, { guard, error, reason: 'provider_retrieval_failed' });
    }

    context.throwIfAborted();
    let valid = false;
    try {
      if (user) valid = !!(await provider.validateCredentials(user, credentials, { signal: context.signal, context }));
      else {
        const password = passwordOf(credentials);
        const dummyHash = await this._dummy();
        if (password && dummyHash) await this.hasher.verify(password, dummyHash);
      }
    } catch (error) {
      return AuthenticationResult.failure(AuthenticationStatus.DEPENDENCY_ERROR, { guard, error, reason: 'credential_verification_failed' });
    }

    if (!user || !valid) {
      this.metrics?.inc?.('password_authentication_total', { guard, outcome: 'invalid' });
      await this.audit?.loginFailed?.({ guard, req: context.request, reason: 'invalid_credentials' });
      return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { guard, mechanism: 'password', timings: { total: performance.now() - started }, metadata: { retrieved } });
    }

    const eligibility = await this.eligibility.evaluate(user, context);
    if (!eligibility.allowed) {
      this.metrics?.inc?.('password_authentication_total', { guard, outcome: eligibility.status });
      await this.audit?.record?.('auth:account:denied', { guard, userId: identifier(user), reason: eligibility.reason, requestId: context.requestId });
      return AuthenticationResult.failure(eligibility.status, { guard, mechanism: 'password', reason: eligibility.reason, challenge: eligibility.challenge, metadata: eligibility.metadata });
    }

    if (typeof input.condition === 'function' && !(await input.condition(user, context))) {
      return AuthenticationResult.failure(AuthenticationStatus.ACCOUNT_DISABLED, { guard, mechanism: 'password', reason: 'condition_rejected' });
    }

    const risk = await this.security?.assess?.('login.password', context, { userId: identifier(user), guard, credentials: credentialShape(credentials) });
    if (risk && !risk.allowed) {
      const factory = risk.challenge ? AuthenticationResult.challenge : AuthenticationResult.failure;
      return factory.call(AuthenticationResult, risk.status || AuthenticationStatus.RISK_DENIED, { guard, mechanism: 'password', reason: risk.reason, decisionId: risk.decisionId, challenge: risk.challenge ? { type: 'risk-step-up', obligations: risk.obligations } : null, metadata: { risk } });
    }

    const assurance = this.assurance.evaluate({ methods: ['password'], authenticatedAt: new Date() });
    const principal = AuthPrincipal.fromUser(user, {
      guard,
      mechanism: 'password',
      methods: assurance.methods,
      assurance,
      tenantId: context.tenantId,
      teamId: context.teamId,
      requestId: context.requestId,
      correlationId: context.correlationId,
      securityStamp: user.security_stamp ?? user.securityStamp ?? null,
      risk,
    });

    const rehash = await this._maybeRehash(user, credentials, provider, context);
    this.metrics?.inc?.('password_authentication_total', { guard, outcome: 'authenticated' });
    return AuthenticationResult.authenticated(principal, { guard, mechanism: 'password', timings: { total: performance.now() - started }, metadata: { rehash, risk } });
  }

  async validate(input = {}) { return (await this.authenticate(input)).authenticated; }

  async _dummy() {
    if (this.dummyHash) return this.dummyHash;
    if (!this._dummyPromise) {
      this._dummyPromise = Promise.resolve(this.hasher.hash(this.dummyPassword)).then((hash) => {
        this.dummyHash = hash;
        return hash;
      }).finally(() => { this._dummyPromise = null; });
    }
    return await this._dummyPromise;
  }

  async _maybeRehash(user, credentials, provider, context) {
    if (!this.rehashOnLogin || typeof this.hasher.needsRehash !== 'function') return { attempted: false, updated: false };
    const stored = provider.passwordHash?.(user) ?? user[provider.options?.passwordField || 'password_hash'] ?? user.password_hash ?? user.password;
    if (!stored) return { attempted: false, updated: false };
    let needed = false;
    try {
      const result = await this.hasher.needsRehash(stored);
      needed = typeof result === 'object' ? result.needsRehash === true : result === true;
    } catch { return { attempted: true, updated: false, reason: 'inspection_failed' }; }
    if (!needed) return { attempted: true, updated: false, needed: false };
    const password = passwordOf(credentials);
    if (!password) return { attempted: true, updated: false, needed: true, reason: 'password_missing' };
    const next = await this.hasher.hash(password);
    if (typeof provider.updatePasswordHash === 'function') {
      await provider.updatePasswordHash(user, next, { signal: context.signal, context });
      return { attempted: true, updated: true, needed: true };
    }
    return { attempted: true, updated: false, needed: true, reason: 'provider_update_unsupported' };
  }

  snapshot() { return deepFreeze({ rehashOnLogin: this.rehashOnLogin, dummyHashReady: !!this.dummyHash, eligibility: this.eligibility.options, assurance: this.assurance.options }); }
}

function passwordOf(credentials) { return credentials?.password ?? credentials?.passphrase ?? credentials?.secret ?? null; }
function identifier(user) { return user?.getAuthIdentifier?.() ?? user?.id ?? user?._id ?? null; }
function credentialShape(credentials) { return Object.keys(credentials || {}).filter((key) => !/password|secret|token/i.test(key)).sort(); }

export default PasswordAuthenticator;
