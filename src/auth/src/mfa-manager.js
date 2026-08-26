'use strict';

import { TwoFactor } from './two-factor.js';
import { authId } from './contracts/authenticatable.js';
import { futureDate } from './support.js';

/**
 * Multi-factor manager with atomic recovery-code consumption, TOTP replay
 * prevention, expiring enrollment, audit hooks, and optional factor registry.
 */
export class MfaManager {
  constructor(options = {}) {
    this.twoFactor = options.twoFactor || new TwoFactor(options.totp || {});
    this.hasher = options.hasher;
    if (!this.hasher) throw new TypeError('MfaManager requires a hasher.');
    this.provider = options.provider || null;
    this.ownsStore = options.ownsStore ?? !options.store;
    this.store = options.store || new MemoryMfaStore();
    this.factors = options.factors || options.factorRegistry || null;
    this.challenges = options.challenges || null;
    this.trustedDevices = options.trustedDevices || null;
    this.issuer = options.issuer || 'RawNode';
    this.recoveryCodeCount = Math.max(1, Number(options.recoveryCodeCount || 8));
    this.pendingTtl = options.pendingTtl || '15m';
    this.audit = options.audit || null;
    this.metrics = options.metrics || null;
    this.locks = new Map();
  }

  async enroll(user, options = {}) {
    const userId = authId(user);
    if (userId == null) throw new Error('[auth:mfa] user id is required');
    const secret = this.twoFactor.generateSecret();
    const provisioningUri = this.twoFactor.generateUrl(options.label || `${this.issuer}:${user?.email || userId}`, secret, { issuer: options.issuer || this.issuer });
    const recoveryCodes = await this.generateRecoveryCodes(options.recoveryCodeCount || this.recoveryCodeCount);
    const record = {
      enabled: false,
      pending_secret: await this._encrypt(secret, { userId: String(userId), state: 'pending' }),
      pending_expires_at: futureDate(options.pendingTtl || this.pendingTtl),
      secret: null,
      recovery_hashes: recoveryCodes.map((code) => this.hashRecoveryCode(code)),
      confirmed_at: null,
      last_totp_counter: null,
      last_used_at: null,
      updated_at: new Date(),
      version: 2,
    };
    await this.store.put(userId, record);
    await this.audit?.record?.('auth:mfa:enrollment-started', { userId: String(userId), tenantId: options.tenantId || null });
    this.metrics?.inc?.('mfa_enrollment_started_total');
    return { secret, provisioningUri, recoveryCodes, expiresAt: record.pending_expires_at };
  }

  async confirm(user, code, options = {}) {
    const userId = authId(user);
    if (userId == null) return false;
    return await this._withLock(String(userId), async () => {
      const record = await this.store.get(userId);
      if (!record?.pending_secret || (record.pending_expires_at && new Date(record.pending_expires_at).getTime() <= Date.now())) return false;
      const secret = await this._decrypt(record.pending_secret, { userId: String(userId), state: 'pending' });
      const result = this.twoFactor.verifyDetailed(String(code || ''), secret, options);
      if (!result.ok) { this.metrics?.inc?.('mfa_confirmation_failed_total'); return false; }
      const encrypted = await this._encrypt(secret, { userId: String(userId), state: 'confirmed' });
      const next = { ...record, enabled: true, secret: encrypted, pending_secret: null, pending_expires_at: null, confirmed_at: new Date(), last_totp_counter: result.counter, last_used_at: new Date(), updated_at: new Date() };
      await this.store.put(userId, next);
      await this.factors?.enroll?.(user, 'totp', { secret, recoveryHashes: next.recovery_hashes }, { confirmed: true, label: options.label || 'Authenticator app', tenantId: options.tenantId });
      await this.audit?.record?.('auth:mfa:enabled', { userId: String(userId), tenantId: options.tenantId || null });
      this.metrics?.inc?.('mfa_enabled_total');
      return true;
    });
  }

  async isEnabled(user) { const record = await this.store.get(authId(user)); return !!(record?.enabled && record?.secret); }

  async verify(user, code, options = {}) { return (await this.verifyDetailed(user, code, options)).ok; }

  async verifyDetailed(user, code, options = {}) {
    const userId = authId(user);
    if (userId == null) return { ok: false, reason: 'user_missing' };
    const value = String(code || '').replace(/\s+/g, '');
    return await this._withLock(String(userId), async () => {
      const record = await this.store.get(userId);
      if (!record?.enabled || !record.secret) return { ok: false, reason: 'not_enabled' };
      const secret = await this._decrypt(record.secret, { userId: String(userId), state: 'confirmed' });
      const result = this.twoFactor.verifyDetailed(value, secret, options);
      if (result.ok) {
        const last = Number(record.last_totp_counter ?? -1);
        if (Number.isFinite(last) && result.counter <= last) {
          await this.audit?.record?.('auth:mfa:totp-replay', { userId: String(userId), counter: result.counter }, { severity: 'high', critical: true });
          this.metrics?.inc?.('mfa_totp_replay_total');
          return { ok: false, reason: 'replay', method: 'totp' };
        }
        const accepted = typeof this.store.acceptTotpCounter === 'function'
          ? await this.store.acceptTotpCounter(userId, result.counter)
          : await this._fallbackAcceptCounter(userId, record, result.counter);
        if (!accepted) return { ok: false, reason: 'replay', method: 'totp' };
        await this.audit?.record?.('auth:mfa:verified', { userId: String(userId), method: 'totp' });
        this.metrics?.inc?.('mfa_verified_total', { method: 'totp' });
        return { ok: true, method: 'totp', counter: result.counter, assurance: 2 };
      }
      const recovery = await this.verifyRecoveryCode(userId, value, record);
      if (recovery) {
        await this.audit?.record?.('auth:mfa:recovery-used', { userId: String(userId), remaining: recovery.remaining }, { severity: 'medium' });
        this.metrics?.inc?.('mfa_verified_total', { method: 'recovery' });
        return { ok: true, method: 'recovery', remaining: recovery.remaining, assurance: 2 };
      }
      await this.audit?.record?.('auth:mfa:failed', { userId: String(userId) }, { severity: 'medium' });
      this.metrics?.inc?.('mfa_failed_total');
      return { ok: false, reason: 'invalid' };
    });
  }

  async disable(user, options = {}) {
    const userId = authId(user);
    if (userId == null) return false;
    await this.store.delete(userId);
    const factors = await this.factors?.listForUser?.(user, { includeRevoked: false }) || [];
    for (const factor of factors) await this.factors.revoke(factor.factorId, options.reason || 'mfa_disabled');
    await this.trustedDevices?.revokeForUser?.(user, 'mfa_disabled');
    await this.audit?.record?.('auth:mfa:disabled', { userId: String(userId), reason: options.reason || 'user_request' }, { severity: 'medium' });
    return true;
  }

  async regenerateRecoveryCodes(user, options = {}) {
    const userId = authId(user);
    const record = await this.store.get(userId);
    if (!record) return [];
    const codes = await this.generateRecoveryCodes(options.count || this.recoveryCodeCount);
    await this.store.put(userId, { ...record, recovery_hashes: codes.map((code) => this.hashRecoveryCode(code)), updated_at: new Date() });
    await this.audit?.record?.('auth:mfa:recovery-regenerated', { userId: String(userId), count: codes.length }, { severity: 'medium' });
    return codes;
  }

  async generateRecoveryCodes(count = this.recoveryCodeCount) {
    const output = [];
    for (let index = 0; index < count; index++) output.push(`${await this.hasher.generateToken(4, 'hex')}-${await this.hasher.generateToken(4, 'hex')}`);
    return output;
  }

  hashRecoveryCode(code) { return this.hasher.tokenHash(String(code || '').replace(/\s+/g, '').toLowerCase(), { method: 'hmac-sha256' }); }

  async verifyRecoveryCode(userId, code, record = null) {
    const hash = this.hashRecoveryCode(code);
    if (typeof this.store.consumeRecoveryCode === 'function') {
      const result = await this.store.consumeRecoveryCode(userId, hash, (left, right) => this.hasher.secureCompare(left, right));
      return result?.ok ? result : false;
    }
    const current = record || await this.store.get(userId);
    const hashes = current?.recovery_hashes;
    if (!Array.isArray(hashes) || !hashes.length) return false;
    const index = hashes.findIndex((candidate) => this.hasher.secureCompare(candidate, hash));
    if (index === -1) return false;
    const next = hashes.slice(); next.splice(index, 1);
    await this.store.put(userId, { ...current, recovery_hashes: next, last_used_at: new Date(), updated_at: new Date() });
    return { ok: true, remaining: next.length };
  }

  async challenge(user, options = {}) {
    if (!this.challenges) return null;
    return await this.challenges.issue(options.type || 'mfa', authId(user), { ...options, methods: options.methods || ['totp', 'recovery-code'], requiredAssurance: options.requiredAssurance || 2 });
  }

  async status(user) {
    const record = await this.store.get(authId(user));
    const factors = await this.factors?.listForUser?.(user) || [];
    return Object.freeze({ enabled: !!record?.enabled, confirmedAt: record?.confirmed_at || null, recoveryCodes: record?.recovery_hashes?.length || 0, factors });
  }

  async health() { return { ok: true, store: await this.store.health?.() || { ok: true }, factors: await this.factors?.health?.() || null }; }
  async close() { this.locks.clear(); if (this.ownsStore) await this.store.close?.(); }
  async _encrypt(value, context) { return typeof this.factors?.encrypt === 'function' ? await this.factors.encrypt(value, context) : value; }
  async _decrypt(value, context) { return typeof this.factors?.decrypt === 'function' ? await this.factors.decrypt(value, context) : value; }
  async _fallbackAcceptCounter(userId, record, counter) { if (Number(record.last_totp_counter ?? -1) >= counter) return false; await this.store.put(userId, { ...record, last_totp_counter: counter, last_used_at: new Date(), updated_at: new Date() }); return true; }
  async _withLock(key, callback) { const previous = this.locks.get(key) || Promise.resolve(); let release; const wait = new Promise((resolve) => { release = resolve; }); const chain = previous.then(() => wait); this.locks.set(key, chain); await previous; try { return await callback(); } finally { release(); if (this.locks.get(key) === chain) this.locks.delete(key); } }
}

export class MemoryMfaStore {
  constructor() { this.map = new Map(); }
  async get(userId) { return userId == null ? null : (this.map.get(String(userId)) || null); }
  async put(userId, value) { if (userId != null) this.map.set(String(userId), value); return value; }
  async delete(userId) { return userId != null ? this.map.delete(String(userId)) : false; }
  async consumeRecoveryCode(userId, hash, compare) {
    const key = String(userId); const record = this.map.get(key);
    const hashes = record?.recovery_hashes;
    if (!Array.isArray(hashes) || !hashes.length) return { ok: false, reason: 'missing' };
    const index = hashes.findIndex((candidate) => compare(candidate, hash));
    if (index === -1) return { ok: false, reason: 'invalid' };
    const next = hashes.slice(); next.splice(index, 1);
    this.map.set(key, { ...record, recovery_hashes: next, last_used_at: new Date(), updated_at: new Date() });
    return { ok: true, remaining: next.length };
  }
  async acceptTotpCounter(userId, counter) {
    const key = String(userId); const record = this.map.get(key);
    if (!record || Number(record.last_totp_counter ?? -1) >= Number(counter)) return false;
    this.map.set(key, { ...record, last_totp_counter: Number(counter), last_used_at: new Date(), updated_at: new Date() });
    return true;
  }
  health() { return { ok: true, atomic: true, persistent: false, entries: this.map.size }; }
  async close() { this.map.clear(); }
}

export default MfaManager;
