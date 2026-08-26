'use strict';

import { Guard } from './guard.js';
import { authId } from '../contracts/authenticatable.js';
import { appendSetCookie, readCookie, serializeCookie } from '../support.js';

export class SessionGuard extends Guard {
  constructor(name, provider, session, options = {}) {
    super();
    this.name = name;
    this.provider = provider;
    this.session = session;
    this.options = options || {};
    this.currentUser = null;
    this.viaRememberToken = false;
    this.sessionKey = this.options.sessionKey || this.getName();
    this.remember = this.options.rememberRepository || null;
    this.req = this.options.req || this.options.request || null;
    this.res = this.options.res || this.options.response || null;
    this._resolved = false;
    this._userPromise = null;
  }

  async hasCredentials() {
    const id = await this._sessionGet(this.sessionKey);
    if (id !== undefined && id !== null && id !== '') return true;
    if (!this.remember || this.options.remember === false) return false;
    return !!readCookie(
      this.req?.headers?.cookie,
      this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember',
    );
  }

  async user() {
    if (this._resolved) return this.currentUser;
    if (this._userPromise) return await this._userPromise;

    this._userPromise = this._resolveUser().finally(() => {
      this._userPromise = null;
    });
    return await this._userPromise;
  }

  async _resolveUser() {
    const id = await this._sessionGet(this.sessionKey);
    if (id !== undefined && id !== null && id !== '') {
      const user = await this.provider.retrieveById(id);
      if (user) {
        this.currentUser = user;
        this._resolved = true;
        return user;
      }

      if (this.options.clearInvalidSessionIdentity === true) {
        await this._sessionRemove(this.sessionKey);
      }
    }

    if (this.remember && this.options.remember !== false) {
      const cookie = readCookie(
        this.req?.headers?.cookie,
        this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember',
      );
      if (cookie) {
        const consumed = await this.remember.consume(cookie, { req: this.req, rotate: true });
        if (consumed?.userId) {
          const user = await this.provider.retrieveById(consumed.userId);
          if (user) {
            this.viaRememberToken = true;
            await this.login(user, true, { regenerate: true, issueRememberToken: false });
            this._resolved = true;
            return this.currentUser;
          }
        }
      }
    }

    this.currentUser = null;
    this._resolved = true;
    return null;
  }

  async attempt(credentials = {}, remember = false) {
    const user = await this.provider.retrieveByCredentials(credentials);
    if (!user) return false;
    const ok = await this.provider.validateCredentials(user, credentials);
    if (!ok) return false;
    await this.login(user, remember);
    return true;
  }

  async login(user, remember = false, internal = {}) {
    if (!user) throw new Error('SessionGuard.login(user) requires a user.');
    if (internal.regenerate !== false && typeof this.session?.regenerate === 'function') await this.session.regenerate();
    const id = authId(user);
    if (id == null) throw new Error('SessionGuard.login(user): an authentication identifier is required.');
    await this._sessionSet(this.sessionKey, String(id));
    this.currentUser = user;
    this._resolved = true;
    this._userPromise = null;

    if (remember && this.remember && internal.issueRememberToken !== false) {
      const issued = await this.remember.create(user, {
        req: this.req,
        ttl: this.options.rememberTtl || this.options.rememberTTL || '30d',
      });
      const cookie = serializeCookie(
        this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember',
        issued.token,
        {
          maxAge: Math.max(0, Math.floor((new Date(issued.expiresAt).getTime() - Date.now()) / 1000)),
          httpOnly: true,
          secure: this.options.rememberSecure ?? this.options.cookie?.secure ?? false,
          sameSite: this.options.rememberSameSite || this.options.cookie?.sameSite || 'Lax',
          path: this.options.rememberPath || '/',
        },
      );
      appendSetCookie(this.res, cookie);
    }

    return this;
  }

  async logout() {
    this.currentUser = null;
    this.viaRememberToken = false;
    this._resolved = true;
    this._userPromise = null;
    await this._sessionRemove(this.sessionKey);

    if (this.remember) {
      const cookieName = this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember';
      const raw = readCookie(this.req?.headers?.cookie, cookieName);
      if (raw) await this.remember.revoke(raw, 'logout');
      appendSetCookie(this.res, serializeCookie(cookieName, '', {
        maxAge: 0,
        path: '/',
        httpOnly: true,
        secure: this.options.rememberSecure ?? this.options.cookie?.secure ?? false,
        sameSite: this.options.rememberSameSite || this.options.cookie?.sameSite || 'Lax',
      }));
    }

    if (this.options.destroySessionOnLogout && typeof this.session?.destroy === 'function') await this.session.destroy();
    else if (typeof this.session?.regenerate === 'function') await this.session.regenerate();
    return this;
  }

  async logoutOtherDevices(user) {
    if (this.remember) await this.remember.revokeForUser(user, 'logout_other_devices');
  }

  async validate(credentials = {}) {
    const user = await this.provider.retrieveByCredentials(credentials);
    return user ? this.provider.validateCredentials(user, credentials) : false;
  }

  async setUser(user) {
    this.currentUser = user || null;
    this._resolved = true;
    this._userPromise = null;
    return this;
  }

  forgetUser() {
    this.currentUser = null;
    this.viaRememberToken = false;
    this._resolved = false;
    this._userPromise = null;
    return this;
  }

  viaRemember() { return this.viaRememberToken; }
  getName() { return `login_${this.name}`; }

  async _sessionGet(key) {
    if (typeof this.session?.get === 'function') return await this.session.get(key);
    return this.session?.[key];
  }

  async _sessionSet(key, value) {
    if (typeof this.session?.set === 'function') return await this.session.set(key, value);
    if (this.session) this.session[key] = value;
    return value;
  }

  async _sessionRemove(key) {
    if (typeof this.session?.remove === 'function') return await this.session.remove(key);
    if (typeof this.session?.delete === 'function') return await this.session.delete(key);
    if (this.session) delete this.session[key];
    return true;
  }
}
