'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class DesignSystemBranch {
  constructor(input = {}) { this.name = String(input.name || 'main'); this.base = input.base == null ? null : String(input.base); this.head = input.head == null ? this.base : String(input.head); this.protected = input.protected === true; this.status = String(input.status || 'active'); this.createdAt = input.createdAt || new Date().toISOString(); this.updatedAt = input.updatedAt || this.createdAt; this.metadata = { ...(input.metadata || {}) }; }
  advance(versionId, options = {}) { if (this.status !== 'active') throw Object.assign(new Error(`Design branch '${this.name}' is not active.`), { code: 'CSS_DESIGN_BRANCH_INACTIVE' }); if (this.protected && options.approved !== true) throw Object.assign(new Error(`Design branch '${this.name}' is protected.`), { code: 'CSS_DESIGN_BRANCH_PROTECTED' }); this.head = String(versionId); this.updatedAt = new Date().toISOString(); return this; }
  close() { this.status = 'closed'; this.updatedAt = new Date().toISOString(); return this; }
  snapshot() { return deepFreeze({ name: this.name, base: this.base, head: this.head, protected: this.protected, status: this.status, createdAt: this.createdAt, updatedAt: this.updatedAt, metadata: { ...this.metadata } }); }
}
export default DesignSystemBranch;
