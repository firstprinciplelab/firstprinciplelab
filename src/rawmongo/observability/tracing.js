'use strict';

import { randomBytes } from 'node:crypto';

function hex(bytes) { return randomBytes(bytes).toString('hex'); }
function nowNs() { return process.hrtime.bigint(); }

export const RawMongoSpanStatus = Object.freeze({ UNSET: 'unset', OK: 'ok', ERROR: 'error' });

export class RawMongoSpan {
  constructor(tracer, name, options = {}) {
    this.tracer = tracer;
    this.name = String(name);
    this.traceId = options.traceId || options.parent?.traceId || hex(16);
    this.spanId = options.spanId || hex(8);
    this.parentSpanId = options.parentSpanId || options.parent?.spanId || null;
    this.kind = options.kind || 'internal';
    this.attributes = Object.assign(Object.create(null), options.attributes || {});
    this.events = [];
    this.status = RawMongoSpanStatus.UNSET;
    this.error = null;
    this.startedAt = Date.now();
    this.startedNs = nowNs();
    this.endedAt = null;
    this.durationNs = null;
    this.ended = false;
  }

  setAttribute(name, value) { if (!this.ended) this.attributes[String(name)] = value; return this; }
  setAttributes(values = {}) { for (const [name, value] of Object.entries(values)) this.setAttribute(name, value); return this; }
  addEvent(name, attributes = {}) { if (!this.ended) this.events.push(Object.freeze({ name: String(name), at: Date.now(), attributes: Object.freeze({ ...attributes }) })); return this; }
  setStatus(status, message = null) { if (!this.ended) { this.status = status; if (message) this.attributes['status.message'] = String(message); } return this; }
  recordException(error) { this.error = error; this.status = RawMongoSpanStatus.ERROR; this.addEvent('exception', { name: error?.name, code: error?.code, message: error?.message || String(error) }); return this; }
  end(options = {}) {
    if (this.ended) return this.snapshot();
    this.ended = true;
    this.endedAt = Date.now();
    this.durationNs = nowNs() - this.startedNs;
    if (options.status) this.status = options.status;
    if (this.status === RawMongoSpanStatus.UNSET) this.status = this.error ? RawMongoSpanStatus.ERROR : RawMongoSpanStatus.OK;
    const snapshot = this.snapshot();
    this.tracer?._finish?.(snapshot);
    return snapshot;
  }
  snapshot() {
    return Object.freeze({ name: this.name, traceId: this.traceId, spanId: this.spanId, parentSpanId: this.parentSpanId, kind: this.kind, status: this.status, startedAt: this.startedAt, endedAt: this.endedAt, durationNs: this.durationNs == null ? null : this.durationNs.toString(), durationMS: this.durationNs == null ? null : Number(this.durationNs) / 1e6, attributes: Object.freeze({ ...this.attributes }), events: Object.freeze(this.events.slice()), error: this.error ? { name: this.error.name, code: this.error.code || null, message: this.error.message } : null });
  }
}

/** First-party span runtime with bounded retention and adapter hooks. */
export class RawMongoTracer {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxFinished = Math.max(0, Number(options.maxFinished) || 1024);
    this.finished = [];
    this.exporters = new Set(options.exporters || []);
    this.sampler = typeof options.sampler === 'function' ? options.sampler : () => true;
  }
  startSpan(name, options = {}) {
    if (!this.enabled || this.sampler(name, options) === false) return new NoopRawMongoSpan(options);
    return new RawMongoSpan(this, name, options);
  }
  async withSpan(name, options, callback) {
    if (typeof options === 'function') { callback = options; options = {}; }
    const span = this.startSpan(name, options || {});
    try { const result = await callback(span); span.end(); return result; }
    catch (error) { span.recordException(error).end(); throw error; }
  }
  _finish(snapshot) {
    if (this.maxFinished > 0) {
      this.finished.push(snapshot);
      if (this.finished.length > this.maxFinished) this.finished.splice(0, this.finished.length - this.maxFinished);
    }
    for (const exporter of this.exporters) {
      try { void Promise.resolve(typeof exporter === 'function' ? exporter(snapshot) : exporter?.export?.(snapshot)).catch(() => {}); } catch {}
    }
  }
  addExporter(exporter) { if (exporter) this.exporters.add(exporter); return this; }
  snapshot() { return Object.freeze({ enabled: this.enabled, retained: this.finished.length, maxFinished: this.maxFinished, spans: Object.freeze(this.finished.slice()) }); }
  clear() { this.finished.length = 0; }
}

class NoopRawMongoSpan {
  constructor(options = {}) { this.traceId = options.traceId || options.parent?.traceId || null; this.spanId = null; }
  setAttribute() { return this; } setAttributes() { return this; } addEvent() { return this; } setStatus() { return this; } recordException() { return this; }
  end() { return Object.freeze({ noop: true, traceId: this.traceId }); }
}

export default RawMongoTracer;
