'use strict';
import { deepFreeze, randomId, sha256 } from '../intelligence/support.js';
export class DesignSystemChangeSet {
  constructor(input = {}) {
    this.id = String(input.id || randomId('design-change'));
    this.branch = String(input.branch || 'main');
    this.baseVersion = input.baseVersion == null ? null : String(input.baseVersion);
    this.targetVersion = input.targetVersion == null ? null : String(input.targetVersion);
    this.operations = Object.freeze((input.operations || []).map((entry) => Object.freeze({ ...entry })));
    this.summary = deepFreeze({ ...(input.summary || summarize(this.operations)) });
    this.author = input.author == null ? null : String(input.author);
    this.reason = String(input.reason || 'Design-system change');
    this.createdAt = input.createdAt || new Date().toISOString();
    this.identity = sha256({ branch: this.branch, baseVersion: this.baseVersion, targetVersion: this.targetVersion, operations: this.operations });
    deepFreeze(this);
  }
}
function summarize(operations) { const counts = {}; for (const operation of operations) counts[operation.type || operation.op || 'unknown'] = (counts[operation.type || operation.op || 'unknown'] || 0) + 1; return { count: operations.length, counts }; }
export default DesignSystemChangeSet;
