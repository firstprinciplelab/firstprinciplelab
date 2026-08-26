'use strict';

import { now, clampInt } from './utils.js';

function sanitizeMetricName(value) {
  return String(value).replace(/[^a-zA-Z0-9_:]/g, '_').replace(/_{2,}/g, '_');
}

export class FakerMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = sanitizeMetricName(options.prefix || 'rawnode_faker');
    this.slowMs = Number(options.slowMs ?? 25);
    this.historyLimit = clampInt(options.historyLimit, 256, 0, 100_000);
    this._counters = new Map();
    this._gauges = new Map();
    this._histograms = new Map();
    this._recent = [];
    this.createdAt = Date.now();
  }

  increment(name, amount = 1, labels = undefined) {
    if (!this.enabled) return 0;
    const key = this._key(name, labels);
    const next = (this._counters.get(key) || 0) + Number(amount || 0);
    this._counters.set(key, next);
    return next;
  }

  gauge(name, value, labels = undefined) {
    if (!this.enabled) return value;
    this._gauges.set(this._key(name, labels), Number(value));
    return value;
  }

  observe(name, value, labels = undefined) {
    if (!this.enabled) return value;
    const n = Number(value);
    const key = this._key(name, labels);
    const record = this._histograms.get(key) || { count: 0, sum: 0, min: Infinity, max: -Infinity };
    record.count++;
    record.sum += n;
    record.min = Math.min(record.min, n);
    record.max = Math.max(record.max, n);
    this._histograms.set(key, record);
    return n;
  }

  timer(name, labels = undefined) {
    const started = now();
    let ended = false;
    return (extraLabels = undefined) => {
      if (ended) return 0;
      ended = true;
      const duration = now() - started;
      const combined = extraLabels ? { ...(labels || {}), ...extraLabels } : labels;
      this.observe(`${name}_duration_ms`, duration, combined);
      if (duration >= this.slowMs) this.increment(`${name}_slow_total`, 1, combined);
      return duration;
    };
  }

  event(name, metadata = {}) {
    if (!this.enabled || this.historyLimit === 0) return;
    this._recent.push({ name, at: Date.now(), metadata });
    if (this._recent.length > this.historyLimit) this._recent.splice(0, this._recent.length - this.historyLimit);
  }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      uptimeMs: Date.now() - this.createdAt,
      counters: Object.fromEntries(this._counters),
      gauges: Object.fromEntries(this._gauges),
      histograms: Object.fromEntries(Array.from(this._histograms, ([key, value]) => [key, {
        ...value,
        min: value.min === Infinity ? 0 : value.min,
        max: value.max === -Infinity ? 0 : value.max,
        avg: value.count ? value.sum / value.count : 0,
      }])),
      recent: this._recent.slice(),
    };
  }

  prometheus() {
    const lines = [];
    const write = (name, value) => lines.push(`${sanitizeMetricName(`${this.prefix}_${name}`)} ${Number(value) || 0}`);
    for (const [name, value] of this._counters) write(name, value);
    for (const [name, value] of this._gauges) write(name, value);
    for (const [name, value] of this._histograms) {
      write(`${name}_count`, value.count);
      write(`${name}_sum`, value.sum);
      write(`${name}_min`, value.min === Infinity ? 0 : value.min);
      write(`${name}_max`, value.max === -Infinity ? 0 : value.max);
    }
    write('uptime_ms', Date.now() - this.createdAt);
    return `${lines.join('\n')}\n`;
  }

  reset() {
    this._counters.clear();
    this._gauges.clear();
    this._histograms.clear();
    this._recent.length = 0;
    this.createdAt = Date.now();
  }

  _key(name, labels) {
    const base = sanitizeMetricName(name);
    if (!labels || typeof labels !== 'object' || Object.keys(labels).length === 0) return base;
    const suffix = Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${sanitizeMetricName(key)}_${sanitizeMetricName(value)}`)
      .join('__');
    return `${base}__${suffix}`;
  }
}

export default FakerMetrics;
