'use strict';

import { CacheLintReport } from './CacheLintReport.js';

export class CacheWarmerValidator {
  validate(definition, knownCaches = new Set()) {
    const report = new CacheLintReport(
      definition?.key || definition?.id || 'warmer',
    );
    if (!definition?.cache) {
      report.add(
        'error',
        'CACHE_WARMER_TARGET_REQUIRED',
        'Warmer requires a target cache.',
      );
    } else if (knownCaches.size && !knownCaches.has(definition.cache)) {
      report.add(
        'error',
        'CACHE_WARMER_TARGET_MISSING',
        `Warmer references unknown cache [${definition.cache}].`,
      );
    }
    if (definition?.concurrency > 256) {
      report.add(
        'warning',
        'CACHE_WARMER_CONCURRENCY_HIGH',
        'Warmer concurrency exceeds 256.',
      );
    }
    return report.toJSON();
  }
}

export default CacheWarmerValidator;
