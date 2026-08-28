'use strict';
// src/redis/observability/RedisMetrics.js
import { performance } from 'node:perf_hooks';

const DEFAULT_BUCKETS = Object.freeze([0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]);

function sanitizeName(name) {
  return String(name || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_');
}

function normalizeLabels(labels) {
  if (!labels || typeof labels !== 'object') return Object.freeze({});
  const out = {};
  for (const key of Object.keys(labels).sort()) {
    const value = labels[key];
    if (value === undefined || value === null || value === '') continue;
    out[sanitizeName(key)] = String(value);
  }
  return Object.freeze(out);
}

function seriesKey(name, labels) {
  const normalized = normalizeLabels(labels);
  const suffix = Object.entries(normalized).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(',');
  return { key: suffix ? `${name}{${suffix}}` : name, labels: normalized };
}

function cloneHistogram(entry) {
  return {
    name: entry.name,
    labels: { ...entry.labels },
    buckets: entry.buckets.slice(),
    counts: entry.counts.slice(),
    sum: entry.sum,
    count: entry.count,
  };
}

export class RedisMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = sanitizeName(options.prefix || options.prometheusPrefix || 'rawnode_redis');
    this.maxSeries = Math.max(32, Number(options.maxSeries || 4_096));
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.droppedSeries = 0;
    this.createdAt = Date.now();
  }

  _name(name) {
    const raw = sanitizeName(name);
    return raw.startsWith(`${this.prefix}_`) ? raw : `${this.prefix}_${raw}`;
  }

  _admit(map, key) {
    if (map.has(key)) return true;
    const total = this.counters.size + this.gauges.size + this.histograms.size;
    if (total >= this.maxSeries) {
      this.droppedSeries++;
      return false;
    }
    return true;
  }

  inc(name, value = 1, labels = undefined) {
    if (value && typeof value === 'object' && labels === undefined) {
      labels = value;
      value = 1;
    }
    if (!this.enabled) return 0;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.counters, key)) return 0;
    const entry = this.counters.get(key) || { name: metric, labels: normalized, value: 0 };
    entry.value += Number(value) || 0;
    this.counters.set(key, entry);
    return entry.value;
  }

  set(name, value, labels = undefined) {
    if (value && typeof value === 'object' && labels !== undefined && typeof labels !== 'object') {
      const actualValue = labels;
      labels = value;
      value = actualValue;
    }
    if (!this.enabled) return Number(value) || 0;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.gauges, key)) return 0;
    const entry = { name: metric, labels: normalized, value: Number(value) || 0 };
    this.gauges.set(key, entry);
    return entry.value;
  }

  add(name, value, labels = undefined) {
    if (!this.enabled) return 0;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.gauges, key)) return 0;
    const entry = this.gauges.get(key) || { name: metric, labels: normalized, value: 0 };
    entry.value += Number(value) || 0;
    this.gauges.set(key, entry);
    return entry.value;
  }

  observe(name, value, labels = undefined, buckets = DEFAULT_BUCKETS) {
    if (!this.enabled) return;
    const metric = this._name(name);
    const { key, labels: normalized } = seriesKey(metric, labels);
    if (!this._admit(this.histograms, key)) return;
    let entry = this.histograms.get(key);
    if (!entry) {
      const sorted = Array.from(buckets || DEFAULT_BUCKETS).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
      entry = {
        name: metric,
        labels: normalized,
        buckets: sorted,
        counts: new Array(sorted.length + 1).fill(0),
        sum: 0,
        count: 0,
      };
      this.histograms.set(key, entry);
    }
    const n = Number(value) || 0;
    let index = entry.buckets.findIndex((boundary) => n <= boundary);
    if (index === -1) index = entry.counts.length - 1;
    entry.counts[index]++;
    entry.sum += n;
    entry.count++;
  }

  startTimer(name, labels = undefined) {
    const started = performance.now();
    return (extraLabels = undefined) => {
      const seconds = (performance.now() - started) / 1000;
      this.observe(name, seconds, { ...(labels || {}), ...(extraLabels || {}) });
      return seconds;
    };
  }

  snapshot() {
    return {
      enabled: this.enabled,
      prefix: this.prefix,
      createdAt: this.createdAt,
      uptimeMs: Date.now() - this.createdAt,
      droppedSeries: this.droppedSeries,
      counters: Array.from(this.counters.values(), (entry) => ({ ...entry, labels: { ...entry.labels } })),
      gauges: Array.from(this.gauges.values(), (entry) => ({ ...entry, labels: { ...entry.labels } })),
      histograms: Array.from(this.histograms.values(), cloneHistogram),
    };
  }

  reset() {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.droppedSeries = 0;
    this.createdAt = Date.now();
  }
}

export { DEFAULT_BUCKETS };
export default RedisMetrics;
