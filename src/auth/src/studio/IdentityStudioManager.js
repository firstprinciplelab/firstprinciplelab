'use strict';

import { deepFreeze } from '../identity/support.js';

/**
 * Read-only-by-default operational control plane for RawNode Identity.
 * Mutations require explicit configuration, an authorization callback,
 * sufficient assurance, and a human-readable reason.
 */
export class IdentityStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.authResolver = typeof options.auth === 'function'
      ? options.auth
      : () => options.auth || safeResolve(this.app, 'auth');
    this.enabled = options.enabled === true;
    this.mutations = options.mutations === true;
    this.minimumAssurance = Math.max(0, Number(options.minimumAssurance ?? 2));
    this.authorize = options.authorize || null;
    this.audit = options.audit || null;
    this.logger = options.logger || safeResolve(this.app, 'logger') || console;
    this.historyLimit = Math.max(16, Number(options.historyLimit || 256));
    this.history = [];
    this.startedAt = Date.now();
  }

  auth() {
    const value = this.authResolver?.();
    if (!value) throw Object.assign(new Error('RawNode Auth is unavailable.'), { code: 'AUTH_STUDIO_AUTH_UNAVAILABLE', status: 503 });
    return value;
  }

  async doctor(options = {}) {
    const auth = this.auth();
    const [health, identity] = await Promise.all([
      auth.health?.() || null,
      auth.identity?.()?.diagnose?.(options) || null,
    ]);
    return deepFreeze({
      ok: health?.ok !== false && identity?.ok !== false,
      checkedAt: new Date().toISOString(),
      health,
      identity,
    });
  }

  async snapshot(options = {}) {
    const auth = this.auth();
    const identity = auth.identity?.();
    return deepFreeze({
      enabled: this.enabled,
      readOnly: !this.mutations,
      profile: auth.profile?.name || auth.config?.profile || null,
      configuration: options.includeConfiguration === false ? undefined : auth.configuration?.redacted?.(),
      identity: identity?.snapshot?.() || null,
      health: await auth.health?.(),
      guards: Object.keys(auth.config?.guards || {}),
      providers: Object.keys(auth.config?.providers || {}),
      policies: this.policies(),
      keys: auth.keys?.()?.list?.() || [],
      metrics: auth.metrics?.()?.snapshot?.() || null,
      audit: auth.audit?.()?.health?.() || null,
      recentOperations: Object.freeze([...this.history]),
      startedAt: this.startedAt,
    });
  }

  policies() {
    const gate = this.auth().gate?.();
    return deepFreeze({
      abilities: [...(gate?.abilities?.keys?.() || [])].sort(),
      policies: [...(gate?.policies?.keys?.() || [])].sort(),
      beforeHooks: gate?.beforeCallbacks?.length || 0,
      afterHooks: gate?.afterCallbacks?.length || 0,
      accessDelegated: !!gate?.access,
    });
  }

  async explainPolicy(ability, options = {}) {
    const auth = this.auth();
    const user = options.user || (options.userId != null ? await auth.getProvider(options.provider).retrieveById(options.userId) : null);
    const response = await auth.gate().inspect(String(ability), user, ...(options.arguments || []));
    return deepFreeze({ ability: String(ability), userId: user?.id ?? user?._id ?? null, decision: response.toJSON?.() || response });
  }

  async sessions(user, options = {}) { return await this.auth().sessions().listForUser(user, options); }
  async tokens(user, options = {}) { return await this.auth().tokens().listForUser(user, options); }
  async mfa(user) { return await this.auth().mfa().status(user); }
  keys() { return this.auth().keys().list(); }

  async rotateKey(purpose, options = {}) {
    await this._authorizeMutation('keys.rotate', options);
    const result = await this.auth().keys().rotate(purpose, options);
    await this._record('keys.rotate', { purpose: String(purpose), id: result.id, reason: options.reason });
    return result;
  }

  async revokeSession(sessionId, options = {}) {
    await this._authorizeMutation('sessions.revoke', options);
    const result = await this.auth().sessions().revoke(sessionId, options);
    await this._record('sessions.revoke', { sessionId: String(sessionId), result: !!result, reason: options.reason });
    return result;
  }

  async revokeToken(tokenId, options = {}) {
    await this._authorizeMutation('tokens.revoke', options);
    const result = await this.auth().tokens().revoke(tokenId, options.reason || 'identity_studio');
    await this._record('tokens.revoke', { tokenId: String(tokenId), result: !!result, reason: options.reason });
    return result;
  }

  async resetMfa(user, options = {}) {
    await this._authorizeMutation('mfa.reset', options);
    const result = await this.auth().mfa().disable(user, { ...options, reason: options.reason || 'identity_studio' });
    await this._record('mfa.reset', { userId: user?.id ?? user?._id ?? user, result: !!result, reason: options.reason });
    return result;
  }

  async _authorizeMutation(action, options = {}) {
    if (!this.enabled) throw Object.assign(new Error('Identity Studio is disabled.'), { code: 'AUTH_STUDIO_DISABLED', status: 503 });
    if (!this.mutations) throw Object.assign(new Error('Identity Studio mutations are disabled.'), { code: 'AUTH_STUDIO_READ_ONLY', status: 403 });
    const reason = String(options.reason || '').trim();
    if (reason.length < 4) throw Object.assign(new Error('Identity Studio mutations require a reason.'), { code: 'AUTH_STUDIO_REASON_REQUIRED', status: 422 });
    const assurance = Number(options.assuranceLevel ?? options.principal?.assurance?.level ?? 0);
    if (assurance < this.minimumAssurance) throw Object.assign(new Error('Recent multi-factor assurance is required.'), { code: 'AUTH_STUDIO_ASSURANCE_REQUIRED', status: 403 });
    if (typeof this.authorize === 'function') {
      const allowed = await this.authorize(action, options);
      if (allowed === false || allowed?.allowed === false) throw Object.assign(new Error('Identity Studio operation is unauthorized.'), { code: 'AUTH_STUDIO_UNAUTHORIZED', status: 403 });
    }
    return true;
  }

  async _record(action, details) {
    const record = deepFreeze({ action, at: new Date().toISOString(), ...details });
    this.history.push(record);
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    await this.audit?.record?.(`auth:studio:${action}`, details, { severity: 'high', critical: true });
    return record;
  }

  close() { this.history.length = 0; }
}

function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
export default IdentityStudioManager;
