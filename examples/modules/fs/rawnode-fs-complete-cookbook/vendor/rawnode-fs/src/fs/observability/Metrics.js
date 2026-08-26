'use strict';

import { performance } from 'node:perf_hooks';

const DEFAULT_LABELS = Object.freeze(new Set(['op', 'mount', 'driver', 'code', 'state', 'result']));

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[index];
}
function metricName(value) {
  return String(value || 'metric').replace(/[^a-zA-Z0-9_:]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
}
function labelValue(value) {
  const text = String(value ?? 'unknown').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128);
  return text || 'unknown';
}

export class Metrics {
  constructor(options = {}) {
    this.historyLimit = Math.max(32, Math.min(100_000, Number(options.historyLimit) || 2048));
    this.maxSeries = Math.max(16, Number(options.maxSeries || 2048));
    this.allowedLabels = new Set(options.allowedLabels || DEFAULT_LABELS);
    this.counters = new Map();
    this.histograms = new Map();
    this.gauges = new Map();
    this.series = new Set();
    this.droppedSeries = 0;
  }

  inc(name, by = 1, labels = null) {
    const key = this._key(name, labels);
    if (!key) return false;
    this.counters.set(key, (this.counters.get(key) || 0) + (Number(by) || 0));
    return true;
  }

  gauge(name, value, labels = null) {
    const key = this._key(name, labels);
    if (!key) return false;
    this.gauges.set(key, Number(value) || 0);
    return true;
  }

  observe(name, value, labels = null) {
    const key = this._key(name, labels);
    if (!key) return false;
    let values = this.histograms.get(key);
    if (!values) this.histograms.set(key, (values = []));
    values.push(Number(value) || 0);
    if (values.length > this.historyLimit) values.splice(0, values.length - this.historyLimit);
    return true;
  }

  async time(name, fn, labels = null) {
    const started = performance.now();
    try { return await fn(); }
    finally { this.observe(name, performance.now() - started, labels); }
  }

  snapshot() {
    const histograms = {};
    for (const [key, values] of this.histograms) {
      histograms[key] = {
        count: values.length,
        min: values.length ? Math.min(...values) : 0,
        max: values.length ? Math.max(...values) : 0,
        avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
        p50: percentile(values, 0.50),
        p95: percentile(values, 0.95),
        p99: percentile(values, 0.99),
      };
    }
    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms,
      series: this.series.size,
      maxSeries: this.maxSeries,
      droppedSeries: this.droppedSeries,
    };
  }

  prometheus({ prefix = 'rawnode_fs' } = {}) {
    const lines = [];
    const write = (key, suffix, value) => {
      const parsed = parseKey(key);
      const labels = Object.entries(parsed.labels)
        .map(([name, entry]) => `${name}="${escapeLabel(entry)}"`)
        .join(',');
      lines.push(`${metricName(prefix)}_${metricName(parsed.name)}${suffix}${labels ? `{${labels}}` : ''} ${Number(value) || 0}`);
    };
    for (const [key, value] of this.counters) write(key, '', value);
    for (const [key, value] of this.gauges) write(key, '', value);
    for (const [key, values] of this.histograms) {
      write(key, '_count', values.length);
      write(key, '_p50', percentile(values, 0.50));
      write(key, '_p95', percentile(values, 0.95));
      write(key, '_p99', percentile(values, 0.99));
    }
    lines.push(`${metricName(prefix)}_metric_series ${this.series.size}`);
    lines.push(`${metricName(prefix)}_metric_series_dropped_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  reset() {
    this.counters.clear();
    this.histograms.clear();
    this.gauges.clear();
    this.series.clear();
    this.droppedSeries = 0;
  }

  _key(name, labels) {
    const normalizedName = metricName(name);
    const safeLabels = {};
    for (const key of Object.keys(labels || {}).sort()) {
      if (!this.allowedLabels.has(key)) continue;
      safeLabels[metricName(key)] = labelValue(labels[key]);
    }
    const suffix = Object.entries(safeLabels).map(([key, value]) => `${key}=${value}`).join(',');
    const series = suffix ? `${normalizedName}{${suffix}}` : normalizedName;
    if (!this.series.has(series) && this.series.size >= this.maxSeries) {
      this.droppedSeries++;
      return null;
    }
    this.series.add(series);
    return series;
  }
}

function parseKey(key) {
  const text = String(key);
  const index = text.indexOf('{');
  if (index === -1) return { name: text, labels: {} };
  const labels = {};
  for (const pair of text.slice(index + 1, -1).split(',')) {
    const equal = pair.indexOf('=');
    if (equal > 0) labels[pair.slice(0, equal)] = pair.slice(equal + 1);
  }
  return { name: text.slice(0, index), labels };
}
function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}

export default Metrics;
