'use strict';

import { digest, stableValue } from '../support/index.js';

export class MigrationPlan {
  constructor(options = {}) {
    this.id = options.id || digest({ name: options.name, changes: options.changes }).slice(0, 24);
    this.kind = options.kind || 'migration-plan';
    this.name = options.name || 'migration-plan';
    this.connection = options.connection || null;
    this.database = options.database || null;
    this.collection = options.collection || null;
    this.changes = Object.freeze((options.changes || []).map((entry) => Object.freeze(stableValue(entry))));
    this.safe = options.safe !== false && !this.changes.some((entry) => ['destructive', 'unsupported'].includes(entry.safety));
    this.online = options.online !== false && this.changes.every((entry) => entry.online !== false);
    this.highestRisk = options.highestRisk || this.changes.reduce((highest, entry) => {
      const weight = { low: 0, medium: 1, high: 2, critical: 3 };
      return (weight[entry.risk] || 0) > (weight[highest] || 0) ? entry.risk : highest;
    }, 'low');
    this.approvals = Object.freeze(Array.from(new Set(options.approvals || this.changes.flatMap((entry) => entry.approvals || []))));
    this.createdAt = options.createdAt || new Date().toISOString();
    Object.freeze(this);
  }

  toJSON() {
    return {
      kind: this.kind,
      id: this.id,
      name: this.name,
      connection: this.connection,
      database: this.database,
      collection: this.collection,
      changes: this.changes,
      safe: this.safe,
      online: this.online,
      highestRisk: this.highestRisk,
      approvals: this.approvals,
      createdAt: this.createdAt,
    };
  }
}

export default MigrationPlan;
