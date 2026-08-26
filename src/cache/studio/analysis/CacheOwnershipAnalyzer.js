'use strict';
export class CacheOwnershipAnalyzer {
  analyze(records = []) {
    const findings = [];
    for (const record of records) {
      const d = record.definition || record;
      if (record.kind === 'integration' || d.kind === 'integration') {
        if (!d.owner) findings.push(Object.freeze({ severity: 'warning', code: 'CACHE_OWNER_MISSING', definition: d.id }));
        if (!d.sourceOfTruth) findings.push(Object.freeze({ severity: 'warning', code: 'CACHE_SOURCE_OF_TRUTH_MISSING', definition: d.id }));
      } else if (d.kind === 'cache' && !d.sourceOfTruth) findings.push(Object.freeze({ severity: 'warning', code: 'CACHE_SOURCE_OF_TRUTH_MISSING', definition: d.id }));
    }
    return Object.freeze({ ok: true, findings: Object.freeze(findings) });
  }
}
export default CacheOwnershipAnalyzer;
