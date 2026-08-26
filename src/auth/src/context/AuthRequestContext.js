'use strict';

import { randomUUID } from 'node:crypto';
import {
  AuthConfigurationException,
  AuthContextClosedException,
  AuthGuardLimitException,
  AuthResolutionTimeoutException,
} from '../errors.js';
import { authId, safeUser } from '../contracts/authenticatable.js';
import { resolveAuthCompatibilityProfile } from '../compatibility/AuthCompatibilityProfile.js';
import { AuthPrincipal } from '../identity/principal/AuthPrincipal.js';
import { AuthenticationResult } from '../identity/results/AuthenticationResult.js';

export const AUTH_REQUEST_CONTEXT = Symbol.for('rawnode.auth.request-context.v1');

function now() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function integer(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum
    ? number
    : fallback;
}

function normalizeGuardName(value, fallback) {
  const name = value == null || value === '' ? fallback : String(value).trim();
  return name || fallback;
}

function isObjectLike(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function requestOf(input = {}) {
  return input.req || input.request || (input.raw && input.headers ? input : null) || null;
}

function responseOf(input = {}) {
  return input.res || input.response || null;
}

function sessionOf(input = {}, request = null) {
  return input.session || request?.session || null;
}

function tenantOf(input = {}, request = null) {
  return input.tenantId ?? input.tenant_id ?? request?.tenantId ?? request?.tenant_id ?? request?.tenant?.id ?? null;
}

function teamOf(input = {}, request = null) {
  return input.teamId ?? input.team_id ?? request?.teamId ?? request?.team_id ?? request?.team?.id ?? null;
}

function guardLabels(name, context) {
  return {
    guard: String(name),
    profile: context.profile.name,
  };
}

function eventPayload(context, extra = {}) {
  return {
    contextId: context.contextId,
    requestId: context.request?.id || context.request?.requestId || null,
    guard: context.currentGuard,
    tenantId: context.tenantId,
    teamId: context.teamId,
    ...extra,
  };
}

async function withTimeout(promise, timeoutMs, details = {}) {
  if (!timeoutMs) return await promise;

  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new AuthResolutionTimeoutException(
            `Authentication resolution exceeded ${timeoutMs}ms.`,
            { guard: details.guard, details: { timeoutMs } },
          ));
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function freezeIf(value, enabled) {
  return enabled ? Object.freeze(value) : value;
}

const REQUEST_HELPERS_INSTALLED = Symbol.for('rawnode.auth.request-helpers.v1');

function installRequestAuthHelpers(request) {
  if (!request || request[REQUEST_HELPERS_INSTALLED]) return request;
  const methods = {
    authUser(guard = null) { return this.authContext?.user?.(guard) ?? null; },
    authId(guard = null) { return this.authContext?.id?.(guard) ?? null; },
    authCheck(guard = null) { return this.authContext?.check?.(guard) ?? false; },
    guest(guard = null) { return this.authContext?.guest?.(guard) ?? true; },
    authHasUser(guard = null) { return this.authContext?.hasUser?.(guard) ?? this.user != null; },
    async viaRemember(guard = null) {
      if (!this.authContext) return false;
      await this.authContext.user?.(guard);
      return this.authContext.viaRemember?.(guard) ?? false;
    },
    can(ability, ...args) { return this.authContext?.can?.(ability, ...args) ?? false; },
    cannot(ability, ...args) { return this.authContext?.cannot?.(ability, ...args) ?? true; },
    authorize(ability, ...args) {
      if (typeof this.authContext?.authorize === 'function') return this.authContext.authorize(ability, ...args);
      const error = new Error('Authentication request context is unavailable.');
      error.code = 'AUTH_CONTEXT_UNAVAILABLE';
      error.status = 500;
      throw error;
    },
    authPrincipal(guard = null) { return this.authContext?.principal?.(guard) ?? null; },
    authResult(guard = null) { return this.authContext?.result?.(guard) ?? null; },
    authAssurance(guard = null) { return this.authContext?.assurance?.(guard) ?? Object.freeze({ level: 0, name: 'anonymous' }); },
    authSnapshot(options = {}) { return this.authContext?.snapshot?.(options) ?? null; },
  };
  for (const [name, method] of Object.entries(methods)) {
    if (typeof request[name] === 'function') continue;
    try {
      Object.defineProperty(request, name, {
        configurable: true,
        enumerable: false,
        writable: false,
        value: method,
      });
    } catch {}
  }
  try {
    Object.defineProperty(request, REQUEST_HELPERS_INSTALLED, {
      configurable: true,
      enumerable: false,
      value: true,
    });
  } catch {}
  return request;
}

/**
 * Request-scoped authentication owner.
 *
 * The AuthManager remains a singleton, while every request receives one
 * AuthRequestContext that owns guard instances, current-user resolution,
 * guest/null caching, selected guard, and safe View snapshots.
 */
export class AuthRequestContext {
  constructor(manager, input = {}, options = {}) {
    if (!manager || typeof manager.resolve !== 'function') {
      throw new TypeError('AuthRequestContext requires an AuthManager instance.');
    }

    const request = requestOf(input);
    const response = responseOf(input);
    const configured = manager.config?.context || {};
    const profile = resolveAuthCompatibilityProfile(
      options.profile || manager.profile || manager.config?.profile || 'compat',
      configured.profileOverrides || {},
    );

    this.manager = manager;
    this.contextId = String(options.contextId || options.id || request?.id || request?.requestId || randomUUID());
    this.request = request;
    this.response = response;
    this.session = sessionOf(input, request);
    this.tenantId = options.tenantId ?? tenantOf(input, request);
    this.teamId = options.teamId ?? teamOf(input, request);
    this.profile = profile;
    this.defaultGuard = normalizeGuardName(
      options.guard || input.guard || input.guardName,
      manager.getDefaultDriver(),
    );
    this.currentGuard = this.defaultGuard;
    this.createdAt = Date.now();
    this.closedAt = null;
    this.closed = false;

    this.maxGuards = integer(
      options.maxGuards ?? configured.maxGuards ?? profile.limits.maxGuardsPerRequest,
      profile.limits.maxGuardsPerRequest,
      1,
      256,
    );
    this.resolutionTimeoutMs = integer(
      options.resolutionTimeoutMs ?? configured.resolutionTimeoutMs ?? profile.limits.resolutionTimeoutMs,
      profile.limits.resolutionTimeoutMs,
      0,
      120_000,
    );

    this.guards = new Map();
    this.users = new Map();
    this.principals = new Map();
    this.authenticationResults = new Map();
    this.userPromises = new Map();
    this.resolved = new Set();
    this.errors = new Map();
    this.lookups = new Map();

    this.attach(request, response);
  }

  static current(request) {
    return request?.authContext || request?.[AUTH_REQUEST_CONTEXT] || null;
  }

  attach(request = this.request, response = this.response) {
    if (request && isObjectLike(request)) {
      this.request = request;
      this.session = this.session || request.session || null;
      try { request.authContext = this; } catch {}
      try { request[AUTH_REQUEST_CONTEXT] = this; } catch {}
      try { request.authManager = this.manager; } catch {}
      if (this.profile.attachRequestHelpers !== false) installRequestAuthHelpers(request);
    }

    if (response && isObjectLike(response)) this.response = response;
    return this;
  }

  transportContext(extra = {}) {
    return {
      ...extra,
      req: this.request,
      request: this.request,
      res: this.response,
      response: this.response,
      session: this.session || this.request?.session || null,
      tenantId: this.tenantId,
      tenant_id: this.tenantId,
      teamId: this.teamId,
      team_id: this.teamId,
      signal: this.request?.signal || null,
      requestId: this.request?.id || this.request?.requestId || this.contextId,
      correlationId: this.request?.correlationId || null,
      authContext: this,
    };
  }

  throwIfClosed() {
    if (!this.closed) return;
    throw new AuthContextClosedException('Authentication request context is closed.', {
      details: { contextId: this.contextId },
    });
  }

  throwIfAborted() {
    const request = this.request;
    if (!request?.signal?.aborted && request?.aborted !== true) return;
    const reason = request.signal?.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error('Authentication resolution was aborted.');
    error.name = 'AuthOperationAbortedError';
    error.code = 'AUTH_OPERATION_ABORTED';
    error.status = 499;
    throw error;
  }

  shouldUse(name) {
    this.throwIfClosed();
    this.currentGuard = normalizeGuardName(name, this.defaultGuard);
    const guard = this.guards.get(this.currentGuard);
    if (guard && this.request) {
      this.request.auth = guard;
      this.request.guard = this.currentGuard;
      if (this.resolved.has(this.currentGuard)) {
        this.request.user = this.users.get(this.currentGuard) || null;
        this.request.principal = this.principals.get(this.currentGuard) || null;
        this.request.authenticationResult = this.authenticationResults.get(this.currentGuard) || null;
      }
    }
    return this;
  }

  guard(name = null) {
    this.throwIfClosed();
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    if (this.guards.has(guardName)) return this.guards.get(guardName);

    if (this.guards.size >= this.maxGuards) {
      throw new AuthGuardLimitException(
        `Authentication guards exceed the per-request maximum of ${this.maxGuards}.`,
        {
          guard: guardName,
          details: { maxGuards: this.maxGuards, guards: Array.from(this.guards.keys()) },
        },
      );
    }

    const guard = this.manager.resolve(guardName, this.transportContext({ guard: guardName }));
    if (!guard) {
      throw new AuthConfigurationException(`Auth guard [${guardName}] could not be resolved.`, { guard: guardName });
    }
    if (typeof guard.setGate === 'function') guard.setGate(this.manager.gate());

    this.guards.set(guardName, guard);
    if (guardName === this.currentGuard && this.request) {
      this.request.auth = guard;
      this.request.guard = guardName;
    }

    this.metric('context_guard_created_total', guardLabels(guardName, this));
    return guard;
  }

  async hasCredentials(name = null) {
    const guard = this.guard(name);
    if (typeof guard.hasCredentials !== 'function') return true;
    return !!(await guard.hasCredentials());
  }

  async user(name = null, options = {}) {
    this.throwIfClosed();
    this.throwIfAborted();

    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    if (this.resolved.has(guardName) && options.refresh !== true) return this.users.get(guardName) || null;
    if (this.userPromises.has(guardName) && options.refresh !== true) return await this.userPromises.get(guardName);

    if (options.refresh === true) this.forget(guardName, { guard: false });

    const started = now();
    const work = Promise.resolve().then(async () => {
      const guard = this.guard(guardName);
      const count = (this.lookups.get(guardName) || 0) + 1;
      this.lookups.set(guardName, count);
      const user = await withTimeout(
        Promise.resolve(guard.user()),
        options.timeoutMs ?? this.resolutionTimeoutMs,
        { guard: guardName },
      );

      this.users.set(guardName, user || null);
      this.resolved.add(guardName);
      this.errors.delete(guardName);
      const principal = typeof guard.principal === 'function'
        ? await guard.principal()
        : this.manager.identity().principalFromUser(user, {
            guard: guardName,
            mechanism: guard?.constructor?.name || 'custom',
            tenantId: this.tenantId,
            teamId: this.teamId,
            requestId: this.request?.id || this.request?.requestId || this.contextId,
          });
      const result = typeof guard.result === 'function'
        ? await guard.result()
        : (principal?.authenticated
            ? AuthenticationResult.authenticated(principal, { guard: guardName })
            : AuthenticationResult.guest({ guard: guardName, principal }));
      this.principals.set(guardName, principal || AuthPrincipal.guest({ guard: guardName }));
      this.authenticationResults.set(guardName, result);

      if (guardName === this.currentGuard && this.request) {
        this.request.auth = guard;
        this.request.guard = guardName;
        if (this.profile.mirrorUserToRequest !== false) this.request.user = user || null;
        this.request.principal = principal || null;
        this.request.authenticationResult = result || null;
      }

      this.metric('context_user_resolution_total', {
        ...guardLabels(guardName, this),
        outcome: user ? 'authenticated' : 'guest',
      });
      this.observe('context_user_resolution_ms', now() - started, guardLabels(guardName, this));
      this.emit('auth:context:resolved', eventPayload(this, {
        guard: guardName,
        authenticated: !!user,
        userId: authId(user),
      }));

      return user || null;
    }).catch((error) => {
      this.errors.set(guardName, error);
      this.metric('context_user_resolution_error_total', {
        ...guardLabels(guardName, this),
        code: error?.code || 'error',
      });
      this.manager.metrics()?.error?.(error, guardLabels(guardName, this));
      this.emit('auth:context:error', eventPayload(this, {
        guard: guardName,
        code: error?.code || null,
        message: error?.message || String(error),
      }));
      throw error;
    }).finally(() => {
      this.userPromises.delete(guardName);
    });

    this.userPromises.set(guardName, work);
    return await work;
  }

  async hydrate(options = {}) {
    const guards = options.guards == null
      ? [this.currentGuard]
      : (Array.isArray(options.guards) ? options.guards : [options.guards]);
    const eager = options.eager ?? this.manager.config?.context?.eager ?? this.profile.eagerResolution;
    const results = [];

    for (const name of guards) {
      const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
      if (eager === false || eager === 'never') {
        this.guard(guardName);
        results.push({ guard: guardName, user: null, deferred: true });
        continue;
      }
      if (eager === 'credentials' && !(await this.hasCredentials(guardName))) {
        const guard = this.guard(guardName);
        this.users.set(guardName, null);
        this.resolved.add(guardName);
        const principal = AuthPrincipal.guest({ guard: guardName, tenantId: this.tenantId, teamId: this.teamId });
        const result = AuthenticationResult.guest({ guard: guardName, principal });
        this.principals.set(guardName, principal);
        this.authenticationResults.set(guardName, result);
        if (guardName === this.currentGuard && this.request) {
          this.request.auth = guard;
          this.request.guard = guardName;
          if (this.profile.mirrorUserToRequest !== false) this.request.user = null;
          this.request.principal = principal;
          this.request.authenticationResult = result;
        }
        results.push({ guard: guardName, user: null, deferred: false });
        continue;
      }
      results.push({ guard: guardName, user: await this.user(guardName), deferred: false });
    }

    return results;
  }

  async authenticate(guards = null, options = {}) {
    const names = guards == null
      ? [this.currentGuard]
      : (Array.isArray(guards) ? guards : String(guards).split(',')).map((entry) => (
          entry == null || entry === '' ? this.defaultGuard : String(entry).trim()
        ));

    const errors = [];
    for (const name of names) {
      try {
        this.shouldUse(name);
        const user = await this.user(name, options);
        if (user) return { user, guard: this.guard(name), guardName: name, errors };
      } catch (error) {
        errors.push(error);
        if (options.failOnConfigurationError !== false || error?.code !== 'AUTH_CONFIGURATION_ERROR') throw error;
      }
    }

    return { user: null, guard: this.guard(names[0]), guardName: names[0], errors };
  }

  async getUser(name = null, options = {}) {
    return await this.user(name, options);
  }

  hasUser(name = null) {
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    return this.resolved.has(guardName) && this.users.get(guardName) != null;
  }

  async id(name = null) {
    return authId(await this.user(name));
  }

  async check(name = null) {
    return (await this.user(name)) !== null;
  }

  async guest(name = null) {
    return !(await this.check(name));
  }

  async principal(name = null) {
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    if (!this.resolved.has(guardName)) await this.user(guardName);
    return this.principals.get(guardName) || AuthPrincipal.guest({ guard: guardName });
  }

  async result(name = null) {
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    if (!this.resolved.has(guardName)) await this.user(guardName);
    return this.authenticationResults.get(guardName)
      || AuthenticationResult.guest({ guard: guardName, principal: await this.principal(guardName) });
  }

  async assurance(name = null) {
    return (await this.principal(name))?.assurance || Object.freeze({ level: 0, name: 'anonymous' });
  }

  viaRemember(name = null) {
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    const guard = this.guards.get(guardName);
    try { return typeof guard?.viaRemember === 'function' ? !!guard.viaRemember() : false; }
    catch { return false; }
  }

  async can(ability, ...args) {
    return this.guard().can(ability, ...args);
  }

  async cannot(ability, ...args) {
    return !(await this.can(ability, ...args));
  }

  async authorize(ability, ...args) {
    return this.guard().authorize(ability, ...args);
  }

  setGuest(name = null, options = {}) {
    this.throwIfClosed();
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    this.users.set(guardName, null);
    const principal = AuthPrincipal.guest({ guard: guardName, tenantId: this.tenantId, teamId: this.teamId });
    const result = AuthenticationResult.guest({ guard: guardName, principal });
    this.principals.set(guardName, principal);
    this.authenticationResults.set(guardName, result);
    this.resolved.add(guardName);
    this.userPromises.delete(guardName);
    this.errors.delete(guardName);
    if (guardName === this.currentGuard && this.request) {
      if (options.guard) this.request.auth = options.guard;
      this.request.guard = guardName;
      if (this.profile.mirrorUserToRequest !== false) this.request.user = null;
      this.request.principal = principal;
      this.request.authenticationResult = result;
    }
    return this;
  }

  async setAuthentication(result, name = null, options = {}) {
    this.throwIfClosed();
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    const guard = options.guard || this.guard(guardName);
    const authenticationResult = result instanceof AuthenticationResult
      ? result
      : (result?.authenticated
          ? AuthenticationResult.authenticated(result.principal || result.user || result, { guard: guardName })
          : AuthenticationResult.guest({ guard: guardName }));
    const principal = authenticationResult.principal || AuthPrincipal.guest({ guard: guardName });
    const user = authenticationResult.user || null;
    if (options.setGuardUser !== false && typeof guard.setUser === 'function') await guard.setUser(user);
    this.users.set(guardName, user);
    this.principals.set(guardName, principal);
    this.authenticationResults.set(guardName, authenticationResult);
    this.resolved.add(guardName);
    this.errors.delete(guardName);
    if (guardName === this.currentGuard && this.request) {
      this.request.auth = guard;
      this.request.guard = guardName;
      if (this.profile.mirrorUserToRequest !== false) this.request.user = user;
      this.request.principal = principal;
      this.request.authenticationResult = authenticationResult;
    }
    return this;
  }

  async setUser(user, name = null, options = {}) {
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    const principal = user
      ? this.manager.identity().principalFromUser(user, {
          guard: guardName,
          mechanism: options.mechanism || 'manual',
          methods: options.methods || [options.mechanism || 'manual'],
          assurance: options.assurance || 'single-factor',
          tenantId: this.tenantId,
          teamId: this.teamId,
          requestId: this.request?.id || this.request?.requestId || this.contextId,
        })
      : AuthPrincipal.guest({ guard: guardName, tenantId: this.tenantId, teamId: this.teamId });
    const result = user
      ? AuthenticationResult.authenticated(principal, { guard: guardName, mechanism: principal.mechanism })
      : AuthenticationResult.guest({ guard: guardName, principal });
    return await this.setAuthentication(result, guardName, options);
  }

  forget(name = null, options = {}) {
    const guardName = normalizeGuardName(name, this.currentGuard || this.defaultGuard);
    this.users.delete(guardName);
    this.principals.delete(guardName);
    this.authenticationResults.delete(guardName);
    this.userPromises.delete(guardName);
    this.resolved.delete(guardName);
    this.errors.delete(guardName);
    if (options.guard === true) this.guards.delete(guardName);
    if (guardName === this.currentGuard && this.request) {
      if (this.profile.mirrorUserToRequest !== false) this.request.user = null;
      this.request.principal = null;
      this.request.authenticationResult = null;
    }
    return this;
  }

  async snapshot(options = {}) {
    const guardName = normalizeGuardName(options.guard, this.currentGuard || this.defaultGuard);
    const resolve = options.resolve !== false;
    const user = resolve ? await this.user(guardName) : (this.users.get(guardName) || null);
    const principal = resolve ? await this.principal(guardName) : (this.principals.get(guardName) || AuthPrincipal.guest({ guard: guardName }));
    const result = resolve ? await this.result(guardName) : (this.authenticationResults.get(guardName) || AuthenticationResult.guest({ guard: guardName, principal }));
    const publicUser = options.safe === false ? user : safeUser(user, options.user || {});
    const snapshot = {
      contextId: this.contextId,
      requestId: this.request?.id || this.request?.requestId || null,
      guard: guardName,
      defaultGuard: this.defaultGuard,
      check: !!user,
      guest: !user,
      id: authId(user),
      viaRemember: this.viaRemember(guardName),
      resolved: this.resolved.has(guardName),
      user: publicUser,
      principal: principal?.toJSON?.(options.principal || {}) || null,
      result: result?.toJSON?.({ principal: options.principal || {} }) || null,
      assurance: principal?.assurance || { level: 0, name: 'anonymous' },
      tenantId: this.tenantId == null ? null : String(this.tenantId),
      teamId: this.teamId == null ? null : String(this.teamId),
      lookups: this.lookups.get(guardName) || 0,
      profile: this.profile.name,
    };
    return freezeIf(snapshot, this.profile.freezeContextSnapshot || options.freeze === true);
  }

  inspect() {
    return freezeIf({
      contextId: this.contextId,
      currentGuard: this.currentGuard,
      defaultGuard: this.defaultGuard,
      guards: Array.from(this.guards.keys()),
      resolved: Array.from(this.resolved),
      principals: Object.fromEntries(Array.from(this.principals, ([name, principal]) => [name, { authenticated: principal.authenticated, subjectId: principal.subjectId, mechanism: principal.mechanism, assurance: principal.assurance }])),
      results: Object.fromEntries(Array.from(this.authenticationResults, ([name, result]) => [name, { status: result.status, decisionId: result.decisionId }])),
      lookups: Object.fromEntries(this.lookups),
      errors: Object.fromEntries(Array.from(this.errors, ([name, error]) => [name, {
        code: error?.code || null,
        message: error?.message || String(error),
      }])),
      closed: this.closed,
      createdAt: this.createdAt,
      closedAt: this.closedAt,
      profile: this.profile.name,
    }, this.profile.freezeContextSnapshot);
  }

  metric(name, labels = {}, value = 1) {
    if (!this.profile.metrics) return;
    try { this.manager.metrics()?.inc?.(name, labels, value); } catch {}
  }

  observe(name, milliseconds, labels = {}) {
    if (!this.profile.metrics) return;
    try { this.manager.metrics()?.observe?.(name, milliseconds, labels); } catch {}
  }

  emit(name, payload) {
    if (!this.profile.emitContextEvents) return;
    try {
      const events = this.manager._dep?.('events');
      const result = events?.dispatch?.(name, payload) ?? events?.emit?.(name, payload);
      if (result && typeof result.then === 'function') void result.catch(() => {});
    } catch {}
  }

  close(reason = 'request-complete') {
    if (this.closed) return this;
    this.closed = true;
    this.closedAt = Date.now();
    this.emit('auth:context:closed', eventPayload(this, { reason }));
    this.userPromises.clear();
    this.guards.clear();
    this.users.clear();
    this.principals.clear();
    this.authenticationResults.clear();
    this.resolved.clear();
    this.errors.clear();
    if (this.request?.authContext === this) {
      try { this.request.authContext = null; } catch {}
      try { this.request[AUTH_REQUEST_CONTEXT] = null; } catch {}
      try { this.request.principal = null; } catch {}
      try { this.request.authenticationResult = null; } catch {}
    }
    this.request = null;
    this.response = null;
    this.session = null;
    return this;
  }

  [Symbol.dispose]() {
    this.close('dispose');
  }

  async [Symbol.asyncDispose]() {
    this.close('async-dispose');
  }
}

export function isAuthRequestContext(value) {
  return value instanceof AuthRequestContext || (
    value && typeof value === 'object' && typeof value.guard === 'function' && typeof value.snapshot === 'function'
  );
}

export default AuthRequestContext;


