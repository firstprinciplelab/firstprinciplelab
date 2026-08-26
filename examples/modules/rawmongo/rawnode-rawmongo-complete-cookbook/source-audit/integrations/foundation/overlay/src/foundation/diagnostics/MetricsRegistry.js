'use strict';

import { performance } from 'node:perf_hooks';
import { describeServiceKey } from '../container/InjectionToken.js';

const DEFAULT_BUCKETS_MS = Object.freeze([0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000]);

function normalizeBuckets(value) {
  const input = Array.isArray(value) && value.length ? value : DEFAULT_BUCKETS_MS;
  return Array.from(new Set(input.map(Number).filter((item) => Number.isFinite(item) && item >= 0))).sort((a, b) => a - b);
}

function createRecord(bucketCount) {
  return {
    resolutions: 0,
    creations: 0,
    cacheHits: 0,
    failures: 0,
    totalMs: 0,
    maxMs: 0,
    lastMs: 0,
    lastError: null,
    bucketCounts: new Array(bucketCount).fill(0),
  };
}

function cloneRecord(record, buckets) {
  return {
    resolutions: record.resolutions,
    creations: record.creations,
    cacheHits: record.cacheHits,
    failures: record.failures,
    totalMs: record.totalMs,
    maxMs: record.maxMs,
    lastMs: record.lastMs,
    lastError: record.lastError,
    histogram: {
      buckets: buckets.slice(),
      counts: record.bucketCounts.slice(),
      count: record.resolutions + record.failures,
      sumMs: record.totalMs,
    },
  };
}

export class MetricsRegistry {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.maxServices = Math.max(16, Number(options.maxServices) || 1024);
    this.prefix = String(options.prefix || 'rawnode_container');
    this.bucketsMs = normalizeBuckets(options.bucketsMs);
    this.records = new Map();
    this.overflow = createRecord(this.bucketsMs.length);
    this.createdAt = Date.now();
  }

  start() {
    return this.enabled ? performance.now() : 0;
  }

  _recordFor(key) {
    if (this.records.has(key)) return this.records.get(key);
    if (this.records.size >= this.maxServices) return this.overflow;
    const record = createRecord(this.bucketsMs.length);
    this.records.set(key, record);
    return record;
  }

  _observe(record, duration) {
    record.totalMs += duration;
    record.lastMs = duration;
    if (duration > record.maxMs) record.maxMs = duration;
    for (let index = 0; index < this.bucketsMs.length; index++) {
      if (duration <= this.bucketsMs[index]) {
        record.bucketCounts[index]++;
        return;
      }
    }
  }

  resolved(key, startedAt, meta = {}) {
    if (!this.enabled) return;
    const record = this._recordFor(key);
    const duration = Math.max(0, performance.now() - startedAt);
    record.resolutions++;
    this._observe(record, duration);
    if (meta.created) record.creations++;
    if (meta.cacheHit) record.cacheHits++;
  }

  failed(key, startedAt, error) {
    if (!this.enabled) return;
    const record = this._recordFor(key);
    const duration = Math.max(0, performance.now() - startedAt);
    record.failures++;
    this._observe(record, duration);
    record.lastError = error?.code || error?.name || error?.message || String(error);
  }

  reset() {
    this.records.clear();
    this.overflow = createRecord(this.bucketsMs.length);
    this.createdAt = Date.now();
  }

  snapshot() {
    const services = [];
    for (const [key, value] of this.records) {
      services.push({ key: describeServiceKey(key), ...cloneRecord(value, this.bucketsMs) });
    }
    services.sort((a, b) => b.resolutions - a.resolutions || a.key.localeCompare(b.key));

    return {
      enabled: this.enabled,
      prefix: this.prefix,
      uptimeMs: Date.now() - this.createdAt,
      bucketsMs: this.bucketsMs.slice(),
      services,
      overflow: cloneRecord(this.overflow, this.bucketsMs),
    };
  }

  toPrometheus() {
    const lines = [];
    const metric = (suffix) => `${this.prefix}_${suffix}`.replace(/[^a-zA-Z0-9_:]/g, '_');

    for (const [key, value] of this.records) {
      const label = JSON.stringify(describeServiceKey(key));
      const count = value.resolutions + value.failures;
      lines.push(`${metric('resolutions_total')}{service=${label}} ${value.resolutions}`);
      lines.push(`${metric('creations_total')}{service=${label}} ${value.creations}`);
      lines.push(`${metric('cache_hits_total')}{service=${label}} ${value.cacheHits}`);
      lines.push(`${metric('failures_total')}{service=${label}} ${value.failures}`);
      lines.push(`${metric('resolution_duration_ms_sum')}{service=${label}} ${value.totalMs}`);
      lines.push(`${metric('resolution_duration_ms_count')}{service=${label}} ${count}`);
      lines.push(`${metric('resolution_duration_ms_max')}{service=${label}} ${value.maxMs}`);

      let cumulative = 0;
      for (let index = 0; index < this.bucketsMs.length; index++) {
        cumulative += value.bucketCounts[index];
        lines.push(`${metric('resolution_duration_ms_bucket')}{service=${label},le=${JSON.stringify(String(this.bucketsMs[index]))}} ${cumulative}`);
      }
      lines.push(`${metric('resolution_duration_ms_bucket')}{service=${label},le="+Inf"} ${count}`);
    }

    return `${lines.join('\n')}${lines.length ? '\n' : ''}`;
  }
}

export default MetricsRegistry;
