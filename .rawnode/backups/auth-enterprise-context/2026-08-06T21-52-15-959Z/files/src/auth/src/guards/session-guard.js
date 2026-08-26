'use strict';

import { Guard } from './guard.js';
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
  }

  async user() {
    if (this.currentUser) return this.currentUser;

    const id = this.session?.get?.(this.sessionKey);
    if (id) {
      this.currentUser = await this.provider.retrieveById(id);
      if (this.currentUser) return this.currentUser;
    }

    if (this.remember && this.options.remember !== false) {
      const cookie = readCookie(this.req?.headers?.cookie, this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember');
      if (cookie) {
        const consumed = await this.remember.consume(cookie, { req: this.req, rotate: true });
        if (consumed?.userId) {
          const user = await this.provider.retrieveById(consumed.userId);
          if (user) {
            await this.login(user, true);
            this.viaRememberToken = true;
            return this.currentUser;
          }
        }
      }
    }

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

  async login(user, remember = false) {
    if (!user) throw new Error('SessionGuard.login(user) requires a user.');
    if (typeof this.session?.regenerate === 'function') await this.session.regenerate();
    const id = user.id ?? user._id;
    if (id == null) throw new Error('SessionGuard.login(user): user.id (or user._id) is required.');
    await this.session?.set?.(this.sessionKey, String(id));
    this.currentUser = user;

    if (remember && this.remember) {
      const issued = await this.remember.create(user, { req: this.req, ttl: this.options.rememberTtl || this.options.rememberTTL || '30d' });
      const cookie = serializeCookie(this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember', issued.token, {
        maxAge: Math.floor((new Date(issued.expiresAt).getTime() - Date.now()) / 1000),
        httpOnly: true,
        secure: this.options.rememberSecure ?? this.options.cookie?.secure ?? false,
        sameSite: this.options.rememberSameSite || this.options.cookie?.sameSite || 'Lax',
        path: this.options.rememberPath || '/',
      });
      appendSetCookie(this.res, cookie);
    }

    return this;
  }

  async logout() {
    this.currentUser = null;
    await this.session?.remove?.(this.sessionKey);

    if (this.remember) {
      const cookieName = this.remember.cookieName || this.options.rememberCookie || 'rawnode_remember';
      const raw = readCookie(this.req?.headers?.cookie, cookieName);
      if (raw) await this.remember.revoke(raw, 'logout');
      appendSetCookie(this.res, serializeCookie(cookieName, '', { maxAge: 0, path: '/', httpOnly: true, sameSite: 'Lax' }));
    }

    if (this.options.destroySessionOnLogout && typeof this.session?.destroy === 'function') await this.session.destroy();
    else if (typeof this.session?.regenerate === 'function') await this.session.regenerate();
  }

  async logoutOtherDevices(user) {
    if (this.remember) await this.remember.revokeForUser(user, 'logout_other_devices');
  }

  async validate(credentials = {}) {
    const user = await this.provider.retrieveByCredentials(credentials);
    return user ? this.provider.validateCredentials(user, credentials) : false;
  }

  async setUser(user) { this.currentUser = user; return this; }
  viaRemember() { return this.viaRememberToken; }
  getName() { return `login_${this.name}`; }
}
