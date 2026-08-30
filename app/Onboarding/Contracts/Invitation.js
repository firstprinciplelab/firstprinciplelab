'use strict';
import { deepFreeze, normalizeEmail, uniqueStrings } from '../Support/canonical.js';
export const INVITATION_STATES = Object.freeze(['PENDING','DELIVERED','ACCEPTED','REVOKED','EXPIRED']);
export class Invitation {
  constructor(input = {}) {
    this.id = String(input.id || '');
    this.organizationId = String(input.organizationId || '');
    this.email = normalizeEmail(input.email);
    this.name = String(input.name || '').trim() || null;
    this.roles = uniqueStrings(input.roles);
    this.status = String(input.status || 'PENDING').toUpperCase();
    if (!INVITATION_STATES.includes(this.status)) throw new TypeError(`Unsupported invitation status '${this.status}'.`);
    this.tokenVersion = Math.max(1, Number(input.tokenVersion) || 1);
    this.tokenDigest = String(input.tokenDigest || '');
    this.invitedBy = String(input.invitedBy || '');
    this.createdAt = String(input.createdAt || new Date().toISOString());
    this.expiresAt = String(input.expiresAt || '');
    this.acceptedAt = input.acceptedAt || null;
    this.revokedAt = input.revokedAt || null;
    this.version = Math.max(1, Number(input.version) || 1);
    deepFreeze(this);
  }
  active(now = Date.now()) { return this.status === 'PENDING' && !this.revokedAt && Date.parse(this.expiresAt) > now; }
  toJSON() { return { ...this, roles: [...this.roles] }; }
}
export default Invitation;
