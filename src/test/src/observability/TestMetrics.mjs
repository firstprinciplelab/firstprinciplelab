'use strict';

function labelKey(labels = {}) { return Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${String(value)}`).join(','); }

export class TestMetrics {
  constructor({ prefix = 'rawnode_test' } = {}) {
    this.prefix = prefix;
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this.unsubscribe = null;
  }
  _key(name, labels) { return `${name}|${labelKey(labels)}`; }
  increment(name, value = 1, labels = {}) { const key = this._key(name, labels); const record = this.counters.get(key) || { name, labels, value: 0 }; record.value += value; this.counters.set(key, record); }
  gauge(name, value, labels = {}) { this.gauges.set(this._key(name, labels), { name, labels, value: Number(value) || 0 }); }
  observe(name, value, labels = {}) { const key = this._key(name, labels); const record = this.histograms.get(key) || { name, labels, count: 0, sum: 0, min: Infinity, max: -Infinity }; const number = Number(value) || 0; record.count++; record.sum += number; record.min = Math.min(record.min, number); record.max = Math.max(record.max, number); this.histograms.set(key, record); }
  attach(events) {
    this.unsubscribe = events.on('*', (event) => {
      this.increment('events_total', 1, { type: event.type });
      if (event.type === 'test:pass') { this.increment('tests_total', 1, { status: 'passed' }); this.observe('test_duration_ms', event.payload.durationMs || 0); }
      else if (event.type === 'test:fail') { this.increment('tests_total', 1, { status: 'failed' }); this.observe('test_duration_ms', event.payload.durationMs || 0); }
      else if (event.type === 'test:skip' || event.type === 'test:todo') this.increment('tests_total', 1, { status: event.type.split(':')[1] });
      else if (event.type === 'worker:crash') this.increment('worker_crashes_total');
      else if (event.type === 'resource:leak') this.increment('resource_leaks_total', event.payload.resources?.length || 1);
      else if (event.type === 'file:complete') this.observe('file_duration_ms', event.payload.durationMs || 0);
      else if (event.type === 'run:complete') { this.observe('run_duration_ms', event.payload.durationMs || 0); this.gauge('last_run_success', event.payload.success ? 1 : 0); }
    });
    return this;
  }
  snapshot() { return { prefix: this.prefix, counters: Array.from(this.counters.values()), gauges: Array.from(this.gauges.values()), histograms: Array.from(this.histograms.values()) }; }
  prometheus() { return formatPrometheus(this.snapshot()); }
  dispose() { this.unsubscribe?.(); this.unsubscribe = null; }
}

function escapeLabel(value) { return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"'); }
function formatLabels(labels) { const entries = Object.entries(labels || {}); return entries.length ? `{${entries.map(([key, value]) => `${key}="${escapeLabel(value)}"`).join(',')}}` : ''; }
function metricName(prefix, name) { return `${prefix}_${name}`.replace(/[^a-zA-Z0-9_:]/g, '_'); }

export function formatPrometheus(snapshot) {
  const lines = [];
  for (const record of snapshot.counters) lines.push(`${metricName(snapshot.prefix, record.name)}${formatLabels(record.labels)} ${record.value}`);
  for (const record of snapshot.gauges) lines.push(`${metricName(snapshot.prefix, record.name)}${formatLabels(record.labels)} ${record.value}`);
  for (const record of snapshot.histograms) {
    const name = metricName(snapshot.prefix, record.name);
    lines.push(`${name}_count${formatLabels(record.labels)} ${record.count}`);
    lines.push(`${name}_sum${formatLabels(record.labels)} ${record.sum}`);
    lines.push(`${name}_min${formatLabels(record.labels)} ${Number.isFinite(record.min) ? record.min : 0}`);
    lines.push(`${name}_max${formatLabels(record.labels)} ${Number.isFinite(record.max) ? record.max : 0}`);
  }
  return `${lines.join('\n')}\n`;
}
