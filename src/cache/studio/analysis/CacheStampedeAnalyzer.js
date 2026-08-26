'use strict';
export class CacheStampedeAnalyzer {
  analyze(records = []) {
    const findings = [];
    for (const record of records) {
      const d = record.definition || record;
      if (d.kind !== 'cache') continue;
      const high = d.cardinality?.traffic === 'high' || d.cardinality?.hot === true;
      if (high && !d.lock && !d.swr) findings.push(Object.freeze({ severity: 'error', code: 'CACHE_STAMPEDE_UNPROTECTED', definition: d.id }));
      if (high && !d.jitter) findings.push(Object.freeze({ severity: 'warning', code: 'CACHE_TTL_JITTER_MISSING', definition: d.id }));
      if (d.lock && d.l2 !== false && d.consistency === 'eventual') findings.push(Object.freeze({ severity: 'info', code: 'CACHE_DISTRIBUTED_LOCK_REVIEW', definition: d.id }));
    }
    return Object.freeze({ ok: !findings.some((f) => f.severity === 'error'), findings: Object.freeze(findings) });
  }
}
export default CacheStampedeAnalyzer;
