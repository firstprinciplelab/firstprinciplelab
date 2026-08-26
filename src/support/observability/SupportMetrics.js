'use strict';

import { normalizeLabels, stableStringify } from '../safe.js';

const DEFAULT_BUCKETS = Object.freeze([0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1_000, 5_000, 15_000, 30_000]);

export class SupportMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = String(options.prefix || 'rawnode_support').replace(/[^a-zA-Z0-9_:]/g, '_');
    this.maxSeries = Math.max(32, Number(options.maxSeries) || 4_096);
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 512);
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.history = [];
    this.droppedSeries = 0;
  }

  increment(name, labels = {}, value = 1) {
    if (!this.enabled) return 0;
    const key = seriesKey(name, labels);
    if (!this._admit(key, this.counters)) return 0;
    const next = (this.counters.get(key)?.value || 0) + Number(value || 0);
    this.counters.set(key, { name: metricName(name), labels: normalizeLabels(labels), value: next });
    this._remember({ type: 'counter', name, labels, value: next });
    return next;
  }

  gauge(name, value, labels = {}) {
    if (!this.enabled) return Number(value) || 0;
    const key = seriesKey(name, labels);
    if (!this._admit(key, this.gauges)) return 0;
    const number = Number(value) || 0;
    this.gauges.set(key, { name: metricName(name), labels: normalizeLabels(labels), value: number });
    return number;
  }

  gaugeValue(name, labels = {}) { return this.gauges.get(seriesKey(name, labels))?.value || 0; }

  observe(name, value, labels = {}, buckets = DEFAULT_BUCKETS) {
    if (!this.enabled) return;
    const key = seriesKey(name, labels);
    if (!this._admit(key, this.histograms)) return;
    let series = this.histograms.get(key);
    if (!series) {
      series = { name: metricName(name), labels: normalizeLabels(labels), count: 0, sum: 0, min: Infinity, max: -Infinity, buckets: [...buckets].sort((a, b) => a - b).map((le) => ({ le, count: 0 })) };
      this.histograms.set(key, series);
    }
    const number = Number(value);
    if (!Number.isFinite(number)) return;
    series.count++;
    series.sum += number;
    series.min = Math.min(series.min, number);
    series.max = Math.max(series.max, number);
    for (const bucket of series.buckets) if (number <= bucket.le) bucket.count++;
  }

  middleware(route) { this.increment('route_middleware_total', { route: route?.nameOrSignature || route?.name || 'anonymous' }); }

  snapshot() {
    return Object.freeze({
      enabled: this.enabled,
      prefix: this.prefix,
      droppedSeries: this.droppedSeries,
      counters: Object.freeze(Array.from(this.counters.values(), (entry) => Object.freeze({ ...entry }))),
      gauges: Object.freeze(Array.from(this.gauges.values(), (entry) => Object.freeze({ ...entry }))),
      histograms: Object.freeze(Array.from(this.histograms.values(), (entry) => Object.freeze({ ...entry, buckets: Object.freeze(entry.buckets.map((bucket) => Object.freeze({ ...bucket }))) }))),
      history: Object.freeze(this.history.map((entry) => Object.freeze({ ...entry }))),
    });
  }

  prometheus() {
    const lines = [];
    for (const series of this.counters.values()) lines.push(`${this.prefix}_${series.name}${formatLabels(series.labels)} ${series.value}`);
    for (const series of this.gauges.values()) lines.push(`${this.prefix}_${series.name}${formatLabels(series.labels)} ${series.value}`);
    for (const series of this.histograms.values()) {
      const base = `${this.prefix}_${series.name}`;
      for (const bucket of series.buckets) lines.push(`${base}_bucket${formatLabels({ ...series.labels, le: bucket.le })} ${bucket.count}`);
      lines.push(`${base}_bucket${formatLabels({ ...series.labels, le: '+Inf' })} ${series.count}`);
      lines.push(`${base}_sum${formatLabels(series.labels)} ${series.sum}`);
      lines.push(`${base}_count${formatLabels(series.labels)} ${series.count}`);
    }
    lines.push(`${this.prefix}_metrics_dropped_series_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  reset() { this.counters.clear(); this.gauges.clear(); this.histograms.clear(); this.history.length = 0; this.droppedSeries = 0; }
  _admit(key, map) { if (map.has(key) || this.counters.size + this.gauges.size + this.histograms.size < this.maxSeries) return true; this.droppedSeries++; return false; }
  _remember(entry) { if (!this.historyLimit) return; this.history.push({ ...entry, at: Date.now() }); if (this.history.length > this.historyLimit) this.history.shift(); }
}

function metricName(name) { return String(name || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_'); }
function seriesKey(name, labels) { return `${metricName(name)}|${stableStringify(normalizeLabels(labels))}`; }
function formatLabels(labels) {
  const entries = Object.entries(labels || {});
  if (!entries.length) return '';
  return `{${entries.map(([key, value]) => `${key}="${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`).join(',')}}`;
}

export default SupportMetrics;
