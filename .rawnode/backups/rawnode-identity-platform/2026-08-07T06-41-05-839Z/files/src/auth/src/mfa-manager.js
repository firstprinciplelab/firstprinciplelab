'use strict';

import { TwoFactor } from './two-factor.js';
import { authId } from './contracts/authenticatable.js';

export class MfaManager {
  constructor({ twoFactor = new TwoFactor(), hasher, provider = null, store = null, issuer = 'RawNode', recoveryCodeCount = 8 } = {}) {
    this.twoFactor = twoFactor;
    this.hasher = hasher;
    this.provider = provider;
    this.store = store || new MemoryMfaStore();
    this.issuer = issuer;
    this.recoveryCodeCount = recoveryCodeCount;
  }

  async enroll(user, { label = null } = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:mfa] user id is required');
    const secret = this.twoFactor.generateSecret();
    const provisioningUri = this.twoFactor.generateUrl(label || `${this.issuer}:${user.email || userId}`, secret);
    const recoveryCodes = await this.generateRecoveryCodes();
    await this.store.put(userId, {
      enabled: false,
      pending_secret: secret,
      secret: null,
      recovery_hashes: recoveryCodes.map((c) => this.hashRecoveryCode(c)),
      confirmed_at: null,
      updated_at: new Date(),
    });
    return { secret, provisioningUri, recoveryCodes };
  }

  async confirm(user, code) {
    const userId = authId(user);
    const rec = await this.store.get(userId);
    if (!rec?.pending_secret) return false;
    if (!this.twoFactor.verify(String(code || ''), rec.pending_secret)) return false;
    await this.store.put(userId, { ...rec, enabled: true, secret: rec.pending_secret, pending_secret: null, confirmed_at: new Date(), updated_at: new Date() });
    return true;
  }

  async isEnabled(user) {
    const rec = await this.store.get(authId(user));
    return !!(rec?.enabled && rec?.secret);
  }

  async verify(user, code) {
    const userId = authId(user);
    const rec = await this.store.get(userId);
    if (!rec?.enabled || !rec.secret) return false;
    const value = String(code || '').replace(/\s+/g, '');
    if (this.twoFactor.verify(value, rec.secret)) return true;
    return this.verifyRecoveryCode(userId, value, rec);
  }

  async disable(user) {
    await this.store.delete(authId(user));
  }

  async regenerateRecoveryCodes(user) {
    const userId = authId(user);
    const rec = await this.store.get(userId);
    if (!rec) return [];
    const codes = await this.generateRecoveryCodes();
    await this.store.put(userId, { ...rec, recovery_hashes: codes.map((c) => this.hashRecoveryCode(c)), updated_at: new Date() });
    return codes;
  }

  async generateRecoveryCodes(count = this.recoveryCodeCount) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = await this.hasher.generateToken(4, 'hex');
      const b = await this.hasher.generateToken(4, 'hex');
      out.push(`${a}-${b}`);
    }
    return out;
  }

  hashRecoveryCode(code) {
    return this.hasher.tokenHash(String(code || '').replace(/\s+/g, '').toLowerCase(), { method: 'hmac-sha256' });
  }

  async verifyRecoveryCode(userId, code, rec) {
    if (!Array.isArray(rec?.recovery_hashes) || rec.recovery_hashes.length === 0) return false;
    const hash = this.hashRecoveryCode(code);
    const idx = rec.recovery_hashes.findIndex((h) => this.hasher.secureCompare(h, hash));
    if (idx === -1) return false;
    const next = rec.recovery_hashes.slice();
    next.splice(idx, 1);
    await this.store.put(userId, { ...rec, recovery_hashes: next, updated_at: new Date() });
    return true;
  }
}

export class MemoryMfaStore {
  constructor() { this.map = new Map(); }
  async get(userId) { return userId == null ? null : (this.map.get(String(userId)) || null); }
  async put(userId, value) { if (userId != null) this.map.set(String(userId), value); }
  async delete(userId) { if (userId != null) this.map.delete(String(userId)); }
}
