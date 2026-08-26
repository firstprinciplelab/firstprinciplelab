'use strict';

import { createHash } from 'node:crypto';

function sanitize(value, options, depth = 0, seen = new WeakSet(), keyName = '') {
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'string') {
    if (/password|secret|token|authorization|cookie|credential|private.?key/i.test(keyName)) return '[redacted]';
    if (/key/i.test(keyName) && options.hashKeys) return `sha256:${createHash('sha256').update(value).digest('hex').slice(0, 24)}`;
    return Buffer.byteLength(value) > options.maxKeyBytes ? `${value.slice(0, Math.max(0, options.maxKeyBytes))}…` : value;
  }
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (typeof value === 'function') return `[Function:${value.name || 'anonymous'}]`;
  if (depth >= 8 || seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 128).map((entry) => sanitize(entry, options, depth + 1, seen));
  const output = {};
  for (const [key, child] of Object.entries(value)) {
    output[key] = options.redact.some((pattern) => pattern.test(key))
      ? '[redacted]'
      : sanitize(child, options, depth + 1, seen, key);
  }
  return output;
}

export class CacheFlightRecorder {
  constructor(options = {}) {
    this.limit = Math.max(0, Number(options.limit ?? options.capacity ?? 512) || 0);
    this.maxKeyBytes = Math.max(0, Number(options.maxKeyBytes ?? 96) || 0);
    this.hashKeys = options.hashKeys === true;
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : Date;
    const supplied = Array.isArray(options.redact) ? options.redact : [];
    this.redact = supplied.map((value) => value instanceof RegExp ? value : new RegExp(String(value), 'i'));
    this.redact.push(/password|secret|token|authorization|cookie|credential|private.?key/i);
    this.entries = [];
    this.sequence = 0;
  }

  record(type, payload = {}) {
    if (!this.limit) return null;
    const entry = Object.freeze({
      sequence: ++this.sequence,
      at: Number(this.clock.now()),
      type: String(type || 'event'),
      ...sanitize(payload && typeof payload === 'object' ? payload : { value: payload }, this),
    });
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit);
    return entry;
  }

  query(options = {}) {
    const type = options.type == null ? null : String(options.type);
    const since = Number(options.since || 0);
    const limit = Math.max(0, Number(options.limit ?? this.limit) || 0);
    const output = this.entries.filter((entry) => (!type || entry.type === type) && (!since || entry.at >= since));
    return Object.freeze((limit ? output.slice(-limit) : output).map((entry) => Object.freeze({ ...entry })));
  }

  snapshot(options = {}) { return this.query(options); }
  export() { return this.query(); }
  clear() { const count = this.entries.length; this.entries.length = 0; return count; }
}

export default CacheFlightRecorder;
