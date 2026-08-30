

'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { OnboardingCsrfError } from '../Errors/OnboardingErrors.js';

function encode(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
function decode(value) { try { return JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8')); } catch { throw new OnboardingCsrfError(); } }
function equal(left, right) { const a = Buffer.from(String(left)); const b = Buffer.from(String(right)); return a.length === b.length && timingSafeEqual(a, b); }

export class OnboardingCsrf {
  constructor(options = {}) {
    this.secret = Buffer.from(String(options.secret || ''));
    this.ttlMs = Math.max(60_000, Number(options.ttlMs) || 15 * 60_000);
    this.clock = options.clock || Date;
    if (this.secret.length < 32) throw new TypeError('Onboarding CSRF secret must contain at least 32 bytes.');
  }

  issue(input = {}) {
    const now = this.clock.now();
    const purpose = String(input.purpose || '');
    if (!purpose) throw new TypeError('Onboarding CSRF purpose is required.');
    const payload = {
      v: 1,
      purpose,
      actorId: String(input.actorId || 'guest'),
      sessionId: String(input.sessionId || 'public'),
      organizationId: String(input.organizationId || 'public'),
      resourceId: String(input.resourceId || ''),
      revision: String(input.revision || ''),
      issuedAt: now,
      expiresAt: now + this.ttlMs,
      nonce: randomBytes(18).toString('base64url'),
    };
    const encoded = encode(payload);
    return `${encoded}.${this.sign(encoded)}`;
  }

  verify(token, expected = {}) {
    const [encoded, supplied] = String(token || '').split('.');
    if (!encoded || !supplied || !equal(this.sign(encoded), supplied)) throw new OnboardingCsrfError();
    const payload = decode(encoded);
    if (payload.v !== 1 || Number(payload.expiresAt) <= this.clock.now()) throw new OnboardingCsrfError();
    for (const key of ['purpose', 'actorId', 'sessionId', 'organizationId', 'resourceId', 'revision']) {
      if (expected[key] != null && String(payload[key] || '') !== String(expected[key] || '')) throw new OnboardingCsrfError();
    }
    return Object.freeze(payload);
  }

  sign(encoded) { return createHmac('sha256', this.secret).update(String(encoded)).digest('base64url'); }
}

export default OnboardingCsrf;
