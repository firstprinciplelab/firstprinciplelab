"use strict";

const { randomInt, randomUUID, createHmac, timingSafeEqual } = require('node:crypto');
const { MemoryVerificationRepository } = require('./MemoryVerificationRepository.cjs');
const { VerificationError } = require('../errors/index.cjs');
const { normalizePhoneNumber } = require('../support/utilities.cjs');

class VerificationManager {
  constructor(options = {}, dependencies = {}) {
    this.options = { digits: 6, ttlMs: 10 * 60 * 1000, maxAttempts: 5, resendCooldownMs: 30_000, ...options };
    this.repository = dependencies.repository || options.repository || new MemoryVerificationRepository(options);
    this.sender = dependencies.sender || null;
    this.secret = options.secret || dependencies.secret;
    if (!this.secret) this.secret = randomUUID();
  }

  async create(options = {}) {
    const to = normalizePhoneNumber(options.to, { strict: options.strictPhoneNumbers === true });
    const purpose = String(options.purpose || 'verification');
    const id = options.id || randomUUID();
    const code = options.code || generateCode(Number(options.digits || this.options.digits));
    const now = Date.now();
    const record = {
      id,
      to,
      purpose,
      tenantId: options.tenantId || null,
      userId: options.userId || null,
      hash: this._hash(id, to, purpose, code),
      attempts: 0,
      maxAttempts: Number(options.maxAttempts || this.options.maxAttempts),
      createdAt: now,
      sentAt: null,
      consumedAt: null,
      expiresAt: now + Number(options.ttlMs || this.options.ttlMs),
      resendAt: now,
    };
    await this.repository.set(id, record);
    return { id, code, to, purpose, expiresAt: record.expiresAt };
  }

  async send(options = {}) {
    if (typeof this.sender !== 'function') throw new VerificationError('Verification sender is not configured.', { code: 'PHONE_VERIFICATION_SENDER_MISSING', status: 500 });
    const challenge = await this.create(options);
    await this.sender({
      to: challenge.to,
      message: options.message || `Your verification code is ${challenge.code}.`,
      provider: options.provider,
      idempotencyKey: options.idempotencyKey || `verification:${challenge.id}`,
      tenantId: options.tenantId,
      metadata: { purpose: challenge.purpose, challengeId: challenge.id, ...(options.metadata || {}) },
    });
    const record = await this.repository.get(challenge.id);
    await this.repository.set(challenge.id, { ...record, sentAt: Date.now(), resendAt: Date.now() + Number(options.resendCooldownMs || this.options.resendCooldownMs) });
    return { id: challenge.id, to: challenge.to, purpose: challenge.purpose, expiresAt: challenge.expiresAt };
  }

  async verify(id, code, options = {}) {
    const record = await this.repository.get(id);
    if (!record) throw new VerificationError('Verification challenge is missing or expired.', { code: 'PHONE_VERIFICATION_EXPIRED' });
    if (record.consumedAt) throw new VerificationError('Verification challenge has already been consumed.', { code: 'PHONE_VERIFICATION_CONSUMED' });
    if (record.attempts >= record.maxAttempts) throw new VerificationError('Verification attempt limit has been reached.', { code: 'PHONE_VERIFICATION_ATTEMPTS_EXCEEDED', status: 429 });
    const candidate = this._hash(record.id, record.to, record.purpose, String(code));
    const matches = safeEqual(candidate, record.hash);
    const updated = { ...record, attempts: record.attempts + 1 };
    if (matches) updated.consumedAt = Date.now();
    await this.repository.set(id, updated);
    if (!matches) throw new VerificationError('Verification code is invalid.', { code: 'PHONE_VERIFICATION_INVALID' });
    return { valid: true, id: record.id, to: record.to, purpose: record.purpose, tenantId: record.tenantId, userId: record.userId, consumedAt: updated.consumedAt };
  }

  async canResend(id) { const record = await this.repository.get(id); return Boolean(record && !record.consumedAt && record.resendAt <= Date.now()); }
  _hash(id, to, purpose, code) { return createHmac('sha256', this.secret).update(`${id}\0${to}\0${purpose}\0${code}`).digest('hex'); }
  snapshot() { return { repository: this.repository.snapshot?.() || null, options: { digits: this.options.digits, ttlMs: this.options.ttlMs, maxAttempts: this.options.maxAttempts } }; }
  async close() { await this.repository.close?.(); }
}

function generateCode(digits) { const safeDigits = Math.max(4, Math.min(10, Math.trunc(digits))); const min = safeDigits === 1 ? 0 : 10 ** (safeDigits - 1); const max = 10 ** safeDigits; return String(randomInt(min, max)).padStart(safeDigits, '0'); }
function safeEqual(a, b) { const left = Buffer.from(String(a)); const right = Buffer.from(String(b)); return left.length === right.length && timingSafeEqual(left, right); }
module.exports = { VerificationManager, generateCode };
