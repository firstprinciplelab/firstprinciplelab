'use strict';

export class CacheCardinalityAnalyzer {
  analyze(records = [], options = {}) {
    const findings = [];
    const limit = Number(options.maxEstimatedCardinality) || 10_000_000;
    for (const record of records) {
      const definition = record.definition || record;
      const cardinality = definition.cardinality || {};
      const dimensions = Object.entries(definition.variables || {})
        .filter(([, rule]) => rule?.cardinality !== false)
        .map(([name, rule]) => ({
          name,
          max: Number(rule?.maxCardinality) || null,
        }));
      const declared = Number(
        cardinality.maximum
        ?? cardinality.max
        ?? cardinality.maxCardinality,
      );
      const estimated = Number.isFinite(declared) && declared > 0
        ? declared
        : dimensions.reduce(
          (total, item) => item.max == null ? Infinity : total * item.max,
          1,
        );
      if (cardinality.bounded === false) {
        findings.push(Object.freeze({
          severity: 'error',
          code: 'CACHE_CARDINALITY_UNBOUNDED',
          definition: definition.id,
          estimated: null,
          dimensions: Object.freeze(dimensions),
        }));
      } else if (estimated > limit) {
        findings.push(Object.freeze({
          severity: 'warning',
          code: 'CACHE_CARDINALITY_RISK',
          definition: definition.id,
          estimated: Number.isFinite(estimated) ? estimated : null,
          dimensions: Object.freeze(dimensions),
        }));
      }
    }
    return Object.freeze({
      ok: !findings.some((finding) => finding.severity === 'error'),
      findings: Object.freeze(findings),
    });
  }
}

export default CacheCardinalityAnalyzer;
