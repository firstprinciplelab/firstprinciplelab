'use strict';

const DEFAULT_BUCKETS = Object.freeze([1, 2, 5, 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000]);
const HIGH_CARDINALITY = /(?:user|subject|actor|token|session|device|request|correlation|email|ip|fingerprint).*(?:id|hash)?$/i;

/** Bounded, Prometheus-compatible authentication metrics registry. */
export class AuthMetrics {
  constructor(options = {}) {
    this.prefix = sanitizeName(options.prefix || 'rawnode_auth');
    this.enabled = options.enabled !== false;
    this.maxSeries = Math.max(16, Number(options.maxSeries ?? 4_096));
    this.maxLabelValueBytes = Math.max(8, Number(options.maxLabelValueBytes ?? 128));
    this.allowedLabels = normalizeAllowedLabels(options.allowedLabels || {});
    this.buckets = Object.freeze([...(options.buckets || DEFAULT_BUCKETS)].map(Number).filter(Number.isFinite).sort((a, b) => a - b));
    this.counters = new Map();
    this.gauges = new Map();
    this.timings = new Map();
    this.rejectedSeries = 0;
    this.rejectedLabels = 0;
    this.lastError = null;
    this.startedAt = Date.now();
  }

  inc(name, labels = {}, value = 1) {
    if (!this.enabled) return 0;
    const descriptor = this._descriptor(name, labels);
    if (!descriptor) return 0;
    const next = (this.counters.get(descriptor.key)?.value || 0) + Number(value || 0);
    this.counters.set(descriptor.key, { ...descriptor, value: next });
    return next;
  }

  gauge(name, value, labels = {}) {
    if (!this.enabled) return 0;
    const descriptor = this._descriptor(name, labels);
    if (!descriptor) return 0;
    const number = Number(value || 0);
    this.gauges.set(descriptor.key, { ...descriptor, value: number });
    return number;
  }

  observe(name, milliseconds, labels = {}) {
    if (!this.enabled) return null;
    const descriptor = this._descriptor(name, labels);
    if (!descriptor) return null;
    const value = Math.max(0, Number(milliseconds) || 0);
    const rec = this.timings.get(descriptor.key) || { ...descriptor, count: 0, sum: 0, max: 0, min: Infinity, buckets: new Array(this.buckets.length).fill(0) };
    rec.count++;
    rec.sum += value;
    rec.max = Math.max(rec.max, value);
    rec.min = Math.min(rec.min, value);
    for (let index = 0; index < this.buckets.length; index++) if (value <= this.buckets[index]) rec.buckets[index]++;
    this.timings.set(descriptor.key, rec);
    return rec;
  }

  error(error, labels = {}) {
    this.lastError = { message: error?.message || String(error), code: error?.code || null, at: Date.now() };
    this.inc('errors_total', { ...labels, code: error?.code || 'error' });
  }

  async time(name, labels, callback) {
    if (typeof labels === 'function') { callback = labels; labels = {}; }
    const started = globalThis.performance?.now?.() ?? Date.now();
    try { return await callback(); }
    catch (error) { this.error(error, labels); throw error; }
    finally { this.observe(name, (globalThis.performance?.now?.() ?? Date.now()) - started, labels); }
  }

  snapshot() {
    return Object.freeze({
      prefix: this.prefix,
      enabled: this.enabled,
      uptimeMs: Date.now() - this.startedAt,
      series: this._seriesCount(),
      maxSeries: this.maxSeries,
      rejectedSeries: this.rejectedSeries,
      rejectedLabels: this.rejectedLabels,
      counters: Object.fromEntries([...this.counters].map(([key, rec]) => [key, rec.value])),
      gauges: Object.fromEntries([...this.gauges].map(([key, rec]) => [key, rec.value])),
      timings: Object.fromEntries([...this.timings].map(([key, rec]) => [key, { count: rec.count, totalMs: rec.sum, maxMs: rec.max, minMs: Number.isFinite(rec.min) ? rec.min : 0, averageMs: rec.count ? rec.sum / rec.count : 0, buckets: Object.fromEntries(this.buckets.map((bucket, index) => [bucket, rec.buckets[index]])) }])),
      lastError: this.lastError,
    });
  }

  prometheus() {
    const lines = [];
    for (const rec of this.counters.values()) lines.push(`${this.prefix}_${rec.name}${labelText(rec.labels)} ${number(rec.value)}`);
    for (const rec of this.gauges.values()) lines.push(`${this.prefix}_${rec.name}${labelText(rec.labels)} ${number(rec.value)}`);
    for (const rec of this.timings.values()) {
      const base = `${this.prefix}_${rec.name}`;
      for (let index = 0; index < this.buckets.length; index++) lines.push(`${base}_bucket${labelText({ ...rec.labels, le: String(this.buckets[index]) })} ${rec.buckets[index]}`);
      lines.push(`${base}_bucket${labelText({ ...rec.labels, le: '+Inf' })} ${rec.count}`);
      lines.push(`${base}_count${labelText(rec.labels)} ${rec.count}`);
      lines.push(`${base}_sum${labelText(rec.labels)} ${number(rec.sum)}`);
      lines.push(`${base}_max${labelText(rec.labels)} ${number(rec.max)}`);
      lines.push(`${base}_min${labelText(rec.labels)} ${number(Number.isFinite(rec.min) ? rec.min : 0)}`);
    }
    lines.push(`${this.prefix}_metrics_rejected_series_total ${this.rejectedSeries}`);
    lines.push(`${this.prefix}_metrics_rejected_labels_total ${this.rejectedLabels}`);
    return `${lines.join('\n')}\n`;
  }

  reset() { this.counters.clear(); this.gauges.clear(); this.timings.clear(); this.rejectedSeries = 0; this.rejectedLabels = 0; return this; }
  close() { this.reset(); }

  _descriptor(name, labels) {
    const metric = sanitizeName(name);
    const normalized = this._labels(metric, labels);
    const key = `${metric}${labelText(normalized)}`;
    if (!this.counters.has(key) && !this.gauges.has(key) && !this.timings.has(key) && this._seriesCount() >= this.maxSeries) { this.rejectedSeries++; return null; }
    return { key, name: metric, labels: normalized };
  }

  _labels(metric, labels = {}) {
    const output = Object.create(null);
    const allow = this.allowedLabels.get(metric) || this.allowedLabels.get('*') || null;
    for (const [rawKey, rawValue] of Object.entries(labels || {})) {
      if (rawValue == null) continue;
      const key = sanitizeName(rawKey);
      if (HIGH_CARDINALITY.test(key) || (allow && !allow.has(key))) { this.rejectedLabels++; continue; }
      let value = String(rawValue).replace(/[\x00-\x1f\x7f]/g, '').slice(0, this.maxLabelValueBytes);
      if (!value) value = 'unknown';
      output[key] = value;
    }
    return Object.freeze(Object.fromEntries(Object.entries(output).sort(([a], [b]) => a.localeCompare(b))));
  }
  _seriesCount() { return this.counters.size + this.gauges.size + this.timings.size; }
}

function normalizeAllowedLabels(input) { const output = new Map(); for (const [name, values] of Object.entries(input || {})) output.set(sanitizeName(name), new Set((Array.isArray(values) ? values : [values]).map(sanitizeName))); return output; }
function sanitizeName(value) { return String(value || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_').replace(/^\d/, '_$&'); }
function labelText(labels = {}) { const entries = Object.entries(labels); return entries.length ? `{${entries.map(([key, value]) => `${key}="${escapeLabel(value)}"`).join(',')}}` : ''; }
function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"'); }
function number(value) { const output = Number(value); return Number.isFinite(output) ? String(output) : '0'; }
export default AuthMetrics;
