'use strict';
import { boundedInteger, deepFreeze } from '../support/safe.js';
function metricName(value) { return String(value || '').replace(/[^a-zA-Z0-9_:]/g, '_').replace(/^[^a-zA-Z_:]/, '_'); }
function labels(value = {}) { const keys = Object.keys(value).sort(); return keys.length ? `{${keys.map((key) => `${metricName(key)}="${String(value[key]).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n')}"`).join(',')}}` : ''; }
export class HelperMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = metricName(options.prefix || 'rawnode_helpers');
    this.maxSeries = boundedInteger(options.maxSeries, 4_096, 16, 1_000_000);
    this.slowMs = Math.max(0, Number(options.slowMs ?? 10) || 0);
    this.series = new Set();
    this.calls = new Map(); this.failures = new Map(); this.duration = new Map(); this.contextMisses = new Map(); this.capabilityMisses = new Map(); this.startedAt = Date.now();
  }
  _key(name, definition = null) { return `${definition?.owner || 'unknown'}\0${String(name)}`; }
  _ensureSeries(key) {
    if (this.series.has(key)) return;
    if (this.series.size >= this.maxSeries) {
      const oldest = this.series.values().next().value;
      if (oldest !== undefined) {
        this.series.delete(oldest);
        this.calls.delete(oldest);
        this.failures.delete(oldest);
        this.duration.delete(oldest);
        this.contextMisses.delete(oldest);
        this.capabilityMisses.delete(oldest);
      }
    }
    this.series.add(key);
  }
  _bounded(map, key, factory) { this._ensureSeries(key); if (!map.has(key)) map.set(key, factory()); return map.get(key); }
  record(name, definition, durationMs, error = null) {
    if (!this.enabled) return;
    const key = this._key(name, definition); this._ensureSeries(key); this.calls.set(key, (this.calls.get(key) || 0) + 1);
    const stats = this._bounded(this.duration, key, () => ({ count: 0, sumMs: 0, maxMs: 0, lastMs: 0 })); stats.count++; stats.sumMs += durationMs; stats.lastMs = durationMs; stats.maxMs = Math.max(stats.maxMs, durationMs);
    if (error) this.failures.set(key, (this.failures.get(key) || 0) + 1);
  }
  miss(kind, name, definition = null) { if (!this.enabled) return; const map = kind === 'capability' ? this.capabilityMisses : this.contextMisses; const key = this._key(name, definition); this._ensureSeries(key); map.set(key, (map.get(key) || 0) + 1); }
  snapshot() { return deepFreeze({ enabled: this.enabled, prefix: this.prefix, uptimeMs: Date.now() - this.startedAt, series: this.series.size, calls: Object.fromEntries(this.calls), failures: Object.fromEntries(this.failures), duration: Object.fromEntries(this.duration), contextMisses: Object.fromEntries(this.contextMisses), capabilityMisses: Object.fromEntries(this.capabilityMisses) }); }
  toPrometheus() {
    const lines = [`# HELP ${this.prefix}_calls_total Helper invocations.`, `# TYPE ${this.prefix}_calls_total counter`];
    const entries = new Set([...this.calls.keys(), ...this.duration.keys(), ...this.failures.keys()]);
    for (const key of [...entries].sort()) {
      const [owner, helper] = key.split('\0'); const label = labels({ owner, helper }); const stats = this.duration.get(key) || { count: 0, sumMs: 0, maxMs: 0 };
      lines.push(`${this.prefix}_calls_total${label} ${this.calls.get(key) || 0}`);
      lines.push(`${this.prefix}_failures_total${label} ${this.failures.get(key) || 0}`);
      lines.push(`${this.prefix}_duration_milliseconds_sum${label} ${stats.sumMs}`);
      lines.push(`${this.prefix}_duration_milliseconds_count${label} ${stats.count}`);
      lines.push(`${this.prefix}_duration_milliseconds_max${label} ${stats.maxMs}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
export default HelperMetrics;
