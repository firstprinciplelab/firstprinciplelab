'use strict';

// src/view/observability/ViewProfiler.js

import { performance } from 'node:perf_hooks';

function now() {
  return performance.now();
}

function safeDispatch(events, name, payload) {
  try {
    if (!events) return;
    if (typeof events.dispatch === 'function') events.dispatch(name, payload);
    else if (typeof events.emit === 'function') events.emit(name, payload);
  } catch {
    // observability must never break rendering
  }
}

function createMetric() {
  return { count: 0, failures: 0, totalMs: 0, maxMs: 0, lastMs: 0 };
}

/**
 * Tiny in-memory profiler + event bridge for view rendering/compilation.
 */
export class ViewProfiler {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.slowMs = Number.isFinite(Number(options.slowMs)) ? Number(options.slowMs) : 50;
    this.prefix = options.prefix || 'rawnode_view';
    this.metrics = new Map();
    this.historyLimit = Number.isFinite(Number(options.historyLimit)) ? Math.max(0, Number(options.historyLimit)) : 256;
    this.history = [];
  }

  start(operation, meta = {}) {
    if (!this.enabled) return { operation, meta, startedAt: 0, disabled: true };
    const span = { operation, meta: { ...meta }, startedAt: now(), disabled: false };
    safeDispatch(this.events, `view:${operation}:start`, span.meta);
    return span;
  }

  finish(span, extra = {}) {
    if (!span || span.disabled) return { durationMs: 0 };
    const durationMs = now() - span.startedAt;
    const metric = this.metrics.get(span.operation) || createMetric();
    metric.count++;
    metric.totalMs += durationMs;
    metric.maxMs = Math.max(metric.maxMs, durationMs);
    metric.lastMs = durationMs;
    this.metrics.set(span.operation, metric);

    const payload = { ...span.meta, ...extra, durationMs };
    this._remember({ ok: true, operation: span.operation, ...payload });
    safeDispatch(this.events, `view:${span.operation}:finish`, payload);

    if (durationMs >= this.slowMs) {
      safeDispatch(this.events, 'view:slow', payload);
      try { this.logger?.warn?.('[rawnode-view] slow operation', payload); } catch {}
    }

    return payload;
  }

  error(span, error, extra = {}) {
    if (!span || span.disabled) return { durationMs: 0, error };
    const durationMs = now() - span.startedAt;
    const metric = this.metrics.get(span.operation) || createMetric();
    metric.count++;
    metric.failures++;
    metric.totalMs += durationMs;
    metric.maxMs = Math.max(metric.maxMs, durationMs);
    metric.lastMs = durationMs;
    this.metrics.set(span.operation, metric);

    const payload = {
      ...span.meta,
      ...extra,
      durationMs,
      error: error?.message || String(error),
      code: error?.code || null,
    };

    this._remember({ ok: false, operation: span.operation, ...payload });
    safeDispatch(this.events, `view:${span.operation}:error`, payload);
    try { this.logger?.error?.('[rawnode-view] operation failed', payload); } catch {}

    return payload;
  }

  record(operation, durationMs, error = null, meta = {}) {
    const metric = this.metrics.get(operation) || createMetric();
    metric.count++;
    if (error) metric.failures++;
    metric.totalMs += durationMs;
    metric.maxMs = Math.max(metric.maxMs, durationMs);
    metric.lastMs = durationMs;
    this.metrics.set(operation, metric);
    this._remember({ ok: !error, operation, durationMs, ...meta, error: error?.message || null });
  }

  snapshot() {
    const out = Object.create(null);
    for (const [name, metric] of this.metrics) {
      out[name] = {
        ...metric,
        avgMs: metric.count ? metric.totalMs / metric.count : 0,
      };
    }
    return out;
  }

  prometheus() {
    const snap = this.snapshot();
    const lines = [];
    for (const [name, metric] of Object.entries(snap)) {
      const op = String(name).replace(/[^a-zA-Z0-9_:-]/g, '_');
      lines.push(`# TYPE ${this.prefix}_${op}_total counter`);
      lines.push(`${this.prefix}_${op}_total ${metric.count}`);
      lines.push(`# TYPE ${this.prefix}_${op}_failures_total counter`);
      lines.push(`${this.prefix}_${op}_failures_total ${metric.failures}`);
      lines.push(`# TYPE ${this.prefix}_${op}_duration_ms counter`);
      lines.push(`${this.prefix}_${op}_duration_ms ${metric.totalMs}`);
      lines.push(`# TYPE ${this.prefix}_${op}_max_ms gauge`);
      lines.push(`${this.prefix}_${op}_max_ms ${metric.maxMs}`);
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  _remember(entry) {
    if (!this.historyLimit) return;
    this.history.push({ at: Date.now(), ...entry });
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
  }
}

export default ViewProfiler;
