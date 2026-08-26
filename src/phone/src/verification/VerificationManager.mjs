'use strict';

import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { VerificationError } from '../errors/index.mjs';
import { VerificationCodeGenerator } from './VerificationCodeGenerator.mjs';
import { VerificationRepository } from './VerificationRepository.mjs';
import { VerificationChallenge } from './VerificationChallenge.mjs';

function equal(a, b) { const left = Buffer.from(String(a)); const right = Buffer.from(String(b)); return left.length === right.length && timingSafeEqual(left, right); }

export class VerificationManager {
  constructor(options = {}) {
    this.phone = options.phone || null; this.secret = options.secret || process.env.PHONE_VERIFICATION_SECRET || process.env.APP_KEY || randomBytes(32).toString('hex'); this.generator = options.generator || new VerificationCodeGenerator(options); this.repository = options.repository || new VerificationRepository(options);
    this.ttlMs = Math.max(10_000, Number(options.ttlMs) || 5 * 60 * 1000); this.maxAttempts = Math.max(1, Number(options.maxAttempts) || 5); this.resendCooldownMs = Math.max(0, Number(options.resendCooldownMs) || 30_000);
  }
  hash(code, salt) { return createHmac('sha256', this.secret).update(`${salt}:${code}`).digest('hex'); }
  async send(destination, options = {}) {
    const purpose = options.purpose || 'verification'; const tenantId = options.tenantId || ''; const key = this.repository.key(destination, purpose, tenantId); const existing = await this.repository.get(key);
    if (existing && Date.now() - existing.sentAt < this.resendCooldownMs) throw new VerificationError('Verification code was sent too recently', { code: 'PHONE_VERIFICATION_COOLDOWN', status: 429, details: { retryAfterMs: this.resendCooldownMs - (Date.now() - existing.sentAt) } });
    const code = this.generator.generate(); const salt = randomBytes(16).toString('hex');
    const challenge = new VerificationChallenge({ key, destination, purpose, tenantId: tenantId || null, salt, hash: this.hash(code, salt), attempts: 0, maxAttempts: options.maxAttempts || this.maxAttempts, sentAt: Date.now(), expiresAt: Date.now() + (options.ttlMs || this.ttlMs), consumedAt: null });
    await this.repository.put(challenge);
    if (!this.phone) throw new VerificationError('Verification phone sender is not configured', { code: 'PHONE_VERIFICATION_SENDER_MISSING' });
    const result = await this.phone.sendDetailed({ to: destination, message: options.message || `Your verification code is ${code}.`, provider: options.provider, tenantId, metadata: { transactional: true, verification: true, purpose }, idempotencyKey: options.idempotencyKey || `${key}:${challenge.sentAt}` });
    return { challenge: challenge.toJSON(), result };
  }
  async verify(destination, code, options = {}) {
    const purpose = options.purpose || 'verification'; const key = this.repository.key(destination, purpose, options.tenantId || ''); const challenge = await this.repository.get(key);
    if (!challenge) throw new VerificationError('Verification challenge is missing or expired', { code: 'PHONE_VERIFICATION_EXPIRED' });
    if (challenge.consumedAt) throw new VerificationError('Verification challenge was already consumed', { code: 'PHONE_VERIFICATION_CONSUMED' });
    challenge.attempts += 1;
    if (challenge.attempts > challenge.maxAttempts) { await this.repository.delete(key); throw new VerificationError('Verification attempt limit exceeded', { code: 'PHONE_VERIFICATION_ATTEMPTS', status: 429 }); }
    const valid = equal(challenge.hash, this.hash(String(code), challenge.salt));
    if (!valid) { await this.repository.put(challenge); return { valid: false, remainingAttempts: Math.max(0, challenge.maxAttempts - challenge.attempts) }; }
    challenge.consumedAt = Date.now(); await this.repository.delete(key); return { valid: true, destination, purpose, tenantId: challenge.tenantId, consumedAt: new Date(challenge.consumedAt) };
  }
}
export default VerificationManager;
