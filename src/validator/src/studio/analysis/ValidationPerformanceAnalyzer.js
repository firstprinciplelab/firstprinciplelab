'use strict';

class ValidationPerformanceAnalyzer {
  constructor(options = {}) {
    this.expensiveCost = Math.max(1, Number(options.expensiveCost || 10));
    this.maxWildcardFields = Math.max(1, Number(options.maxWildcardFields || 128));
  }
  analyze(compiled, manager = null) {
    const issues = [];
    let estimatedCost = 0; let asynchronous = 0; let wildcardFields = 0;
    const expensive = [];
    for (const field of compiled?.fields || []) {
      if (field.wildcard) wildcardFields++;
      for (const operation of field.operations || []) {
        const cost = Number(operation.definition?.cost || 1);
        estimatedCost += cost;
        if (operation.async) asynchronous++;
        if (cost >= this.expensiveCost) expensive.push({ field: field.field, rule: operation.name, cost });
      }
    }
    if (wildcardFields > this.maxWildcardFields) issues.push({ code: 'VALIDATOR_WILDCARD_FIELD_COUNT', severity: 'warning', count: wildcardFields, maximum: this.maxWildcardFields });
    if (asynchronous > 0 && !manager?.configuration?.get?.('limits.maxAsyncConcurrency')) issues.push({ code: 'VALIDATOR_ASYNC_CONCURRENCY_UNBOUNDED', severity: 'error' });
    return Object.freeze({ ok: !issues.some((issue) => issue.severity === 'error'), estimatedCost, asynchronous, wildcardFields, expensive: Object.freeze(expensive), runtime: manager ? Object.freeze({ compilerCache: manager.compilerCacheStats?.(), worker: manager.workerPool?.snapshot?.() || null, metrics: manager.metricsSnapshot?.() || null }) : null, issues: Object.freeze(issues) });
  }
}

module.exports = { ValidationPerformanceAnalyzer };
