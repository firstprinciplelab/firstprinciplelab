'use strict';

const DEFAULT_BUCKETS = Object.freeze([1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000, Infinity]);

export class MicroserviceMetrics {
  constructor(options = {}) { this.enabled = options.enabled !== false; this.prefix = sanitize(options.prefix || 'rawnode_microservice'); this.maxSeries = Math.max(1, Number(options.maxSeries) || 16_384); this.buckets = Object.freeze([...(options.buckets || DEFAULT_BUCKETS)].sort((a, b) => a - b)); this.series = new Map(); this.droppedSeries = 0; this.startedAt = Date.now(); }
  counter(name, labels = {}, amount = 1) { if (!this.enabled) return; const record = this.get(name, 'counter', labels); if (record) record.value += Number(amount) || 0; }
  gauge(name, labels = {}, value = 0) { if (!this.enabled) return; const record = this.get(name, 'gauge', labels); if (record) record.value = Number(value) || 0; }
  observe(name, labels = {}, value = 0) { if (!this.enabled) return; const record = this.get(name, 'histogram', labels); if (!record) return; const number = Math.max(0, Number(value) || 0); record.count++; record.sum += number; for (let index = 0; index < this.buckets.length; index++) if (number <= this.buckets[index]) record.buckets[index]++; }
  get(name, type, labels) { const normalizedLabels = normalizeLabels(labels); const key = `${type}:${name}:${JSON.stringify(normalizedLabels)}`; let record = this.series.get(key); if (!record) { if (this.series.size >= this.maxSeries) { this.droppedSeries++; return null; } record = { name: sanitize(name), type, labels: normalizedLabels, value: 0, count: 0, sum: 0, buckets: new Array(this.buckets.length).fill(0) }; this.series.set(key, record); } return record; }
  snapshot() { return { enabled: this.enabled, prefix: this.prefix, series: this.series.size, maxSeries: this.maxSeries, droppedSeries: this.droppedSeries, uptimeMs: Date.now() - this.startedAt, values: [...this.series.values()].map((record) => ({ ...record, labels: { ...record.labels }, buckets: [...record.buckets] })) }; }
  prometheus() {
    const lines = [];
    for (const record of this.series.values()) {
      const base = `${this.prefix}_${record.name}`; const labels = renderLabels(record.labels);
      if (record.type === 'histogram') { for (let index = 0; index < this.buckets.length; index++) { const le = this.buckets[index] === Infinity ? '+Inf' : String(this.buckets[index]); lines.push(`${base}_bucket${renderLabels({ ...record.labels, le })} ${record.buckets[index]}`); } lines.push(`${base}_count${labels} ${record.count}`); lines.push(`${base}_sum${labels} ${record.sum}`); }
      else lines.push(`${base}${labels} ${record.value}`);
    }
    lines.push(`${this.prefix}_metrics_dropped_series_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }
  reset() { this.series.clear(); this.droppedSeries = 0; this.startedAt = Date.now(); }
}
function sanitize(value) { let output = String(value || '').replace(/[^A-Za-z0-9_:]/g, '_'); if (!/^[A-Za-z_:]/.test(output)) output = `_${output}`; return output || 'metric'; }
function normalizeLabels(labels) { return Object.fromEntries(Object.entries(labels || {}).filter(([, value]) => value != null).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [sanitize(key), String(value).slice(0, 256)])); }
function renderLabels(labels) { const entries = Object.entries(labels || {}); return entries.length ? `{${entries.map(([key, value]) => `${key}="${String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"')}"`).join(',')}}` : ''; }
export default MicroserviceMetrics;
