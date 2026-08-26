'use strict';

function nowMs() { return globalThis.performance && typeof performance.now === 'function' ? performance.now() : Date.now(); }
function safeName(value) { return String(value || 'metric').replace(/[^a-zA-Z0-9_:]/g, '_'); }
function escapeLabel(value, maxBytes) { const text = String(value); const sliced = Buffer.byteLength(text) <= maxBytes ? text : Buffer.from(text).subarray(0, maxBytes).toString('utf8'); return sliced.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n'); }

export class SessionMetrics {
  constructor(options = {}) {
    this.createdAt = Date.now();
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 256);
    this.maxSeries = Math.max(16, Number(options.maxSeries) || 4_096);
    this.maxLabelValueBytes = Math.max(16, Number(options.maxLabelValueBytes) || 256);
    this.maxHistoryPayloadBytes = Math.max(128, Number(options.maxHistoryPayloadBytes) || 16 * 1024);
    this.counters = new Map();
    this.timers = new Map();
    this.gauges = new Map();
    this.history = [];
    this.droppedSeries = 0;
  }

  _labels(labels = {}) {
    const output = Object.create(null);
    for (const key of Object.keys(labels).sort()) output[safeName(key)] = escapeLabel(labels[key], this.maxLabelValueBytes);
    return output;
  }
  _key(name, labels) { const normalized = this._labels(labels); return { key: `${safeName(name)}|${Object.entries(normalized).map(([key, value]) => `${key}=${value}`).join(',')}`, labels: normalized }; }
  _admit(map, key) { if (map.has(key) || this.seriesCount() < this.maxSeries) return true; this.droppedSeries++; return false; }

  inc(name, value = 1, labels = {}) {
    const normalized = this._key(name, labels);
    if (!this._admit(this.counters, normalized.key)) return 0;
    const record = this.counters.get(normalized.key) || { name: safeName(name), labels: normalized.labels, value: 0 };
    record.value += Number(value) || 0;
    this.counters.set(normalized.key, record);
    return record.value;
  }

  set(name, value, labels = {}) {
    const normalized = this._key(name, labels);
    if (!this._admit(this.gauges, normalized.key)) return false;
    this.gauges.set(normalized.key, { name: safeName(name), labels: normalized.labels, value: Number(value) || 0 });
    return true;
  }

  observe(name, milliseconds, labels = {}) {
    const normalized = this._key(name, labels);
    if (!this._admit(this.timers, normalized.key)) return false;
    const record = this.timers.get(normalized.key) || { name: safeName(name), labels: normalized.labels, count: 0, totalMs: 0, maxMs: 0, minMs: Infinity };
    const value = Number(milliseconds) || 0;
    record.count++;
    record.totalMs += value;
    record.maxMs = Math.max(record.maxMs, value);
    record.minMs = Math.min(record.minMs, value);
    this.timers.set(normalized.key, record);
    return true;
  }

  event(name, payload = {}) {
    this.inc(`${name}_total`);
    if (!this.historyLimit) return;
    const safe = sanitizePayload(payload, this.maxHistoryPayloadBytes);
    this.history.push({ at: Date.now(), name: String(name), payload: safe });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }

  async time(name, callback, labels = {}) { const start = nowMs(); try { return await callback(); } finally { this.observe(name, nowMs() - start, labels); } }
  seriesCount() { return this.counters.size + this.timers.size + this.gauges.size; }

  snapshot() {
    return {
      uptimeMs: Date.now() - this.createdAt,
      series: this.seriesCount(),
      droppedSeries: this.droppedSeries,
      counters: Object.fromEntries([...this.counters].map(([key, value]) => [key, { ...value, labels: { ...value.labels } }])),
      timers: Object.fromEntries([...this.timers].map(([key, value]) => [key, { ...value, labels: { ...value.labels }, avgMs: value.count ? value.totalMs / value.count : 0 }])),
      gauges: Object.fromEntries([...this.gauges].map(([key, value]) => [key, { ...value, labels: { ...value.labels } }])),
      history: this.history.slice(),
    };
  }

  prometheus(prefix = 'rawnode_session') {
    const root = safeName(prefix);
    const lines = [];
    for (const record of this.counters.values()) lines.push(`${root}_${record.name}${promLabels(record.labels)} ${record.value}`);
    for (const record of this.gauges.values()) lines.push(`${root}_${record.name}${promLabels(record.labels)} ${record.value}`);
    for (const record of this.timers.values()) {
      const labels = promLabels(record.labels);
      lines.push(`${root}_${record.name}_count${labels} ${record.count}`);
      lines.push(`${root}_${record.name}_sum_ms${labels} ${record.totalMs}`);
      lines.push(`${root}_${record.name}_max_ms${labels} ${record.maxMs}`);
      lines.push(`${root}_${record.name}_min_ms${labels} ${record.minMs === Infinity ? 0 : record.minMs}`);
    }
    lines.push(`${root}_metrics_dropped_series_total ${this.droppedSeries}`);
    return `${lines.join('\n')}\n`;
  }

  reset() { this.counters.clear(); this.timers.clear(); this.gauges.clear(); this.history.length = 0; this.droppedSeries = 0; }
}

function promLabels(labels = {}) { const entries = Object.entries(labels); return entries.length ? `{${entries.map(([key, value]) => `${key}="${value}"`).join(',')}}` : ''; }
function sanitizePayload(payload, maxBytes) { try { const json = JSON.stringify(payload, (key, value) => /secret|token|cookie|password|authorization/i.test(key) ? '[redacted]' : value); if (Buffer.byteLength(json) <= maxBytes) return JSON.parse(json); return { truncated: true, bytes: Buffer.byteLength(json) }; } catch { return { unserializable: true }; } }

export function createSessionMetrics(options = {}) { return new SessionMetrics(options); }
export default SessionMetrics;
