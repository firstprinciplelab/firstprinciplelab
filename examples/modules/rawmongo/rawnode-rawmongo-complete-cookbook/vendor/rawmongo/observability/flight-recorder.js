'use strict';

import { canonicalize } from '../utils/canonical.js';

function byteLength(value) {
  try { return Buffer.byteLength(JSON.stringify(value)); }
  catch { return Buffer.byteLength(String(value)); }
}

function safeValue(value, options = {}, depth = 0, seen = new WeakSet()) {
  if (value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (typeof value === 'string' && Buffer.byteLength(value) > (options.maxStringBytes || 2048)) return `${value.slice(0, 512)}…[truncated]`;
    return value;
  }
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message, phase: value.phase || null, delivery: value.delivery || null, committed: value.committed === true };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  if (depth >= (options.maxDepth || 6)) return '[depth-limit]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, options.maxArrayItems || 64).map((item) => safeValue(item, options, depth + 1, seen));
  const output = Object.create(null);
  let count = 0;
  for (const [key, item] of Object.entries(value)) {
    if (count++ >= (options.maxKeys || 128)) { output.__truncated = true; break; }
    if (/password|secret|token|credential|private|certificate|key$/i.test(key)) output[key] = '[redacted]';
    else output[key] = safeValue(item, options, depth + 1, seen);
  }
  return output;
}

/** Bounded, redacted, byte-accounted ring recorder for recent execution facts. */
export class RawMongoFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxItems = Math.max(1, Number(options.maxItems) || 2048);
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 8 * 1024 * 1024);
    this.entries = new Array(this.maxItems);
    this.head = 0;
    this.length = 0;
    this.bytes = 0;
    this.dropped = 0;
    this.redaction = { maxDepth: 6, maxKeys: 128, maxArrayItems: 64, maxStringBytes: 2048, ...(options.redaction || {}) };
  }

  record(type, payload = {}, options = {}) {
    if (!this.enabled) return null;
    const entry = Object.freeze({
      sequence: options.sequence ?? Date.now() * 1000 + (this.length % 1000),
      at: options.at || Date.now(),
      type: String(type || 'event'),
      payload: Object.freeze(safeValue(payload, this.redaction)),
    });
    const bytes = byteLength(entry);
    if (bytes > this.maxBytes) { this.dropped++; return null; }
    while (this.length && (this.length >= this.maxItems || this.bytes + bytes > this.maxBytes)) this._dropOldest();
    const index = (this.head + this.length) % this.maxItems;
    this.entries[index] = { entry, bytes };
    this.length++;
    this.bytes += bytes;
    return entry;
  }

  _dropOldest() {
    if (!this.length) return false;
    const slot = this.entries[this.head];
    this.entries[this.head] = undefined;
    this.head = (this.head + 1) % this.maxItems;
    this.length--;
    this.bytes = Math.max(0, this.bytes - (slot?.bytes || 0));
    this.dropped++;
    return true;
  }

  all(options = {}) {
    const since = Number(options.since || 0);
    const types = options.types ? new Set((Array.isArray(options.types) ? options.types : [options.types]).map(String)) : null;
    const output = [];
    for (let index = 0; index < this.length; index++) {
      const slot = this.entries[(this.head + index) % this.maxItems];
      if (!slot?.entry || slot.entry.at < since) continue;
      if (types && !types.has(slot.entry.type)) continue;
      output.push(slot.entry);
    }
    return options.limit ? output.slice(-Math.max(1, Number(options.limit))) : output;
  }

  clear() { this.entries.fill(undefined); this.head = 0; this.length = 0; this.bytes = 0; }
  snapshot(options = {}) {
    return Object.freeze({
      enabled: this.enabled,
      maxItems: this.maxItems,
      maxBytes: this.maxBytes,
      length: this.length,
      bytes: this.bytes,
      dropped: this.dropped,
      digest: canonicalize(this.all({ limit: options.digestItems || 32 })),
      entries: options.includeEntries === true ? Object.freeze(this.all(options)) : undefined,
    });
  }
}

export default RawMongoFlightRecorder;
