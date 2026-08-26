'use strict';
import { boundedInteger, estimateBytes, toErrorRecord } from '../support/safe.js';
export class HelperFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false; this.maxItems = boundedInteger(options.maxItems, 1_000, 1, 1_000_000); this.maxBytes = boundedInteger(options.maxBytes, 4 * 1024 * 1024, 1024, 1024 * 1024 * 1024);
    this.captureArguments = options.captureArguments === true; this.maxArgumentBytes = boundedInteger(options.maxArgumentBytes, 8 * 1024, 0, 1024 * 1024); this.items = []; this.bytes = 0; this.dropped = 0;
  }
  record(input = {}) {
    if (!this.enabled) return null;
    const item = Object.freeze({ id: input.id || `${Date.now()}-${this.items.length}`, at: input.at || Date.now(), helper: input.helper || null, owner: input.owner || null, kind: input.kind || null, scope: input.scope || null, protocol: input.protocol || null, requestId: input.requestId || null, durationMs: Number(input.durationMs) || 0, ok: input.ok !== false, error: input.error ? toErrorRecord(input.error) : null, args: this.captureArguments && input.sensitive !== true ? summarizeArgs(input.args, this.maxArgumentBytes) : undefined });
    const bytes = estimateBytes(item); if (bytes > this.maxBytes) { this.dropped++; return null; }
    while (this.items.length >= this.maxItems || this.bytes + bytes > this.maxBytes) { const removed = this.items.shift(); if (!removed) break; this.bytes -= estimateBytes(removed); this.dropped++; }
    this.items.push(item); this.bytes += bytes; return item;
  }
  recent(limit = 100) { return Object.freeze(this.items.slice(-Math.max(0, Number(limit) || 0))); }
  clear() { const count = this.items.length; this.items.length = 0; this.bytes = 0; return count; }
  snapshot() { return Object.freeze({ enabled: this.enabled, items: this.items.length, bytes: this.bytes, maxItems: this.maxItems, maxBytes: this.maxBytes, maxArgumentBytes: this.maxArgumentBytes, dropped: this.dropped, recent: this.recent(50) }); }
}
function summarizeArgs(args = [], maximumBytes = 8 * 1024) {
  if (maximumBytes <= 0) return undefined;
  const output = [];
  let used = 0;
  for (const value of args.slice(0, 16)) {
    let summary;
    if (value == null || ['number', 'boolean'].includes(typeof value)) summary = value;
    else if (typeof value === 'string') summary = value.length > 256 ? `${value.slice(0, 256)}…` : value;
    else if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) summary = `[bytes:${value.byteLength}]`;
    else if (Array.isArray(value)) summary = `[array:${value.length}]`;
    else summary = `[${value?.constructor?.name || typeof value}]`;
    const bytes = Buffer.byteLength(String(summary ?? 'null'));
    if (used + bytes > maximumBytes) { output.push('[argument-budget-exhausted]'); break; }
    output.push(summary); used += bytes;
  }
  return output;
}
export default HelperFlightRecorder;
