'use strict';

import { deepFreeze, sanitizeIdentifier } from '../support/safe.js';

export class SecurityMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = sanitizeMetric(options.prefix || 'rawnode_security');
    this.maxSeries = Math.max(64, Number(options.maxSeries) || 4_096);
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 512);
    this.series = new Map();
    this.history = [];
    this.droppedSeries = 0;
  }

  inc(name, value = 1, labels = {}) {
    if (value && typeof value === 'object') { labels = value; value = 1; }
    const amount = finite(value, 1);
    return this._update('counter', name, amount, labels, (current, increment) => current + increment);
  }

  gauge(name, value, labels = {}) {
    return this._update('gauge', name, finite(value, 0), labels, (_current, amount) => amount);
  }

  observe(name, value, labels = {}) {
    if (!this.enabled) return null;
    const amount = finite(value, 0);
    const entry = this._entry('histogram', name, labels, {
      count: 0,
      sum: 0,
      min: Number.POSITIVE_INFINITY,
      max: Number.NEGATIVE_INFINITY,
    });
    if (!entry) return null;
    entry.value.count++;
    entry.value.sum += amount;
    entry.value.min = Math.min(entry.value.min, amount);
    entry.value.max = Math.max(entry.value.max, amount);
    entry.updatedAt = Date.now();
    this._history('observe', name, amount, labels);
    return { ...entry.value };
  }

  _update(type, name, value, labels, reducer) {
    if (!this.enabled) return null;
    const entry = this._entry(type, name, labels, 0);
    if (!entry) return null;
    entry.value = reducer(entry.value, value);
    entry.updatedAt = Date.now();
    this._history(type, name, value, labels);
    return entry.value;
  }

  _entry(type, name, labels, initialValue) {
    const normalizedName = sanitizeMetric(name);
    const normalizedLabels = normalizeLabels(labels);
    const key = `${type}:${normalizedName}:${JSON.stringify(normalizedLabels)}`;
    let entry = this.series.get(key);
    if (!entry) {
      if (this.series.size >= this.maxSeries) { this.droppedSeries++; return null; }
      entry = { type, name: normalizedName, labels: normalizedLabels, value: clone(initialValue), updatedAt: Date.now() };
      this.series.set(key, entry);
    }
    return entry;
  }

  _history(type, name, value, labels) {
    if (!this.historyLimit) return;
    this.history.push(Object.freeze({ type, name: sanitizeMetric(name), value, labels: normalizeLabels(labels), at: Date.now() }));
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }

  snapshot() {
    return deepFreeze({
      enabled: this.enabled,
      prefix: this.prefix,
      series: [...this.series.values()].map((entry) => ({ ...entry, value: clone(entry.value) })),
      droppedSeries: this.droppedSeries,
      history: [...this.history],
    });
  }

  prometheus() {
    const lines = [];
    for (const entry of this.series.values()) {
      const name = `${this.prefix}_${entry.name}`;
      const labels = formatLabels(entry.labels);
      if (entry.type === 'histogram') {
        lines.push(`${name}_count${labels} ${entry.value.count}`);
        lines.push(`${name}_sum${labels} ${number(entry.value.sum)}`);
        lines.push(`${name}_min${labels} ${number(entry.value.min === Number.POSITIVE_INFINITY ? 0 : entry.value.min)}`);
        lines.push(`${name}_max${labels} ${number(entry.value.max === Number.NEGATIVE_INFINITY ? 0 : entry.value.max)}`);
      } else {
        lines.push(`${name}${labels} ${number(entry.value)}`);
      }
    }
    lines.push(`${this.prefix}_metrics_dropped_series_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  clear() {
    const count = this.series.size;
    this.series.clear();
    this.history.length = 0;
    return count;
  }
}

function sanitizeMetric(value) {
  return sanitizeIdentifier(value, 'metric', 128)
    .replace(/[^a-zA-Z0-9_:]/g, '_')
    .replace(/^([^a-zA-Z_:])/, '_$1');
}

function normalizeLabels(value) {
  const output = {};
  for (const key of Object.keys(value || {}).sort()) output[sanitizeMetric(key)] = sanitizeIdentifier(value[key], 'unknown', 128);
  return Object.freeze(output);
}

function formatLabels(labels) {
  const entries = Object.entries(labels);
  if (!entries.length) return '';
  const escaped = entries.map(([key, value]) => `${key}="${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`);
  return `{${escaped.join(',')}}`;
}

function finite(value, fallback = 0) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
function number(value) { return finite(value, 0); }
function clone(value) { return value && typeof value === 'object' ? { ...value } : value; }

export default SecurityMetrics;
