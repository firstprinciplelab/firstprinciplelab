'use strict';

import { Guard } from './guard.js';
import { authId } from '../contracts/authenticatable.js';
import { appendSetCookie, readCookie, serializeCookie } from '../support.js';
import { AuthPrincipal } from '../identity/principal/AuthPrincipal.js';
import { AuthenticationResult } from '../identity/results/AuthenticationResult.js';

export class SessionGuard extends Guard {
  constructor(name, provider, session, options = {}) {
    super();
    this.name = name;
    this.provider = provider;
    this.session = session;
    this.options = options || {};
    this.currentUser = null;
    this.currentPrincipal = null;
    this.lastAuthenticationResult = null;
    this.viaRememberToken = false;
    this.sessionKey = this.options.sessionKey || this.getName();
    this.remember = this.options.rememberRepository || null;
    this.identity = this.options.identity || this.options.identityPlatform || null;
    this.sessions = this.options.sessions || this.identity?.sessions || null;
    this.req = this.options.req || this.options.request || null;
    this.res = this.options.res || this.options.response || null;
    this._resolved = false;
    this._userPromise = null;
    this._assurance = null;
  }

  async hasCredentials() {
    const id = await this._sessionGet(this.sessionKey);
    if (id !== undefined && id !== null && id !== '') return true;
    if (!this.remember || this.options.remember === false) return false;
    return !!readCookie(this.req?.headers?.cookie, this.cookieName());
  }

  async user() {
    if (this._resolved) return this.currentUser;
    if (this._userPromise) return await this._userPromise;
    this._userPromise = this._resolveUser().finally(() => { this._userPromise = null; });
    return await this._userPromise;
  }

  async _resolveUser() {
    const id = await this._sessionGet(this.sessionKey);
    if (id !== undefined && id !== null && id !== '') {
      const user = await this.provider.retrieveById(id, this._operationContext());
      if (user) {
        const assurance = await this._loadSessionAssurance();
        this._acceptUser(user, { mechanism: 'session', methods: ['session'], assurance });
        await this.sessions?.touch?.(this.session, this.currentPrincipal, { tenantId: this._tenantId(), guard: this.name });
        return user;
      }
      if (this.options.clearInvalidSessionIdentity === true) await this._sessionRemove(this.sessionKey);
    }

    if (this.remember && this.options.remember !== false) {
      const cookie = readCookie(this.req?.headers?.cookie, this.cookieName());
      if (cookie) {
        const consumed = await this.remember.consumeAndRotate?.(cookie, { req: this.req, rotate: true, ttl: this.options.rememberTtl || this.options.rememberTTL || '30d' })
          ?? await this.remember.consume(cookie, { req: this.req, rotate: true });
        if (consumed?.userId) {
          const user = await this.provider.retrieveById(consumed.userId, this._operationContext());
          if (user) {
            this.viaRememberToken = true;
            await this.login(user, false, { regenerate: true, issueRememberToken: false, mechanism: 'remember', methods: ['remember'] });
            if (consumed.replacement?.token || consumed.token) this._setRememberCookie(consumed.replacement || consumed);
            this._acceptUser(user, { mechanism: 'remember', methods: ['remember'], assurance: 'single-factor', tokenId: consumed.replacement?.tokenId || consumed.tokenId, tokenFamilyId: consumed.familyId });
            return this.currentUser;
          }
          await this.remember.revoke?.(consumed.replacement?.token || consumed.token || consumed.tokenId, 'user_missing');
        }
      }
    }

    this.currentUser = null;
    this.currentPrincipal = AuthPrincipal.guest({ guard: this.name, mechanism: 'session', tenantId: this._tenantId(), requestId: this.req?.id || this.req?.requestId || null });
    this.lastAuthenticationResult = AuthenticationResult.guest({ guard: this.name, principal: this.currentPrincipal });
    this._resolved = true;
    return null;
  }

  async attempt(credentials = {}, remember = false) {
    if (this.identity?.authenticatePassword) {
      const result = await this.identity.authenticatePassword(this.provider, credentials, this._operationContext(), { guard: this.name, mechanism: 'password' });
      this.lastAuthenticationResult = result;
      if (!result.authenticated) return false;
      await this.login(result.user, remember, { principal: result.principal, result, mechanism: 'password', methods: ['password'] });
      return true;
    }
    const user = await this.provider.retrieveByCredentials(credentials, this._operationContext());
    if (!user) return false;
    const ok = await this.provider.validateCredentials(user, credentials, this._operationContext());
    if (!ok) return false;
    await this.login(user, remember, { mechanism: 'password', methods: ['password'] });
    return true;
  }

  async login(user, remember = false, internal = {}) {
    if (!user) throw new Error('SessionGuard.login(user) requires a user.');
    if (internal.regenerate !== false && typeof this.session?.regenerate === 'function') await this.session.regenerate();
    const id = authId(user);
    if (id == null) throw new Error('SessionGuard.login(user): an authentication identifier is required.');
    await this._sessionSet(this.sessionKey, String(id));
    await this._sessionSet(`${this.sessionKey}_authenticated_at`, Date.now());
    if (internal.assurance != null) {
      this._assurance = internal.assurance?.level ?? internal.assurance;
      await this._sessionSet(`${this.sessionKey}_assurance`, this._assurance);
    } else if (internal.principal?.assurance != null) {
      this._assurance = internal.principal.assurance?.level ?? internal.principal.assurance;
      await this._sessionSet(`${this.sessionKey}_assurance`, this._assurance);
    }
    this._acceptUser(user, {
      principal: internal.principal,
      result: internal.result,
      mechanism: internal.mechanism || 'session',
      methods: internal.methods || [internal.mechanism || 'session'],
      assurance: internal.assurance || internal.principal?.assurance || 'single-factor',
    });

    await this.sessions?.register?.(this.session, this.currentPrincipal, {
      tenantId: this._tenantId(),
      guard: this.name,
      deviceId: internal.deviceId || this.req?.deviceId || null,
      authLevel: this.currentPrincipal?.assurance?.level || 1,
      methods: this.currentPrincipal?.methods || [],
    });

    if (remember && this.remember && internal.issueRememberToken !== false) {
      const issued = await this.remember.create(user, { req: this.req, ttl: this.options.rememberTtl || this.options.rememberTTL || '30d', metadata: { guard: this.name, tenantId: this._tenantId() } });
      this._setRememberCookie(issued);
    }
    return this;
  }

  async logout() {
    const user = this.currentUser || await this.user().catch(() => null);
    const sessionId = this._sessionId();
    this.currentUser = null;
    this.currentPrincipal = AuthPrincipal.guest({ guard: this.name, mechanism: 'session' });
    this.lastAuthenticationResult = AuthenticationResult.guest({ guard: this.name, principal: this.currentPrincipal });
    this.viaRememberToken = false;
    this._resolved = true;
    this._userPromise = null;
    await this._sessionRemove(this.sessionKey);
    await this._sessionRemove(`${this.sessionKey}_authenticated_at`);
    await this._sessionRemove(`${this.sessionKey}_assurance`);
    this._assurance = null;

    if (this.remember) {
      const raw = readCookie(this.req?.headers?.cookie, this.cookieName());
      if (raw) await this.remember.revoke(raw, 'logout');
      this._expireRememberCookie();
    }
    if (sessionId) await this.sessions?.revoke?.(sessionId, { reason: 'logout' });
    else if (user && this.options.destroySessionOnLogout) await this.sessions?.revokeForUser?.(user, { reason: 'logout', exceptSessionId: null });

    if (this.options.destroySessionOnLogout && typeof this.session?.destroy === 'function') await this.session.destroy();
    else if (typeof this.session?.regenerate === 'function') await this.session.regenerate();
    return this;
  }

  async logoutOtherDevices(user = null) {
    const target = user || await this.user();
    if (!target) return false;
    const exceptSessionId = this._sessionId();
    await this.sessions?.revokeForUser?.(target, { exceptSessionId, reason: 'logout_other_devices' });
    if (this.remember) await this.remember.revokeForUser(target, 'logout_other_devices');
    return true;
  }

  async validate(credentials = {}) {
    if (this.identity?.authenticatePassword) return (await this.identity.authenticatePassword(this.provider, credentials, this._operationContext(), { guard: this.name, validateOnly: true })).authenticated;
    const user = await this.provider.retrieveByCredentials(credentials, this._operationContext());
    return user ? this.provider.validateCredentials(user, credentials, this._operationContext()) : false;
  }

  async setUser(user) {
    if (user) this._acceptUser(user, { mechanism: 'manual', methods: ['manual'], assurance: 'single-factor' });
    else {
      this.currentUser = null;
      this.currentPrincipal = AuthPrincipal.guest({ guard: this.name });
      this.lastAuthenticationResult = AuthenticationResult.guest({ guard: this.name, principal: this.currentPrincipal });
      this._resolved = true;
      this._userPromise = null;
    }
    return this;
  }

  forgetUser() { this.currentUser = null; this.currentPrincipal = null; this.lastAuthenticationResult = null; this.viaRememberToken = false; this._resolved = false; this._userPromise = null; return this; }
  async principal() { if (!this._resolved) await this.user(); return this.currentPrincipal || (this.currentUser ? this._buildPrincipal(this.currentUser, {}) : AuthPrincipal.guest({ guard: this.name })); }
  async result() { if (!this._resolved) await this.user(); return this.lastAuthenticationResult || ((await this.principal()).authenticated ? AuthenticationResult.authenticated(await this.principal()) : AuthenticationResult.guest({ guard: this.name })); }
  viaRemember() { return this.viaRememberToken; }
  getName() { return `login_${this.name}`; }
  cookieName() { return this.remember?.cookieName || this.options.rememberCookie || 'rawnode_remember'; }

  _acceptUser(user, input = {}) {
    this.currentUser = user;
    this.currentPrincipal = input.principal instanceof AuthPrincipal ? input.principal : this._buildPrincipal(user, input);
    this.lastAuthenticationResult = input.result instanceof AuthenticationResult ? input.result : AuthenticationResult.authenticated(this.currentPrincipal, { guard: this.name, mechanism: this.currentPrincipal.mechanism });
    this._resolved = true;
    this._userPromise = null;
    return user;
  }

  _buildPrincipal(user, input = {}) {
    return AuthPrincipal.fromUser(user, {
      guard: this.name,
      mechanism: input.mechanism || 'session',
      methods: input.methods || [input.mechanism || 'session'],
      assurance: input.assurance || this._sessionAssurance(),
      tenantId: this._tenantId(),
      teamId: this.req?.teamId ?? this.req?.team_id ?? null,
      sessionId: this._sessionId(),
      deviceId: input.deviceId || this.req?.deviceId || null,
      tokenId: input.tokenId || null,
      tokenFamilyId: input.tokenFamilyId || null,
      requestId: this.req?.id || this.req?.requestId || null,
    });
  }

  _setRememberCookie(issued) {
    if (!issued?.token) return false;
    const expiresAt = issued.expiresAt || issued.expires_at;
    const cookie = serializeCookie(this.cookieName(), issued.token, {
      maxAge: expiresAt ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)) : undefined,
      expires: expiresAt ? new Date(expiresAt) : undefined,
      httpOnly: true,
      secure: this.options.rememberSecure ?? this.options.cookie?.secure ?? false,
      sameSite: this.options.rememberSameSite || this.options.cookie?.sameSite || 'Lax',
      path: this.options.rememberPath || '/',
      domain: this.options.rememberDomain || this.options.cookie?.domain,
      priority: this.options.rememberPriority || this.options.cookie?.priority,
    });
    appendSetCookie(this.res, cookie);
    return true;
  }

  _expireRememberCookie() {
    appendSetCookie(this.res, serializeCookie(this.cookieName(), '', {
      maxAge: 0, expires: new Date(0), path: this.options.rememberPath || '/', httpOnly: true,
      secure: this.options.rememberSecure ?? this.options.cookie?.secure ?? false,
      sameSite: this.options.rememberSameSite || this.options.cookie?.sameSite || 'Lax',
      domain: this.options.rememberDomain || this.options.cookie?.domain,
    }));
  }

  _operationContext() { return { req: this.req, request: this.req, res: this.res, response: this.res, session: this.session, signal: this.req?.signal, tenantId: this._tenantId(), teamId: this.req?.teamId ?? this.req?.team_id ?? null, guard: this.name }; }
  _tenantId() { return this.req?.tenantId ?? this.req?.tenant_id ?? this.req?.tenant?.id ?? null; }
  _sessionId() { return this.session?.id || this.session?.sessionId || this.session?._id || null; }
  _sessionAssurance() {
    const value = this._assurance ?? this.session?.[`${this.sessionKey}_assurance`];
    return value == null ? 'single-factor' : Number(value);
  }
  async _loadSessionAssurance() {
    const value = await this._sessionGet(`${this.sessionKey}_assurance`);
    this._assurance = value == null ? null : Number(value);
    return this._sessionAssurance();
  }

  async _sessionGet(key) { if (typeof this.session?.get === 'function') return await this.session.get(key); return this.session?.[key]; }
  async _sessionSet(key, value) { if (typeof this.session?.set === 'function') return await this.session.set(key, value); if (this.session) this.session[key] = value; return value; }
  async _sessionRemove(key) { if (typeof this.session?.remove === 'function') return await this.session.remove(key); if (typeof this.session?.delete === 'function') return await this.session.delete(key); if (this.session) delete this.session[key]; return true; }
}

export default SessionGuard;
