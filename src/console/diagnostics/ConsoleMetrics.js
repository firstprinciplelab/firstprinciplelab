'use strict';

import { performance } from 'node:perf_hooks';

export class ConsoleMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawnode_console';
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 256);
    this.slowMs = Math.max(0, Number(options.slowMs) || 100);
    this.createdAt = Date.now();
    this.counters = new Map();
    this.gauges = new Map();
    this.durations = new Map();
    this.active = 0;
    this.history = [];
  }

  increment(name, value = 1, labels = {}) {
    if (typeof value === 'object') { labels = value; value = 1; }
    if (!this.enabled) return 0;
    const key = metricKey(name, labels);
    const record = this.counters.get(key) || { name: String(name), labels: normalizeLabels(labels), value: 0 };
    record.value += Number(value || 0);
    this.counters.set(key, record);
    return record.value;
  }

  gauge(name, value, labels = {}) {
    if (!this.enabled) return Number(value || 0);
    const key = metricKey(name, labels);
    this.gauges.set(key, { name: String(name), labels: normalizeLabels(labels), value: Number(value || 0) });
    return Number(value || 0);
  }

  observe(name, valueMs, labels = {}) {
    if (!this.enabled) return null;
    const key = metricKey(name, labels);
    const bucket = this.durations.get(key) || {
      name: String(name), labels: normalizeLabels(labels), count: 0, totalMs: 0, maxMs: 0, minMs: Number.POSITIVE_INFINITY,
    };
    const value = Math.max(0, Number(valueMs) || 0);
    bucket.count++;
    bucket.totalMs += value;
    bucket.maxMs = Math.max(bucket.maxMs, value);
    bucket.minMs = Math.min(bucket.minMs, value);
    this.durations.set(key, bucket);
    return bucket;
  }

  start(command, metadata = {}) {
    const started = performance.now();
    this.active++;
    this.gauge('active', this.active);
    this.increment('runs_total', 1, { command });
    return {
      finish: (status = 'succeeded', details = {}) => {
        const durationMs = Math.max(0, performance.now() - started);
        this.active = Math.max(0, this.active - 1);
        this.gauge('active', this.active);
        this.increment(`${normalizeMetric(status)}_total`, 1, { command });
        if (durationMs >= this.slowMs) this.increment('slow_total', 1, { command });
        this.observe('duration_seconds', durationMs, { command });
        const record = { at: new Date().toISOString(), command, status, durationMs, ...metadata, ...details };
        if (this.historyLimit > 0) {
          this.history.push(record);
          if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
        }
        return durationMs;
      },
    };
  }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      uptimeMs: Date.now() - this.createdAt,
      active: this.active,
      counters: Array.from(this.counters.values(), cloneMetric),
      gauges: Array.from(this.gauges.values(), cloneMetric),
      durations: Array.from(this.durations.values(), (value) => ({
        ...cloneMetric(value),
        minMs: Number.isFinite(value.minMs) ? value.minMs : 0,
        averageMs: value.count ? value.totalMs / value.count : 0,
      })),
      history: this.history.map((item) => ({ ...item })),
    };
  }

  prometheus() {
    const lines = [];
    for (const metric of this.counters.values()) lines.push(formatMetric(this.prefix, metric.name, metric.value, metric.labels));
    for (const metric of this.gauges.values()) lines.push(formatMetric(this.prefix, metric.name, metric.value, metric.labels));
    for (const metric of this.durations.values()) {
      const base = String(metric.name).replace(/_seconds$/, '');
      lines.push(formatMetric(this.prefix, `${base}_seconds_count`, metric.count, metric.labels));
      lines.push(formatMetric(this.prefix, `${base}_seconds_sum`, metric.totalMs / 1000, metric.labels));
      lines.push(formatMetric(this.prefix, `${base}_seconds_max`, metric.maxMs / 1000, metric.labels));
    }
    return `${lines.join('\n')}\n`;
  }

  reset() {
    this.counters.clear();
    this.gauges.clear();
    this.durations.clear();
    this.history.length = 0;
    this.active = 0;
  }
}

function normalizeLabels(labels) {
  const output = {};
  for (const [key, value] of Object.entries(labels || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (value == null) continue;
    output[String(key)] = String(value);
  }
  return output;
}
function metricKey(name, labels) { return `${name}|${JSON.stringify(normalizeLabels(labels))}`; }
function cloneMetric(value) { return { ...value, labels: { ...(value.labels || {}) } }; }
function normalizeMetric(value) { return String(value).replace(/[^a-zA-Z0-9_:]/g, '_'); }
function formatMetric(prefix, name, value, labels) {
  const metric = `${normalizeMetric(prefix)}_${normalizeMetric(name)}`;
  const entries = Object.entries(labels || {});
  const suffix = entries.length
    ? `{${entries.map(([key, item]) => `${normalizeMetric(key)}="${escapeLabel(item)}"`).join(',')}}`
    : '';
  return `${metric}${suffix} ${Number(value)}`;
}
function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }

export default ConsoleMetrics;
