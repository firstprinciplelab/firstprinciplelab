'use strict';

import { deepFreeze } from '../Support/canonical.js';

const DEFAULT_BUCKETS = Object.freeze([
  10,
  25,
  50,
  100,
  250,
  500,
  1_000,
  2_500,
  5_000,
  10_000,
  30_000,
  60_000,
  300_000,
]);

/**
 * Fixed-bucket latency histogram.
 *
 * The worker keeps bounded counters rather than retaining unbounded samples.
 * Snapshots are serializable and safe to persist in worker-heartbeat records.
 */
export class LatencyHistogram {
  constructor(buckets = DEFAULT_BUCKETS) {
    this.buckets = Object.freeze(normalizeBuckets(buckets));
    this.counts = new Uint32Array(this.buckets.length + 1);
    this.count = 0;
    this.sum = 0;
    this.max = 0;
  }

  observe(value) {
    const milliseconds = Number(value);
    if (!Number.isFinite(milliseconds) || milliseconds < 0) return false;
    let index = this.buckets.findIndex((boundary) => milliseconds <= boundary);
    if (index === -1) index = this.buckets.length;
    this.counts[index]++;
    this.count++;
    this.sum += milliseconds;
    if (milliseconds > this.max) this.max = milliseconds;
    return true;
  }

  snapshot() {
    let cumulative = 0;
    const buckets = this.buckets.map((upperBoundMs, index) => {
      cumulative += this.counts[index];
      return Object.freeze({ upperBoundMs, count: cumulative });
    });
    cumulative += this.counts[this.counts.length - 1];
    return deepFreeze({
      count: this.count,
      sumMs: Number(this.sum.toFixed(3)),
      meanMs: this.count ? Number((this.sum / this.count).toFixed(3)) : 0,
      maxMs: Number(this.max.toFixed(3)),
      buckets,
      overflow: this.counts[this.counts.length - 1],
      quantiles: {
        p50Ms: approximateQuantile(this.buckets, this.counts, this.count, 0.50),
        p95Ms: approximateQuantile(this.buckets, this.counts, this.count, 0.95),
        p99Ms: approximateQuantile(this.buckets, this.counts, this.count, 0.99),
      },
    });
  }

  reset() {
    this.counts.fill(0);
    this.count = 0;
    this.sum = 0;
    this.max = 0;
    return this;
  }

  static merge(snapshots = []) {
    const values = (Array.isArray(snapshots) ? snapshots : [snapshots]).filter(Boolean);
    if (!values.length) return new LatencyHistogram().snapshot();
    const boundaries = values[0].buckets?.map((entry) => entry.upperBoundMs) || DEFAULT_BUCKETS;
    const histogram = new LatencyHistogram(boundaries);
    const exact = new Array(histogram.counts.length).fill(0);
    let totalCount = 0;
    let totalSum = 0;
    let max = 0;
    for (const snapshot of values) {
      let previous = 0;
      for (let index = 0; index < histogram.buckets.length; index++) {
        const cumulative = Number(snapshot.buckets?.[index]?.count || 0);
        exact[index] += Math.max(0, cumulative - previous);
        previous = cumulative;
      }
      exact[exact.length - 1] += Math.max(0, Number(snapshot.overflow || 0));
      totalCount += Math.max(0, Number(snapshot.count || 0));
      totalSum += Math.max(0, Number(snapshot.sumMs || 0));
      max = Math.max(max, Number(snapshot.maxMs || 0));
    }
    histogram.counts.set(exact.map((value) => Math.min(0xffffffff, Math.trunc(value))));
    histogram.count = totalCount;
    histogram.sum = totalSum;
    histogram.max = max;
    return histogram.snapshot();
  }
}

function normalizeBuckets(input) {
  const output = [...new Set((Array.isArray(input) ? input : DEFAULT_BUCKETS)
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0))]
    .sort((left, right) => left - right);
  return output.length ? output : [...DEFAULT_BUCKETS];
}

function approximateQuantile(boundaries, counts, total, quantile) {
  if (!total) return 0;
  const target = Math.max(1, Math.ceil(total * quantile));
  let cumulative = 0;
  for (let index = 0; index < boundaries.length; index++) {
    cumulative += counts[index];
    if (cumulative >= target) return boundaries[index];
  }
  return Number.POSITIVE_INFINITY;
}

export default LatencyHistogram;
