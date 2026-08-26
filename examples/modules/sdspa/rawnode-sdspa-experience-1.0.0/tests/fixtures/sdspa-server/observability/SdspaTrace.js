'use strict';

import { createId, positiveInteger } from '../core/support.js';

/** Bounded server-side navigation and lifecycle trace recorder. */
export class SdspaTrace {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.console = options.console === true;
    this.limit = positiveInteger(options.historyLimit || options.limit, 100, 1, 10_000);
    this.records = [];
  }

  push(name, metadata = {}) {
    if (!this.enabled) return null;
    const now = Date.now();
    const record = {
      id: metadata.traceId || metadata.id || createId('sdspa-event'),
      name: String(name || 'event'),
      startedAt: now,
      finishedAt: now,
      durationMs: 0,
      status: metadata.error || /error|failed/i.test(String(name)) ? 'failed' : 'event',
      timeline: [{ name: String(name || 'event'), at: now, offsetMs: 0, data: clone(metadata) }],
      metadata: clone(metadata),
      error: normalizeError(metadata.error),
    };
    this._push(record);
    if (this.console) console.debug('[RawNode SDSPA trace]', record.name, metadata);
    return serialize(record);
  }

  start(name, metadata = {}) {
    const record = {
      id: metadata.id || metadata.traceId || createId('sdspa-trace'),
      name: String(name || 'navigation'),
      startedAt: Date.now(),
      startedNs: process.hrtime.bigint(),
      finishedAt: null,
      durationMs: null,
      status: 'running',
      timeline: [],
      metadata: clone(metadata),
      error: null,
    };
    if (this.enabled) this._push(record);
    return new SdspaSpan(this, record);
  }

  list(limit = this.limit) { return this.records.slice(-Math.max(1, Number(limit) || this.limit)).map(serialize); }
  find(id) { const record = this.records.find((item) => item.id === id); return record ? serialize(record) : null; }
  clear() { const count = this.records.length; this.records.length = 0; return count; }
  snapshot() { return { enabled: this.enabled, limit: this.limit, count: this.records.length, records: this.list() }; }

  _push(record) {
    this.records.push(record);
    while (this.records.length > this.limit) this.records.shift();
  }
}

class SdspaSpan {
  constructor(trace, record) { this.trace = trace; this.record = record; this.closed = false; }
  event(name, data = {}) {
    if (this.closed) return this;
    const atNs = process.hrtime.bigint();
    this.record.timeline.push({
      name: String(name),
      at: Date.now(),
      offsetMs: Number(atNs - this.record.startedNs) / 1_000_000,
      data: clone(data),
    });
    if (this.trace.console) console.debug('[RawNode SDSPA trace]', this.record.id, name, data);
    return this;
  }
  finish(status = 'ok', data = {}) {
    if (this.closed) return serialize(this.record);
    this.closed = true;
    const endedNs = process.hrtime.bigint();
    this.record.finishedAt = Date.now();
    this.record.durationMs = Number(endedNs - this.record.startedNs) / 1_000_000;
    this.record.status = String(status || 'ok');
    Object.assign(this.record.metadata, clone(data));
    return serialize(this.record);
  }
  fail(error) {
    this.record.error = normalizeError(error);
    return this.finish('failed');
  }
  get id() { return this.record.id; }
}

function normalizeError(error) {
  if (!error) return null;
  if (typeof error === 'object') return { name: error.name || 'Error', code: error.code || null, message: error.message || String(error), status: error.status || null };
  return { name: 'Error', code: null, message: String(error), status: null };
}
function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); }
}
function serialize(record) {
  return {
    id: record.id,
    name: record.name,
    startedAt: record.startedAt,
    finishedAt: record.finishedAt,
    durationMs: record.durationMs,
    status: record.status,
    timeline: (record.timeline || []).map((entry) => ({ ...entry, data: clone(entry.data) })),
    metadata: clone(record.metadata),
    error: record.error ? { ...record.error } : null,
  };
}

export default SdspaTrace;
