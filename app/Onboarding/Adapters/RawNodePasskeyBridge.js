

'use strict';

import { OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';

function actorOf(context = {}) { return context.actor || context.user || context.principal || context; }
function method(api, names) { return names.find((name) => typeof api?.[name] === 'function'); }
function capability(owner, name) {
  const value = owner?.[name];
  return typeof value === 'function' ? value.call(owner) : value || null;
}
function registrationResponse(value = {}) {
  const envelope = value && typeof value === 'object' ? value : {};
  const response = envelope.response && typeof envelope.response === 'object'
    ? envelope.response
    : envelope;
  return {
    ...response,
    id: envelope.id ?? response.id,
    rawId: envelope.rawId ?? response.rawId,
    type: envelope.type ?? response.type,
    challengeId: envelope.challengeId ?? response.challengeId,
  };
}

export class RawNodePasskeyBridge {
  constructor(auth, options = {}) {
    this.auth = auth;
    this.rpId = options.rpId || null;
    this.rpName = options.rpName || 'First Principle Lab';
    this.origin = options.origin || null;
    this.required = options.required === true;
  }

  api() { return capability(this.auth, 'passkeys') || capability(this.auth, 'webauthn') || null; }

  assertAvailable() {
    const api = this.api();
    if (!api && this.required) throw new OnboardingPersistenceError('RawNode Auth passkey capability is required but unavailable.');
    return api;
  }

  async registrationOptions(context = {}) {
    const api = this.assertAvailable();
    if (!api) return null;
    const name = method(api, ['registrationOptions', 'beginRegistration', 'createRegistrationOptions']);
    if (!name) throw new OnboardingPersistenceError('RawNode passkey registration-options contract is unavailable.');
    const actor = actorOf(context);
    return await api[name](actor, {
      userId: actor?.id || actor?.accountId,
      username: actor?.email,
      displayName: actor?.displayName,
      tenantId: actor?.organizationId,
      rpId: this.rpId,
      rpName: this.rpName,
      origin: this.origin,
      ...(context.options || {}),
    });
  }

  async verifyRegistration(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['verifyRegistration', 'finishRegistration', 'register']);
    if (!name) throw new OnboardingPersistenceError('RawNode passkey registration verification is unavailable.');
    const actor = actorOf(context);
    const envelope = context.response || context.credential || {};
    const response = name === 'verifyRegistration' ? registrationResponse(envelope) : envelope;
    return await api[name](actor, response, {
      challengeId: context.challengeId || envelope.challengeId || envelope.response?.challengeId,
      userId: actor?.id || actor?.accountId,
      tenantId: actor?.organizationId,
      rpId: this.rpId,
      origin: this.origin,
      ...(context.options || {}),
    });
  }

  async authenticationOptions(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['authenticationOptions', 'beginAuthentication', 'createAuthenticationOptions']);
    if (!name) throw new OnboardingPersistenceError('RawNode passkey authentication-options contract is unavailable.');
    const actor = actorOf(context);
    return await api[name]({
      user: actor,
      userId: actor?.id || actor?.accountId,
      tenantId: actor?.organizationId,
      rpId: this.rpId,
      origin: this.origin,
      ...(context.options || {}),
    });
  }

  async verifyAuthentication(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['verifyAuthentication', 'finishAuthentication', 'authenticate']);
    if (!name) throw new OnboardingPersistenceError('RawNode passkey authentication verification is unavailable.');
    const actor = actorOf(context);
    const response = context.response || context.credential || {};
    const options = {
      challengeId: context.factorChallengeId || context.challengeId || response.challengeId,
      user: actor,
      userId: actor?.id || actor?.accountId,
      tenantId: actor?.organizationId,
      rpId: this.rpId,
      origin: this.origin,
      ...(context.options || {}),
    };
    if (name === 'authenticate') return await api[name](response, options);
    return await api[name](actor, response, options);
  }

  async list(context = {}) {
    const api = this.assertAvailable();
    if (!api) return [];
    const actor = actorOf(context);
    if (typeof api.listForUser === 'function') return await api.listForUser(actor);
    if (typeof api.repository?.listForUser === 'function') return await api.repository.listForUser(actor);
    if (typeof api.list === 'function') return await api.list({ userId: actor?.id || actor?.accountId });
    return [];
  }

  async health() {
    const api = this.api();
    return await api?.health?.() || { ok: Boolean(api), enabled: Boolean(api) };
  }
}

export default RawNodePasskeyBridge;
