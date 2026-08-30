

'use strict';

import { OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';

function actorOf(context = {}) { return context.actor || context.user || context.principal || context; }
function codeOf(context = {}) { return String(context.response?.code || context.code || context.response || '').trim(); }
function method(api, names) { return names.find((name) => typeof api?.[name] === 'function'); }
function capability(owner, name) {
  const value = owner?.[name];
  return typeof value === 'function' ? value.call(owner) : value || null;
}

export class RawNodeMfaBridge {
  constructor(auth, options = {}) { this.auth = auth; this.required = options.required === true; }
  api() { return capability(this.auth, 'mfa'); }
  assertAvailable() {
    const api = this.api();
    if (!api && this.required) throw new OnboardingPersistenceError('RawNode Auth MFA capability is required but unavailable.');
    return api;
  }

  async beginEnrollment(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['beginEnrollment', 'enroll', 'createEnrollment']);
    if (!name) throw new OnboardingPersistenceError('RawNode MFA enrollment contract is unavailable.');
    return await api[name](actorOf(context), context.options || {});
  }

  async verifyEnrollment(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['verifyEnrollment', 'confirmEnrollment', 'confirm', 'verify']);
    if (!name) throw new OnboardingPersistenceError('RawNode MFA enrollment verification is unavailable.');
    return await api[name](actorOf(context), codeOf(context), context.options || {});
  }

  async challenge(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['challenge', 'beginChallenge', 'createChallenge']);
    if (!name) return { methods: ['totp', 'recovery-code'] };
    return await api[name](actorOf(context), context.options || {});
  }

  async verifyChallenge(context = {}) {
    const api = this.assertAvailable();
    const name = method(api, ['verifyChallenge', 'verifyDetailed', 'verify', 'authenticate']);
    if (!name) throw new OnboardingPersistenceError('RawNode MFA challenge verification is unavailable.');
    return await api[name](actorOf(context), codeOf(context), context.options || {});
  }

  async list(context = {}) {
    const api = this.assertAvailable();
    if (!api) return [];
    const actor = actorOf(context);
    if (typeof api.status === 'function') {
      const status = await api.status(actor);
      return status ? [status] : [];
    }
    if (typeof api.list === 'function') return await api.list({ userId: actor?.id || actor?.accountId });
    return [];
  }

  async health() {
    const api = this.api();
    return await api?.health?.() || { ok: Boolean(api), enabled: Boolean(api) };
  }
}

export default RawNodeMfaBridge;
