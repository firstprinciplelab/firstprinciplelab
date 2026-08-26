'use strict';

import { boundedInteger, cloneBounded, ringBuffer } from '../shared/safe.js';

export class LiveBrowserDiagnostics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.events = ringBuffer(options.historyLimit || options.maxEvents || 512);
    this.counters = new Map();
    this.gauges = new Map();
    this.timings = new Map();
    this.maxTimingSamples = boundedInteger(options.maxTimingSamples, 256, 1, 10_000);
    this.startedAt = Date.now();
    this.closed = false;
  }

  record(type, detail = {}) {
    if (!this.enabled || this.closed) return null;
    const event = Object.freeze({ type: String(type), at: Date.now(), detail: redact(cloneBounded(detail, { maxDepth: 12, maxKeys: 2_000, maxBytes: 256 * 1024 })) });
    this.events.push(event);
    return event;
  }

  inc(name, amount = 1) { const key = String(name); const value = (this.counters.get(key) || 0) + Number(amount || 0); this.counters.set(key, value); return value; }
  gauge(name, value) { this.gauges.set(String(name), Number(value) || 0); return value; }
  time(name, durationMs) {
    const key = String(name);
    let list = this.timings.get(key);
    if (!list) this.timings.set(key, list = []);
    list.push(Number(durationMs) || 0);
    if (list.length > this.maxTimingSamples) list.splice(0, list.length - this.maxTimingSamples);
  }

  measure(name, start) { this.time(name, now() - start); }

  snapshot(options = {}) {
    const timings = Object.create(null);
    for (const [name, samples] of this.timings) {
      const sorted = samples.slice().sort((a, b) => a - b);
      timings[name] = {
        count: samples.length,
        min: sorted[0] ?? 0,
        max: sorted.at(-1) ?? 0,
        avg: samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : 0,
        p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0,
      };
    }
    return {
      enabled: this.enabled,
      closed: this.closed,
      uptimeMs: Date.now() - this.startedAt,
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      timings,
      events: options.events === false ? undefined : this.events.values(),
    };
  }

  close() { this.closed = true; this.events.clear(); this.counters.clear(); this.gauges.clear(); this.timings.clear(); }
}

function now() { return globalThis.performance?.now?.() ?? Date.now(); }
function redact(value) {
  if (!value || typeof value !== 'object') return value;
  for (const [key, child] of Object.entries(value)) {
    if (/token|secret|password|cookie|authorization|credential|private/i.test(key)) value[key] = '[redacted]';
    else if (child && typeof child === 'object') redact(child);
  }
  return value;
}

export default LiveBrowserDiagnostics;
