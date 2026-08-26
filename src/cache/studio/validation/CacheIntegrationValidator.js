'use strict';

import { CacheLintReport } from './CacheLintReport.js';

export class CacheIntegrationValidator {
  validate(input, knownCaches = new Set()) {
    const definition = input?.definition || input || {};
    const report = new CacheLintReport(
      definition.key || definition.id || 'integration',
    );
    const caches = definition.definitions || definition.caches || [];
    for (const cache of caches) {
      if (knownCaches.size && !knownCaches.has(cache)) {
        report.add(
          'error',
          'CACHE_INTEGRATION_TARGET_MISSING',
          `Integration references unknown cache [${cache}].`,
        );
      }
    }
    if (!definition.sourceOfTruth && !definition.source) {
      report.add(
        'warning',
        'CACHE_INTEGRATION_SOURCE_MISSING',
        'Integration has no declared source of truth.',
      );
    }
    if (!definition.owner) {
      report.add(
        'warning',
        'CACHE_INTEGRATION_OWNER_MISSING',
        'Integration has no declared owner.',
      );
    }
    return report.toJSON();
  }
}

export default CacheIntegrationValidator;
