'use strict';

const REQUIRED = new Set([
  'write-through',
  'l2-required',
  'atomic-per-key',
]);

export class CacheCoherenceAnalyzer {
  analyze(records = [], topology = {}) {
    const findings = [];
    const redisKnown = topology.available === true
      || topology.redisEnabled !== undefined
      || topology.redis?.enabled !== undefined;
    const invalidationKnown = topology.available === true
      || topology.invalidationEnabled !== undefined
      || topology.invalidation?.enabled !== undefined;
    const redisEnabled = topology.redis?.enabled === true
      || topology.redisEnabled === true;
    const invalidationEnabled = topology.invalidation?.enabled === true
      || topology.invalidationEnabled === true;

    for (const record of records) {
      const definition = record.definition || record;

      if (REQUIRED.has(definition.consistency) && !redisEnabled) {
        findings.push(Object.freeze({
          severity: redisKnown ? 'error' : 'warning',
          code: redisKnown
            ? 'CACHE_COHERENCE_REDIS_REQUIRED'
            : 'CACHE_COHERENCE_REDIS_UNVERIFIED',
          definition: definition.id,
          consistency: definition.consistency,
        }));
      }

      if (
        definition.l2 !== false
        && definition.scope === 'distributed'
        && !invalidationEnabled
      ) {
        findings.push(Object.freeze({
          severity: invalidationKnown ? 'warning' : 'info',
          code: invalidationKnown
            ? 'CACHE_COHERENCE_INVALIDATION_DISABLED'
            : 'CACHE_COHERENCE_INVALIDATION_UNVERIFIED',
          definition: definition.id,
        }));
      }

      if (
        definition.durability === 'l2-required'
        && definition.failurePolicy !== 'closed'
      ) {
        findings.push(Object.freeze({
          severity: 'warning',
          code: 'CACHE_DURABILITY_FAIL_OPEN',
          definition: definition.id,
        }));
      }
    }

    return Object.freeze({
      ok: !findings.some((finding) => finding.severity === 'error'),
      redisEnabled,
      invalidationEnabled,
      redisKnown,
      invalidationKnown,
      findings: Object.freeze(findings),
    });
  }
}

export default CacheCoherenceAnalyzer;
