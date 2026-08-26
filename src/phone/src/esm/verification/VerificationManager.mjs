
'use strict';

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { createId } from '../support/utilities.mjs';
import { VerificationError } from '../errors/PhoneError.mjs';

export class MemoryVerificationStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries || 1_000_000)); this.entries = new Map(); }
  async set(id, value) { if (this.entries.size >= this.maxEntries && !this.entries.has(id)) this.entries.delete(this.entries.keys().next().value); this.entries.set(id, { ...value }); return value; }
  async get(id) { const value = this.entries.get(id); return value ? { ...value } : null; }
  async delete(id) { return this.entries.delete(id); }
  snapshot() { return { type: 'memory', entries: this.entries.size, maxEntries: this.maxEntries }; }
  async close() { this.entries.clear(); }
}

export class VerificationManager {
  constructor(options = {}) {
    this.send = options.send;
    this.store = options.store || new MemoryVerificationStore(options);
    const configuredSecret = options.secret || process.env.PHONE_VERIFICATION_SECRET || process.env.APP_KEY;
    this.secret = configuredSecret || 'rawnode-phone-development-secret';
    this.requireSecret = options.requireSecret === true;
    this.usingDevelopmentSecret = !configuredSecret;
    this.ttlMs = Math.max(1000, Number(options.ttlMs || 10 * 60_000));
    this.resendCooldownMs = Math.max(0, Number(options.resendCooldownMs || 60_000));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 5));
    this.digits = Math.min(9, Math.max(4, Number(options.digits || 6)));
    this.returnCode = options.returnCode === true;
  }
  _code() { return String(randomInt(0, 10 ** this.digits)).padStart(this.digits, '0'); }
  _hash(id, recipient, purpose, code) { return createHmac('sha256', this.secret).update(`${id}\0${recipient}\0${purpose}\0${code}`).digest(); }

  async create(input = {}) {
    if (this.requireSecret && this.usingDevelopmentSecret) throw new VerificationError('A verification secret is required in production', { code: 'PHONE_VERIFICATION_SECRET_REQUIRED', status: 500 });
    const recipient = String(input.to || input.recipient || ''); if (!recipient) throw new VerificationError('Verification recipient is required');
    const purpose = String(input.purpose || 'verification'); const id = input.id || createId('verify'); const code = input.code ? String(input.code) : this._code(); const now = Date.now();
    const challenge = { id, recipient, purpose, codeHash: this._hash(id, recipient, purpose, code).toString('base64'), attempts: 0, maxAttempts: Number(input.maxAttempts || this.maxAttempts), createdAt: now, updatedAt: now, expiresAt: now + Number(input.ttlMs || this.ttlMs), lastSentAt: now, consumedAt: null, tenantId: input.tenantId || null, metadata: input.metadata || {} };
    await this.store.set(id, challenge);
    const body = input.message || `Your verification code is ${code}.`;
    const result = await this.send({ to: recipient, message: body, provider: input.provider, tenantId: input.tenantId, idempotencyKey: input.idempotencyKey || `verification:${id}:1`, metadata: { verificationId: id, purpose } });
    return { id, recipient, purpose, expiresAt: new Date(challenge.expiresAt), result, ...(this.returnCode || input.returnCode === true ? { code } : {}) };
  }

  async verify(input = {}) {
    const id = String(input.id || ''); const code = String(input.code || ''); const challenge = await this.store.get(id);
    if (!challenge) throw new VerificationError('Verification challenge was not found', { code: 'PHONE_VERIFICATION_NOT_FOUND', status: 404 });
    if (challenge.consumedAt) throw new VerificationError('Verification challenge has already been used', { code: 'PHONE_VERIFICATION_CONSUMED' });
    if (challenge.expiresAt <= Date.now()) { await this.store.delete(id); throw new VerificationError('Verification challenge has expired', { code: 'PHONE_VERIFICATION_EXPIRED' }); }
    if (challenge.attempts >= challenge.maxAttempts) throw new VerificationError('Verification attempt limit exceeded', { code: 'PHONE_VERIFICATION_ATTEMPTS_EXCEEDED', status: 429 });
    challenge.attempts += 1; challenge.updatedAt = Date.now();
    const expected = Buffer.from(challenge.codeHash, 'base64'); const incoming = this._hash(id, challenge.recipient, challenge.purpose, code);
    const valid = expected.length === incoming.length && timingSafeEqual(expected, incoming);
    if (!valid) { await this.store.set(id, challenge); throw new VerificationError('Verification code is invalid', { code: 'PHONE_VERIFICATION_INVALID' }); }
    challenge.consumedAt = Date.now(); await this.store.set(id, challenge);
    return { verified: true, id, recipient: challenge.recipient, purpose: challenge.purpose, consumedAt: new Date(challenge.consumedAt) };
  }

  async cancel(id) { return this.store.delete(String(id)); }
  snapshot() { return { secureSecret: !this.usingDevelopmentSecret, requireSecret: this.requireSecret, ttlMs: this.ttlMs, resendCooldownMs: this.resendCooldownMs, maxAttempts: this.maxAttempts, digits: this.digits, store: this.store.snapshot?.() || null }; }
  async close() { await this.store.close?.(); }
}

export default VerificationManager;
