'use strict';

import { performance } from 'node:perf_hooks';

const DEFAULT_BUCKETS = Object.freeze([0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]);
const SAFE_LABELS = new Set(['operation', 'result', 'algorithm', 'family', 'policy', 'source', 'code', 'backend']);

function metricName(value) { return String(value).replace(/[^a-zA-Z0-9_:]/g, '_'); }
function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }
function labelKey(labels) {
  const entries = Object.entries(labels || {}).filter(([name, value]) => SAFE_LABELS.has(name) && value !== undefined && value !== null).sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([name, value]) => `${name}=${String(value)}`).join(',');
}
function parsedLabels(key) {
  if (!key) return {};
  return Object.fromEntries(key.split(',').map((entry) => { const index = entry.indexOf('='); return [entry.slice(0, index), entry.slice(index + 1)]; }));
}
function renderLabels(labels) {
  const entries = Object.entries(labels || {});
  return entries.length ? `{${entries.map(([key, value]) => `${key}="${escapeLabel(value)}"`).join(',')}}` : '';
}

export class JwtMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = metricName(options.prefix || 'rawnode_jwt');
    this.maxSeries = Number(options.maxSeries) || 1024;
    this.historyLimit = Number(options.historyLimit) || 256;
    this.buckets = Array.isArray(options.buckets) ? [...options.buckets].sort((a, b) => a - b) : [...DEFAULT_BUCKETS];
    this.counters = new Map();
    this.histograms = new Map();
    this.history = [];
    this.createdAt = Date.now();
  }

  increment(name, labels = {}, value = 1) {
    if (!this.enabled) return;
    const metric = metricName(name);
    const key = `${metric}|${labelKey(labels)}`;
    if (!this.counters.has(key) && this.counters.size >= this.maxSeries) return;
    this.counters.set(key, (this.counters.get(key) || 0) + Number(value || 0));
  }

  observe(name, value, labels = {}) {
    if (!this.enabled || !Number.isFinite(value)) return;
    const metric = metricName(name);
    const key = `${metric}|${labelKey(labels)}`;
    if (!this.histograms.has(key) && this.histograms.size >= this.maxSeries) return;
    const histogram = this.histograms.get(key) || { count: 0, sum: 0, buckets: this.buckets.map((le) => ({ le, count: 0 })) };
    histogram.count++;
    histogram.sum += value;
    for (const bucket of histogram.buckets) if (value <= bucket.le) bucket.count++;
    this.histograms.set(key, histogram);
  }

  record(operation, durationMs, error = null, labels = {}) {
    const safe = { operation, result: error ? 'error' : 'ok', code: error?.code, ...labels };
    this.increment('operations_total', safe);
    this.observe('operation_duration_ms', durationMs, safe);
    this.history.push({ at: Date.now(), durationMs, ...safe });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }

  timer(operation, labels = {}) {
    const started = performance.now();
    return (error = null, extra = {}) => this.record(operation, performance.now() - started, error, { ...labels, ...extra });
  }

  snapshot() {
    return {
      uptimeMs: Date.now() - this.createdAt,
      counters: Array.from(this.counters, ([key, value]) => ({ key, value })),
      histograms: Array.from(this.histograms, ([key, value]) => ({ key, ...value, buckets: value.buckets.map((bucket) => ({ ...bucket })) })),
      history: this.history.map((entry) => ({ ...entry })),
    };
  }

  prometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      const [name, encoded] = key.split('|');
      lines.push(`${this.prefix}_${name}${renderLabels(parsedLabels(encoded))} ${value}`);
    }
    for (const [key, histogram] of this.histograms) {
      const [name, encoded] = key.split('|');
      const labels = parsedLabels(encoded);
      for (const bucket of histogram.buckets) lines.push(`${this.prefix}_${name}_bucket${renderLabels({ ...labels, le: bucket.le })} ${bucket.count}`);
      lines.push(`${this.prefix}_${name}_bucket${renderLabels({ ...labels, le: '+Inf' })} ${histogram.count}`);
      lines.push(`${this.prefix}_${name}_sum${renderLabels(labels)} ${histogram.sum}`);
      lines.push(`${this.prefix}_${name}_count${renderLabels(labels)} ${histogram.count}`);
    }
    return `${lines.join('\n')}\n`;
  }

  reset() { this.counters.clear(); this.histograms.clear(); this.history.length = 0; }
}

export default JwtMetrics;
