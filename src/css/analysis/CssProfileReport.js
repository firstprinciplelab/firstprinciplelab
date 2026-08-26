'use strict';

function quantile(values, q) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index];
}

export class CssProfileReport {
  constructor(options = {}) { this.maxSnapshots = Math.max(1, Number(options.maxSnapshots || 2_000)); this.snapshots = []; }
  ingest(snapshot = {}) { if (this.snapshots.length >= this.maxSnapshots) this.snapshots.shift(); this.snapshots.push(structuredClone(snapshot)); return this.snapshot(); }
  clear() { this.snapshots.length = 0; return this; }
  snapshot() {
    const flushDurations = []; let flushes = 0; let jobs = 0; let longTasks = 0; let layoutShifts = 0; let computedStyleSamples = 0; let computedStyleMs = 0;
    for (const sample of this.snapshots) {
      const metrics = sample.metrics || sample;
      flushes += Number(metrics.flushes || 0); jobs += Number(metrics.jobs || 0); longTasks += Number(metrics.longTasks || 0); layoutShifts += Number(metrics.layoutShifts || 0);
      computedStyleSamples += Number(metrics.computedStyleSamples || 0); computedStyleMs += Number(metrics.computedStyleMs || 0);
      for (const value of sample.flushDurations || metrics.flushDurations || []) { const n = Number(value); if (Number.isFinite(n) && n >= 0) flushDurations.push(n); }
    }
    return Object.freeze({ snapshots: this.snapshots.length, metrics: Object.freeze({ flushes, jobs, longTasks, layoutShifts, computedStyleSamples, computedStyleMs, averageComputedStyleMs: computedStyleSamples ? computedStyleMs / computedStyleSamples : 0, flushP50Ms: quantile(flushDurations, .5), flushP95Ms: quantile(flushDurations, .95), flushP99Ms: quantile(flushDurations, .99), flushMaxMs: flushDurations.length ? Math.max(...flushDurations) : 0 }) });
  }
}
export default CssProfileReport;
