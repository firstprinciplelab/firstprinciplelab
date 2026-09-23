'use strict';

const DEFAULT_BUCKETS = Object.freeze([
  10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000,
  10_000, 30_000, 60_000, 300_000,
]);

export class LatencyHistogram {
  constructor(options = {}) {
    this.buckets = Object.freeze([
      ...new Set((options.buckets || DEFAULT_BUCKETS)
        .map(Number)
        .filter((value) => Number.isFinite(value) && value > 0)
        .sort((a, b) => a - b)),
    ]);
    this.counts = new Uint32Array(this.buckets.length + 1);
    this.count = 0;
    this.sum = 0;
    this.max = 0;
  }

  observe(value) {
    const milliseconds = Math.max(0, Number(value) || 0);
    let index = this.buckets.findIndex((bucket) => milliseconds <= bucket);
    if (index < 0) index = this.buckets.length;
    if (this.counts[index] < 0xffffffff) this.counts[index] += 1;
    this.count += 1;
    this.sum += milliseconds;
    this.max = Math.max(this.max, milliseconds);
    return milliseconds;
  }

  percentile(percentile) {
    if (!this.count) return 0;
    const rank = Math.max(1, Math.ceil(
      this.count * (Math.max(0, Math.min(100, Number(percentile))) / 100),
    ));
    let seen = 0;
    for (let index = 0; index < this.counts.length; index += 1) {
      seen += this.counts[index];
      if (seen >= rank) return index < this.buckets.length ? this.buckets[index] : this.max;
    }
    return this.max;
  }

  merge(snapshot = {}) {
    const counts = snapshot.counts || [];
    if (counts.length !== this.counts.length) throw new TypeError('Latency histogram bucket mismatch.');
    for (let index = 0; index < counts.length; index += 1) {
      this.counts[index] = Math.min(0xffffffff, this.counts[index] + Number(counts[index] || 0));
    }
    this.count += Number(snapshot.count || 0);
    this.sum += Number(snapshot.sum || 0);
    this.max = Math.max(this.max, Number(snapshot.max || 0));
    return this;
  }

  snapshot() {
    return Object.freeze({
      buckets: Object.freeze([...this.buckets]),
      counts: Object.freeze([...this.counts]),
      count: this.count,
      sum: this.sum,
      mean: this.count ? this.sum / this.count : 0,
      max: this.max,
      p50: this.percentile(50),
      p95: this.percentile(95),
      p99: this.percentile(99),
    });
  }
}

export default LatencyHistogram;
