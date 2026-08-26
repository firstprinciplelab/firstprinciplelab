'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { OneTimeCredentialStore } from '../stores/OneTimeCredentialStore.js';
import { deepFreeze } from '../support.js';

export class PasswordBroker {
  constructor(options = {}) {
    if (!options.hasher) throw new TypeError('PasswordBroker requires a hasher.');
    this.hasher = options.hasher;
    this.ownsCredentials = options.ownsCredentials ?? !options.credentials;
    this.credentials = options.credentials || new OneTimeCredentialStore({ hasher: this.hasher, ttl: options.ttl || '30m', prefix: options.prefix || 'auth:password-reset:' });
    this.sessions = options.sessions || null;
    this.tokens = options.tokens || null;
    this.remember = options.remember || null;
    this.audit = options.audit || null;
    this.options = Object.freeze({
      ttl: options.ttl || '30m',
      tokenBytes: Number(options.tokenBytes || 32),
      invalidateSessions: options.invalidateSessions !== false,
      revokeTokens: options.revokeTokens !== false,
      history: Number(options.history || 0),
      passwordField: options.passwordField || 'password_hash',
      securityStampField: options.securityStampField || 'security_stamp',
    });
  }

  async issue(user, options = {}) {
    const id = authId(user);
    if (id == null) throw new TypeError('Password reset requires a user identifier.');
    const issued = await this.credentials.issue('password-reset', id, { ttl: options.ttl || this.options.ttl, bytes: options.bytes || this.options.tokenBytes, metadata: { tenantId: options.tenantId || null, requestedAt: new Date().toISOString() } });
    await this.audit?.record?.('auth:password:reset-issued', { userId: String(id), requestId: options.requestId || null });
    return issued;
  }

  async reset(token, password, options = {}) {
    const consumed = await this.credentials.consume('password-reset', token);
    if (!consumed.ok) return deepFreeze({ ok: false, reason: consumed.reason });
    const provider = options.provider;
    if (!provider) throw new TypeError('PasswordBroker.reset() requires options.provider.');
    const user = options.user || await provider.retrieveById(consumed.subjectId);
    if (!user) return deepFreeze({ ok: false, reason: 'user_missing' });
    const hash = await this.hasher.hash(password);
    if (typeof provider.updatePasswordHash === 'function') await provider.updatePasswordHash(user, hash, options);
    else if (typeof provider.updateUser === 'function') await provider.updateUser(user, { [this.options.passwordField]: hash }, options);
    else throw new TypeError('User provider cannot update password hashes.');
    if (typeof provider.rotateSecurityStamp === 'function') await provider.rotateSecurityStamp(user, options);
    if (this.options.invalidateSessions) await this.sessions?.revokeForUser?.(authId(user), { except: options.exceptSessionId, reason: 'password_reset' });
    if (this.options.revokeTokens) await this.tokens?.revokeForUser?.(user, 'password_reset');
    await this.remember?.revokeForUser?.(user, 'password_reset');
    await this.audit?.record?.('auth:password:reset-completed', { userId: String(authId(user)), requestId: options.requestId || null });
    return deepFreeze({ ok: true, user, sessionsInvalidated: this.options.invalidateSessions, tokensRevoked: this.options.revokeTokens });
  }

  async confirm(user, password, options = {}) {
    const provider = options.provider;
    if (!provider) throw new TypeError('PasswordBroker.confirm() requires options.provider.');
    const ok = await provider.validateCredentials(user, { password }, options);
    if (ok && options.session) {
      const key = options.sessionKey || 'auth_password_confirmed_at';
      if (typeof options.session.set === 'function') await options.session.set(key, Date.now());
      else options.session[key] = Date.now();
    }
    return ok;
  }

  async close() { if (this.ownsCredentials) await this.credentials.close?.(); }
}

export default PasswordBroker;
