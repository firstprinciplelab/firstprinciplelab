'use strict';

import { performance } from 'node:perf_hooks';

const DEFAULT_BUCKETS = Object.freeze([0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10]);
const LABEL_VALUE = /^[A-Za-z0-9_.:/-]{0,128}$/;

function normalizeMetricName(value) {
  return String(value || '').replace(/[^A-Za-z0-9_:]/g, '_').replace(/^[^A-Za-z_:]/, '_');
}

function normalizeLabels(labels = {}, allowedLabels = null) {
  const output = Object.create(null);
  for (const key of Object.keys(labels).sort()) {
    if (allowedLabels && !allowedLabels.has(key)) continue;
    const raw = labels[key];
    if (raw == null) continue;
    const value = String(raw);
    output[key] = LABEL_VALUE.test(value) ? value : '<other>';
  }
  return output;
}

function labelKey(name, labels) {
  const keys = Object.keys(labels);
  return keys.length === 0 ? name : `${name}{${keys.map((key) => `${key}=${labels[key]}`).join(',')}}`;
}

export class HashMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = normalizeMetricName(options.prefix || 'rawnode_hash');
    this.buckets = Array.isArray(options.buckets) && options.buckets.length ? options.buckets.slice().sort((a, b) => a - b) : DEFAULT_BUCKETS.slice();
    this.allowedLabels = new Set(options.allowedLabels || ['algorithm', 'operation', 'result', 'format', 'profile', 'source', 'code', 'mode']);
    this.maxSeries = Math.max(64, Number(options.maxSeries) || 4096);
    this._counters = new Map();
    this._gauges = new Map();
    this._histograms = new Map();
    this._droppedSeries = 0;
    this.createdAt = Date.now();
  }

  increment(name, labels = {}, value = 1) {
    if (!this.enabled) return;
    const metric = this._name(name);
    const normalized = normalizeLabels(labels, this.allowedLabels);
    const key = labelKey(metric, normalized);
    if (!this._canCreate(this._counters, key)) return;
    this._counters.set(key, { name: metric, labels: normalized, value: (this._counters.get(key)?.value || 0) + Number(value || 0) });
  }

  setGauge(name, labels = {}, value = 0) {
    if (!this.enabled) return;
    const metric = this._name(name);
    const normalized = normalizeLabels(labels, this.allowedLabels);
    const key = labelKey(metric, normalized);
    if (!this._canCreate(this._gauges, key)) return;
    this._gauges.set(key, { name: metric, labels: normalized, value: Number(value) || 0 });
  }

  observe(name, seconds, labels = {}, buckets = this.buckets) {
    if (!this.enabled) return;
    const numeric = Number(seconds);
    if (!Number.isFinite(numeric) || numeric < 0) return;
    const metric = this._name(name);
    const normalized = normalizeLabels(labels, this.allowedLabels);
    const key = labelKey(metric, normalized);
    if (!this._canCreate(this._histograms, key)) return;
    let histogram = this._histograms.get(key);
    if (!histogram) {
      histogram = { name: metric, labels: normalized, buckets: buckets.slice(), counts: new Array(buckets.length + 1).fill(0), count: 0, sum: 0, min: Infinity, max: 0 };
      this._histograms.set(key, histogram);
    }
    let index = histogram.buckets.findIndex((boundary) => numeric <= boundary);
    if (index === -1) index = histogram.counts.length - 1;
    histogram.counts[index]++;
    histogram.count++;
    histogram.sum += numeric;
    histogram.min = Math.min(histogram.min, numeric);
    histogram.max = Math.max(histogram.max, numeric);
  }

  timer(name, labels = {}) {
    const started = performance.now();
    let stopped = false;
    return (extraLabels = {}) => {
      const seconds = Math.max(0, performance.now() - started) / 1000;
      if (!stopped) this.observe(name, seconds, { ...labels, ...extraLabels });
      stopped = true;
      return seconds;
    };
  }

  snapshot() {
    const counters = Object.create(null);
    const gauges = Object.create(null);
    const histograms = Object.create(null);
    for (const [key, entry] of this._counters) counters[key] = entry.value;
    for (const [key, entry] of this._gauges) gauges[key] = entry.value;
    for (const [key, entry] of this._histograms) {
      histograms[key] = {
        buckets: entry.buckets.slice(),
        counts: entry.counts.slice(),
        count: entry.count,
        sum: entry.sum,
        min: entry.count ? entry.min : 0,
        max: entry.max,
        avg: entry.count ? entry.sum / entry.count : 0,
      };
    }
    return { counters, gauges, histograms, droppedSeries: this._droppedSeries, uptimeMs: Date.now() - this.createdAt };
  }

  reset() {
    this._counters.clear();
    this._gauges.clear();
    this._histograms.clear();
    this._droppedSeries = 0;
    this.createdAt = Date.now();
  }

  toPrometheus() {
    const lines = [];
    for (const entry of this._counters.values()) lines.push(`${entry.name}${formatLabels(entry.labels)} ${number(entry.value)}`);
    for (const entry of this._gauges.values()) lines.push(`${entry.name}${formatLabels(entry.labels)} ${number(entry.value)}`);
    for (const entry of this._histograms.values()) {
      let cumulative = 0;
      for (let index = 0; index < entry.buckets.length; index++) {
        cumulative += entry.counts[index];
        lines.push(`${entry.name}_bucket${formatLabels({ ...entry.labels, le: entry.buckets[index] })} ${cumulative}`);
      }
      cumulative += entry.counts[entry.counts.length - 1];
      lines.push(`${entry.name}_bucket${formatLabels({ ...entry.labels, le: '+Inf' })} ${cumulative}`);
      lines.push(`${entry.name}_sum${formatLabels(entry.labels)} ${number(entry.sum)}`);
      lines.push(`${entry.name}_count${formatLabels(entry.labels)} ${entry.count}`);
    }
    lines.push(`${this.prefix}_metrics_dropped_series_total ${this._droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  _name(name) {
    const normalized = normalizeMetricName(name);
    return normalized.startsWith(`${this.prefix}_`) ? normalized : `${this.prefix}_${normalized}`;
  }

  _canCreate(map, key) {
    if (map.has(key)) return true;
    const total = this._counters.size + this._gauges.size + this._histograms.size;
    if (total < this.maxSeries) return true;
    this._droppedSeries++;
    return false;
  }
}

function formatLabels(labels) {
  const entries = Object.entries(labels || {});
  if (entries.length === 0) return '';
  return `{${entries.map(([key, value]) => `${key}="${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`).join(',')}}`;
}

function number(value) {
  return Number.isFinite(value) ? String(value) : '0';
}

export default HashMetrics;
