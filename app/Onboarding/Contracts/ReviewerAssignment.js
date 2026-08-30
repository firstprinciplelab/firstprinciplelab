'use strict';
import { deepFreeze } from '../Support/canonical.js';
export class ReviewerAssignment {
  constructor(input = {}) {
    for (const key of ['id','organizationId','domain','workflowInstanceId','subjectId','subjectRevision','reviewRole','reviewerAccountId','reviewerMembershipId','assignedBy']) {
      this[key] = String(input[key] || '');
      if (!this[key]) throw new TypeError(`Reviewer assignment requires ${key}.`);
    }
    this.status = String(input.status || 'ACTIVE').toUpperCase();
    if (!['ACTIVE','COMPLETED','REVOKED','EXPIRED'].includes(this.status)) throw new TypeError(`Unsupported assignment status '${this.status}'.`);
    this.createdAt = String(input.createdAt || new Date().toISOString());
    this.expiresAt = input.expiresAt ? String(input.expiresAt) : null;
    this.completedAt = input.completedAt || null;
    this.revokedAt = input.revokedAt || null;
    this.version = Math.max(1, Number(input.version) || 1);
    deepFreeze(this);
  }
  active(now = Date.now()) { return this.status === 'ACTIVE' && !this.revokedAt && (!this.expiresAt || Date.parse(this.expiresAt) > now); }
}
export default ReviewerAssignment;
