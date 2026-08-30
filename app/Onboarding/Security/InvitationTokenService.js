'use strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { canonicalJson, normalizeEmail } from '../Support/canonical.js';
import { InvitationValidationError, InvitationExpiredError } from '../Errors/OnboardingErrors.js';

export class InvitationTokenService {
  constructor(options = {}) {
    this.secret = Buffer.from(String(options.secret || ''), 'utf8');
    this.ttlMs = Math.max(60_000, Number(options.ttlMs) || 7 * 24 * 60 * 60 * 1000);
    this.issuer = String(options.issuer || 'first-principle-lab');
    if (this.secret.byteLength < 32) throw new TypeError('Invitation token secret must contain at least 32 bytes.');
  }
  issue(input = {}) {
    const issuedAt = Number(input.issuedAt || Date.now());
    const payload = {
      v: 1,
      id: String(input.id || ''),
      org: String(input.organizationId || ''),
      email: normalizeEmail(input.email),
      tv: Math.max(1, Number(input.tokenVersion) || 1),
      iat: issuedAt,
      exp: Number(input.expiresAt || issuedAt + this.ttlMs),
      iss: this.issuer,
    };
    if (!payload.id || !payload.org) throw new InvitationValidationError('Invitation identity and organization are required.');
    const body = Buffer.from(canonicalJson(payload)).toString('base64url');
    return `${body}.${this.sign(body)}`;
  }
  verify(token, options = {}) {
    const [body, signature, extra] = String(token || '').split('.');
    if (!body || !signature || extra) throw new InvitationValidationError('Invitation token is malformed.');
    const expected = Buffer.from(this.sign(body));
    const supplied = Buffer.from(signature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) throw new InvitationValidationError('Invitation token proof is invalid.');
    let payload;
    try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); }
    catch { throw new InvitationValidationError('Invitation token payload is invalid.'); }
    if (payload.iss !== this.issuer || payload.v !== 1) throw new InvitationValidationError('Invitation token authority is invalid.');
    if (Number(payload.exp) <= Number(options.now || Date.now())) throw new InvitationExpiredError();
    if (options.invitationId && payload.id !== options.invitationId) throw new InvitationValidationError('Invitation token identity does not match.');
    if (options.organizationId && payload.org !== options.organizationId) throw new InvitationValidationError('Invitation organization does not match.');
    if (options.email && payload.email !== normalizeEmail(options.email)) throw new InvitationValidationError('Invitation recipient does not match.');
    if (options.tokenVersion && payload.tv !== Number(options.tokenVersion)) throw new InvitationValidationError('Invitation token version is no longer current.');
    return Object.freeze(payload);
  }
  sign(body) { return createHmac('sha256', this.secret).update(body).digest('base64url'); }
}
export default InvitationTokenService;
