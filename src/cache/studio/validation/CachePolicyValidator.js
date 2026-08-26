'use strict';

import { CacheLintReport } from './CacheLintReport.js';

export class CachePolicyValidator {
  validate(input) {
    const definition = input?.definition || input || {};
    const report = new CacheLintReport(
      definition.key || definition.id || 'policy',
    );
    const decisions = definition.decisions || definition.rules || {};
    if (!Object.keys(decisions).length) {
      report.add(
        'warning',
        'CACHE_POLICY_EMPTY',
        'Cache policy defines no decisions.',
      );
    }
    return report.toJSON();
  }
}

export default CachePolicyValidator;
