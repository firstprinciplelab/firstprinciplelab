'use strict';
import { deepFreeze } from '../Support/canonical.js';
export const CONFLICT_STATES = Object.freeze(['NONE','POTENTIAL','CONFIRMED','RECUSED','RESOLVED']);
export class ConflictDeclaration {
  constructor(input = {}) {
    for (const key of ['id','organizationId','workflowInstanceId','subjectRevision','reviewerAccountId','declaredBy']) {
      this[key] = String(input[key] || '');
      if (!this[key]) throw new TypeError(`Conflict declaration requires ${key}.`);
    }
    this.status = String(input.status || 'NONE').toUpperCase();
    if (!CONFLICT_STATES.includes(this.status)) throw new TypeError(`Unsupported conflict status '${this.status}'.`);
    this.reason = String(input.reason || '').trim() || null;
    this.createdAt = String(input.createdAt || new Date().toISOString());
    this.resolvedAt = input.resolvedAt || null;
    this.resolvedBy = input.resolvedBy || null;
    this.version = Math.max(1, Number(input.version) || 1);
    deepFreeze(this);
  }
  blocks() { return ['POTENTIAL','CONFIRMED','RECUSED'].includes(this.status); }
}
export default ConflictDeclaration;
