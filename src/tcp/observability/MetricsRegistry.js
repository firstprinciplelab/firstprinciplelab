'use strict';

function sanitizeMetricName(value) {
  const name = String(value || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_');
  return /^[a-zA-Z_:]/.test(name) ? name : `_${name}`;
}

function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"'); }

class Histogram {
  constructor(buckets = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]) {
    this.buckets = Array.from(new Set(buckets.map(Number).filter(Number.isFinite))).sort((a, b) => a - b);
    this.counts = new Array(this.buckets.length + 1).fill(0);
    this.sum = 0;
    this.count = 0;
  }
  observe(value) {
    const v = Number(value); if (!Number.isFinite(v)) return;
    this.sum += v; this.count++;
    let index = this.buckets.findIndex((bucket) => v <= bucket);
    if (index < 0) index = this.counts.length - 1;
    this.counts[index]++;
  }
  cumulativeCounts() {
    const out = []; let total = 0;
    for (const count of this.counts) { total += count; out.push(total); }
    return out;
  }
  snapshot() { return { buckets: this.buckets.slice(), counts: this.counts.slice(), cumulativeCounts: this.cumulativeCounts(), sum: this.sum, count: this.count }; }
}

export class MetricsRegistry {
  constructor(options = {}) {
    this.prefix = options.prefix || '';
    this.maxLabelsPerMetric = Math.max(1, Number(options.maxLabelsPerMetric) || 1024);
    this.maxLabelLength = Math.max(16, Number(options.maxLabelLength) || 128);
    this.overflowLabel = options.overflowLabel || '__overflow__';
    this.counters = Object.create(null);
    this.gauges = Object.create(null);
    this.by = new Map();
    this.histograms = new Map();
    this.labelOverflows = 0;
  }
  _k(name) { return sanitizeMetricName(this.prefix ? `${this.prefix}${name}` : name); }
  _label(value) {
    const raw = String(value ?? 'unknown');
    return raw.length > this.maxLabelLength ? `${raw.slice(0, this.maxLabelLength - 9)}:${hashString(raw)}` : raw;
  }
  inc(name, delta = 1) { const k = this._k(name); this.counters[k] = (this.counters[k] || 0) + (Number(delta) || 0); return this.counters[k]; }
  setGauge(name, value) { const k = this._k(name); this.gauges[k] = Number(value) || 0; return this.gauges[k]; }
  addGauge(name, delta) { const k = this._k(name); this.gauges[k] = (this.gauges[k] || 0) + (Number(delta) || 0); return this.gauges[k]; }
  _labelMap(name, label) {
    const k = this._k(name); let map = this.by.get(k);
    if (!map) { map = new Map(); this.by.set(k, map); }
    let key = this._label(label);
    if (!map.has(key) && key !== this.overflowLabel) {
      const distinctLimit = Math.max(0, this.maxLabelsPerMetric - 1);
      if (map.size >= distinctLimit) { key = this.overflowLabel; this.labelOverflows++; }
    }
    return [k, map, key];
  }
  countBy(name, label, delta = 1) { const [, map, key] = this._labelMap(name, label); map.set(key, (map.get(key) || 0) + (Number(delta) || 0)); return map.get(key); }
  setBy(name, label, value) { const [, map, key] = this._labelMap(name, label); map.set(key, Number(value) || 0); return map.get(key); }
  delBy(name, label) { const k = this._k(name); const map = this.by.get(k); if (!map) return false; const removed = map.delete(this._label(label)); if (!map.size) this.by.delete(k); return removed; }
  histogram(name, buckets) { const k = this._k(name); let histogram = this.histograms.get(k); if (!histogram) { histogram = new Histogram(buckets); this.histograms.set(k, histogram); } return histogram; }
  observe(name, value, buckets) { this.histogram(name, buckets).observe(value); }
  reset() { this.counters = Object.create(null); this.gauges = Object.create(null); this.by.clear(); this.histograms.clear(); this.labelOverflows = 0; }
  snapshot() {
    const byObj = Object.create(null);
    for (const [name, map] of this.by) byObj[name] = Object.fromEntries(map);
    const histObj = Object.create(null);
    for (const [name, histogram] of this.histograms) histObj[name] = histogram.snapshot();
    return { counters: { ...this.counters }, gauges: { ...this.gauges }, by: byObj, histograms: histObj, labelOverflows: this.labelOverflows };
  }
  toPrometheus(options = {}) {
    const lines = []; const includeHelp = options.help !== false;
    for (const [name, value] of Object.entries(this.counters)) { if (includeHelp) lines.push(`# TYPE ${name} counter`); lines.push(`${name} ${value}`); }
    for (const [name, value] of Object.entries(this.gauges)) { if (includeHelp) lines.push(`# TYPE ${name} gauge`); lines.push(`${name} ${value}`); }
    for (const [name, map] of this.by) {
      if (includeHelp) lines.push(`# TYPE ${name} gauge`);
      for (const [label, value] of map) lines.push(`${name}{label="${escapeLabel(label)}"} ${value}`);
    }
    for (const [name, histogram] of this.histograms) {
      if (includeHelp) lines.push(`# TYPE ${name} histogram`);
      const cumulative = histogram.cumulativeCounts();
      for (let i = 0; i < histogram.buckets.length; i++) lines.push(`${name}_bucket{le="${histogram.buckets[i]}"} ${cumulative[i]}`);
      lines.push(`${name}_bucket{le="+Inf"} ${cumulative[cumulative.length - 1]}`);
      lines.push(`${name}_sum ${histogram.sum}`);
      lines.push(`${name}_count ${histogram.count}`);
    }
    return `${lines.join('\n')}\n`;
  }
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) { hash ^= value.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(36);
}

export { Histogram };
