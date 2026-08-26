'use strict';

import { AuthorizationException } from './errors.js';
import { randomUUID } from 'node:crypto';

export class AuthorizationResponse {
  constructor(allowed, message = null, status = 403, code = null, meta = null) {
    this.allowed = !!allowed;
    this.message = message || (allowed ? 'Allowed.' : 'This action is unauthorized.');
    this.status = Number(status || (allowed ? 200 : 403));
    this.code = code || (allowed ? 'AUTH_ALLOWED' : 'AUTH_DENIED');
    this.meta = Object.freeze({ decisionId: meta?.decisionId || randomUUID(), ...(meta || {}) });
    Object.freeze(this);
  }
  static allow(message = 'Allowed.', meta = null) { return new AuthorizationResponse(true, message, 200, 'AUTH_ALLOWED', meta); }
  static deny(message = 'This action is unauthorized.', status = 403, code = 'AUTH_DENIED', meta = null) { return new AuthorizationResponse(false, message, status, code, meta); }
  static denyWithStatus(status, message = 'This action is unauthorized.', code = 'AUTH_DENIED', meta = null) { return new AuthorizationResponse(false, message, status, code, meta); }
  static denyAsNotFound(message = 'Not found.', meta = null) { return new AuthorizationResponse(false, message, 404, 'AUTH_DENIED_NOT_FOUND', meta); }
  toJSON() { return { allowed: this.allowed, message: this.message, status: this.status, code: this.code, meta: this.meta }; }
}

/** Laravel-inspired Gate with optional RawNode Access delegation. */
export class Gate {
  constructor(options = {}) {
    this.abilities = new Map();
    this.policies = new Map();
    this.beforeCallbacks = [];
    this.afterCallbacks = [];
    this.userResolver = options.userResolver || null;
    this.policyResolver = options.policyResolver || options.resolvePolicy || null;
    this.access = options.access || null;
    this.events = options.events || null;
    this.audit = options.audit || null;
    this.logger = options.logger || console;
    this.undefinedAbility = options.undefinedAbility || 'deny';
  }

  define(ability, callback) { if (typeof callback !== 'function') throw new TypeError('Gate.define(ability, callback) requires a function.'); this.abilities.set(String(ability), callback); return this; }
  policy(modelOrName, policy) { this.policies.set(policyKey(modelOrName), policy); return this; }
  before(callback) { if (typeof callback !== 'function') throw new TypeError('Gate.before() requires a function.'); this.beforeCallbacks.push(callback); return this; }
  after(callback) { if (typeof callback !== 'function') throw new TypeError('Gate.after() requires a function.'); this.afterCallbacks.push(callback); return this; }
  setAccess(access) { this.access = access; return this; }
  setPolicyResolver(resolver) { this.policyResolver = resolver; return this; }

  async allows(ability, user, ...args) { return (await this.inspect(ability, user, ...args)).allowed; }
  async denies(ability, user, ...args) { return !(await this.allows(ability, user, ...args)); }
  async authorize(ability, user, ...args) { const response = await this.inspect(ability, user, ...args); if (response.allowed) return response; throw new AuthorizationException(response.message, { status: response.status, code: response.code, ability, details: response.meta }); }

  async inspect(ability, user = undefined, ...args) {
    const actualUser = user === undefined && this.userResolver ? await this.userResolver() : user;
    if (!actualUser) return AuthorizationResponse.deny('Unauthenticated.', 401, 'AUTH_UNAUTHENTICATED', { ability: String(ability) });
    let response;
    let failure = null;
    try {
      for (const hook of this.beforeCallbacks) {
        const value = await hook(actualUser, ability, ...args);
        if (value !== undefined) { response = normalizeResponse(value, null, { source: 'before', ability: String(ability) }); return await this._complete(actualUser, ability, response, args); }
      }

      const callback = await this._resolveCallback(ability, args);
      if (callback) response = normalizeResponse(await callback(actualUser, ...args), null, { source: 'policy', ability: String(ability) });
      else if (this.access) response = await this._inspectAccess(actualUser, ability, args);
      else response = this.undefinedAbility === 'allow'
        ? AuthorizationResponse.allow(`Ability [${ability}] is not defined.`, { source: 'undefined', ability: String(ability) })
        : AuthorizationResponse.deny(`Ability [${ability}] is not defined.`, 403, 'AUTH_ABILITY_UNDEFINED', { source: 'undefined', ability: String(ability) });
      return await this._complete(actualUser, ability, response, args);
    } catch (error) {
      failure = error;
      try { await this._complete(actualUser, ability, AuthorizationResponse.deny(error.message, 403, error.code || 'AUTH_GATE_ERROR', { source: 'error' }), args); } catch {}
      throw error;
    } finally { if (failure) this.logger?.debug?.('[auth:gate] check failed', { ability, code: failure.code || null, message: failure.message }); }
  }

  async allowIf(condition, message = 'Allowed.') { return normalizeResponse(typeof condition === 'function' ? await condition() : condition, message); }
  async denyIf(condition, message = 'This action is unauthorized.') { const value = typeof condition === 'function' ? await condition() : condition; return value ? AuthorizationResponse.deny(message) : AuthorizationResponse.allow(); }

  async _resolveCallback(ability, args) {
    const direct = this.abilities.get(String(ability));
    if (direct) return direct;
    const target = args[0];
    if (!target) return null;
    const policy = await this._resolvePolicy(target);
    if (!policy) return null;
    const method = normalizePolicyMethod(ability);
    if (typeof policy[method] === 'function') return policy[method].bind(policy);
    if (typeof policy[String(ability)] === 'function') return policy[String(ability)].bind(policy);
    return null;
  }

  async _resolvePolicy(target) {
    const key = policyKey(target);
    const candidate = this.policies.get(key) || this.policies.get(target?.constructor?.name) || null;
    if (!candidate) return null;
    if (typeof this.policyResolver === 'function') {
      const resolved = await this.policyResolver(candidate, { target, key, gate: this });
      if (resolved) return resolved;
    }
    return typeof candidate === 'function' ? new candidate() : candidate;
  }

  async _inspectAccess(user, ability, args) {
    const context = args.at(-1)?.__rawnodeAccessContext === true ? args.at(-1) : {};
    let result;
    if (typeof this.access.inspect === 'function') result = await this.access.inspect(user, ability, ...args);
    else if (typeof this.access.allows === 'function') result = await this.access.allows(user, ability, ...args);
    else if (typeof this.access.can === 'function') result = await this.access.can(user, ability, ...args);
    else return AuthorizationResponse.deny(`Ability [${ability}] cannot be evaluated.`, 503, 'AUTH_ACCESS_UNAVAILABLE', { source: 'access' });
    return normalizeResponse(result, null, { source: 'access', ability: String(ability), tenantId: context.tenantId || null, teamId: context.teamId || null });
  }

  async _complete(user, ability, response, args) {
    for (const hook of this.afterCallbacks) await hook(user, ability, response.allowed, args, response);
    const event = { ability: String(ability), allowed: response.allowed, status: response.status, code: response.code, decisionId: response.meta?.decisionId };
    try { await (this.events?.dispatch?.('auth:gate:checked', event) ?? this.events?.emit?.('auth:gate:checked', event)); } catch {}
    if (!response.allowed) await this.audit?.denied?.({ user, ability, response: response.toJSON() });
    return response;
  }
}

function normalizeResponse(value, fallbackMessage, metadata = {}) {
  if (value instanceof AuthorizationResponse) return new AuthorizationResponse(value.allowed, value.message, value.status, value.code, { ...metadata, ...(value.meta || {}) });
  if (value && typeof value === 'object' && ('allowed' in value || 'ok' in value || 'granted' in value)) {
    const allowed = value.allowed ?? value.ok ?? value.granted;
    return new AuthorizationResponse(allowed, value.message || fallbackMessage, value.status || (allowed ? 200 : 403), value.code, { ...metadata, ...(value.meta || value.details || {}), obligations: value.obligations || undefined, policyVersion: value.policyVersion || undefined });
  }
  return value ? AuthorizationResponse.allow(fallbackMessage, metadata) : AuthorizationResponse.deny(fallbackMessage, 403, 'AUTH_DENIED', metadata);
}
function policyKey(target) { if (typeof target === 'string') return target; if (typeof target === 'function') return target.name; return target?.constructor?.name || String(target); }
function normalizePolicyMethod(ability) { return String(ability).replace(/[-:.]([a-z])/g, (_, character) => character.toUpperCase()); }
export default Gate;
