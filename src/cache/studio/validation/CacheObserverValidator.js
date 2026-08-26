'use strict';

import { CacheLintReport } from './CacheLintReport.js';

export class CacheObserverValidator {
  validate(definition, knownCaches = new Set()) {
    const report = new CacheLintReport(
      definition?.key || definition?.id || 'observer',
    );
    if (!definition?.events?.length) {
      report.add(
        'error',
        'CACHE_OBSERVER_EVENTS_REQUIRED',
        'Observer must declare at least one event.',
      );
    }
    if (!definition?.caches?.length) {
      report.add(
        'error',
        'CACHE_OBSERVER_CACHES_REQUIRED',
        'Observer must declare affected caches.',
      );
    }
    for (const cache of definition?.caches || []) {
      if (knownCaches.size && !knownCaches.has(cache)) {
        report.add(
          'error',
          'CACHE_OBSERVER_TARGET_MISSING',
          `Observer references unknown cache [${cache}].`,
        );
      }
    }
    if (definition?.afterCommit === false) {
      report.add(
        'warning',
        'CACHE_OBSERVER_PRECOMMIT',
        'Observer may invalidate before source transaction commits.',
      );
    }
    return report.toJSON();
  }
}

export default CacheObserverValidator;
