'use strict';

import { cloneSafe, deepFreeze, randomId } from '../support.js';

export class AuthTracer {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.historyLimit = Math.max(0, Number(options.historyLimit ?? 512));
    this.events = options.events || null;
    this.records = [];
    this.active = new Map();
  }

  start(name, context = {}, attributes = {}) {
    if (!this.enabled) return new NoopTrace();
    const id = String(attributes.traceId || context.traceId || randomId('auth-trace'));
    const spanId = randomId('auth-span');
    const startedAt = Date.now();
    const started = globalThis.performance?.now?.() ?? startedAt;
    const record = {
      id,
      spanId,
      parentSpanId: attributes.parentSpanId || context.parentSpanId || null,
      name: String(name),
      requestId: context.requestId || context.request?.id || context.req?.id || null,
      correlationId: context.correlationId || null,
      tenantId: context.tenantId == null ? null : String(context.tenantId),
      guard: attributes.guard || context.guard || null,
      startedAt,
      started,
      endedAt: null,
      durationMs: null,
      status: 'active',
      attributes: cloneSafe(attributes, { redact: true }),
      error: null,
    };
    this.active.set(spanId, record);
    this._emit('auth:trace:started', publicRecord(record));
    return new TraceHandle(this, record);
  }

  _finish(record, status = 'ok', attributes = {}, error = null) {
    if (!record || record.endedAt) return publicRecord(record);
    record.endedAt = Date.now();
    record.durationMs = Math.max(0, (globalThis.performance?.now?.() ?? record.endedAt) - record.started);
    record.status = status;
    record.attributes = cloneSafe({ ...(record.attributes || {}), ...(attributes || {}) }, { redact: true });
    record.error = error ? { code: error.code || null, name: error.name || 'Error', message: error.message || String(error) } : null;
    this.active.delete(record.spanId);
    this.records.push(deepFreeze(publicRecord(record)));
    if (this.historyLimit >= 0 && this.records.length > this.historyLimit) this.records.splice(0, this.records.length - this.historyLimit);
    this._emit('auth:trace:finished', publicRecord(record));
    return publicRecord(record);
  }

  async trace(name, context, attributes, callback) {
    if (typeof attributes === 'function') { callback = attributes; attributes = {}; }
    const span = this.start(name, context, attributes);
    try {
      const value = await callback(span);
      span.end('ok');
      return value;
    } catch (error) {
      span.fail(error);
      throw error;
    }
  }

  snapshot() {
    return deepFreeze({
      enabled: this.enabled,
      active: Array.from(this.active.values(), publicRecord),
      records: [...this.records],
      historyLimit: this.historyLimit,
    });
  }

  clear() { this.records.length = 0; return this; }
  close() { this.active.clear(); this.records.length = 0; }
  _emit(name, payload) {
    try {
      const result = this.events?.dispatch?.(name, payload) ?? this.events?.emit?.(name, payload);
      if (result?.catch) void result.catch(() => {});
    } catch {}
  }
}

class TraceHandle {
  constructor(tracer, record) { this.tracer = tracer; this.record = record; }
  get id() { return this.record.id; }
  get spanId() { return this.record.spanId; }
  annotate(attributes = {}) { this.record.attributes = cloneSafe({ ...(this.record.attributes || {}), ...attributes }, { redact: true }); return this; }
  end(status = 'ok', attributes = {}) { return this.tracer._finish(this.record, status, attributes); }
  fail(error, attributes = {}) { return this.tracer._finish(this.record, 'error', attributes, error); }
}
class NoopTrace { annotate() { return this; } end() { return null; } fail() { return null; } }
function publicRecord(record) {
  if (!record) return null;
  return {
    id: record.id,
    spanId: record.spanId,
    parentSpanId: record.parentSpanId,
    name: record.name,
    requestId: record.requestId,
    correlationId: record.correlationId,
    tenantId: record.tenantId,
    guard: record.guard,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    durationMs: record.durationMs,
    status: record.status,
    attributes: record.attributes,
    error: record.error,
  };
}
export default AuthTracer;
