'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { OneTimeCredentialStore } from '../stores/OneTimeCredentialStore.js';
import { deepFreeze } from '../support.js';

export class EmailVerificationBroker {
  constructor(options = {}) {
    if (!options.hasher) throw new TypeError('EmailVerificationBroker requires a hasher.');
    this.hasher = options.hasher;
    this.ownsCredentials = options.ownsCredentials ?? !options.credentials;
    this.credentials = options.credentials || new OneTimeCredentialStore({ hasher: this.hasher, ttl: options.ttl || '24h', prefix: options.prefix || 'auth:email-verification:' });
    this.audit = options.audit || null;
    this.options = Object.freeze({
      ttl: options.ttl || '24h',
      tokenBytes: Number(options.tokenBytes || 32),
      verifiedAtField: options.verifiedAtField || 'email_verified_at',
      emailField: options.emailField || 'email',
      securityStampField: options.securityStampField || 'security_stamp',
    });
  }

  async issue(user, options = {}) {
    const id = authId(user);
    if (id == null) throw new TypeError('Email verification requires a user identifier.');
    const email = options.email || user?.[this.options.emailField] || null;
    const issued = await this.credentials.issue('email-verification', id, {
      ttl: options.ttl || this.options.ttl,
      bytes: options.bytes || this.options.tokenBytes,
      metadata: { emailHash: email ? this.hasher.tokenHash(String(email).toLowerCase(), { method: 'sha256' }) : null, requestedAt: new Date().toISOString() },
    });
    await this.audit?.record?.('auth:email:verification-issued', { userId: String(id), requestId: options.requestId || null });
    return issued;
  }

  async verify(token, options = {}) {
    const consumed = await this.credentials.consume('email-verification', token);
    if (!consumed.ok) return deepFreeze({ ok: false, reason: consumed.reason });
    const provider = options.provider;
    if (!provider) throw new TypeError('EmailVerificationBroker.verify() requires options.provider.');
    const user = options.user || await provider.retrieveById(consumed.subjectId);
    if (!user) return deepFreeze({ ok: false, reason: 'user_missing' });
    const email = options.email || user?.[this.options.emailField] || null;
    const expected = consumed.metadata?.emailHash;
    if (expected && email && !this.hasher.secureCompare(expected, this.hasher.tokenHash(String(email).toLowerCase(), { method: 'sha256' }))) {
      return deepFreeze({ ok: false, reason: 'email_changed' });
    }
    const changes = { [this.options.verifiedAtField]: new Date() };
    if (typeof provider.updateUser === 'function') await provider.updateUser(user, changes, options);
    else Object.assign(user, changes);
    if (typeof provider.rotateSecurityStamp === 'function') await provider.rotateSecurityStamp(user, options);
    await this.audit?.record?.('auth:email:verified', { userId: String(authId(user)), requestId: options.requestId || null });
    return deepFreeze({ ok: true, user });
  }

  async close() { if (this.ownsCredentials) await this.credentials.close?.(); }
}

export default EmailVerificationBroker;
