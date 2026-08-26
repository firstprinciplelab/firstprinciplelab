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
