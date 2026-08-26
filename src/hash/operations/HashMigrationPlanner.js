'use strict';

/** Secret-free inventory of stored password records and their upgrade status. */
export class HashMigrationPlanner {
  constructor(manager) {
    if (!manager?.inspect) throw new TypeError('HashMigrationPlanner requires a Hash manager');
    this.manager = manager;
  }

  plan(records, options = {}) {
    const list = Array.isArray(records) ? records : Array.from(records || []);
    const formats = Object.create(null);
    const algorithms = Object.create(null);
    const reasons = Object.create(null);
    const invalid = [];
    let upgradeCandidates = 0;
    let current = 0;

    for (let index = 0; index < list.length; index++) {
      const value = typeof list[index] === 'string' ? list[index] : list[index]?.hash;
      if (typeof value !== 'string') {
        invalid.push({ index, code: 'HASH_RECORD_MISSING' });
        continue;
      }
      try {
        const inspection = this.manager.inspect(value, { universal: true });
        formats[inspection.format] = (formats[inspection.format] || 0) + 1;
        algorithms[inspection.algorithm] = (algorithms[inspection.algorithm] || 0) + 1;
        const explanation = this.manager.explainNeedsRehash(value, options);
        if (explanation.needsRehash) {
          upgradeCandidates++;
          for (const reason of explanation.reasons || []) reasons[reason] = (reasons[reason] || 0) + 1;
        } else current++;
      } catch (error) {
        invalid.push({ index, code: error?.code || 'HASH_RECORD_INVALID' });
      }
    }

    return Object.freeze({
      total: list.length,
      valid: list.length - invalid.length,
      invalid: invalid.length,
      current,
      upgradeCandidates,
      formats: Object.freeze({ ...formats }),
      algorithms: Object.freeze({ ...algorithms }),
      reasons: Object.freeze({ ...reasons }),
      invalidRecords: Object.freeze(invalid.map(Object.freeze)),
      targetPolicy: this.manager.resolvePolicy(options.profile || this.manager.profileName, options.policyOverrides).toJSON(),
      generatedAt: new Date().toISOString(),
    });
  }
}
export default HashMigrationPlanner;
