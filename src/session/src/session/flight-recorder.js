'use strict';

// src/session/flight-recorder.js
// Bounded, redacted operational history for post-incident session debugging.

import { Buffer } from 'node:buffer';

const SECRET_KEY = /secret|token|cookie|authorization|password|cipher|sessionId|session_id|sid/i;

export class SessionFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxEvents = Math.max(0, Number(options.maxEvents ?? options.historyLimit) || 512);
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 4 * 1024 * 1024);
    this.maxPayloadBytes = Math.max(128, Number(options.maxPayloadBytes) || 32 * 1024);
    this.events = [];
    this.bytes = 0;
    this.dropped = 0;
  }

  record(event, payload = {}, options = {}) {
    if (!this.enabled || this.maxEvents === 0) return false;
    const entry = {
      at: Date.now(),
      event: String(event || 'session:event'),
      severity: options.severity || 'info',
      requestId: options.requestId || payload?.requestId || null,
      traceId: options.traceId || payload?.traceId || null,
      payload: redact(payload, options.allow || []),
    };
    let json;
    try { json = JSON.stringify(entry); }
    catch { json = JSON.stringify({ ...entry, payload: { unserializable: true } }); }
    const bytes = Buffer.byteLength(json);
    if (bytes > this.maxPayloadBytes) {
      entry.payload = { truncated: true, bytes };
      json = JSON.stringify(entry);
    }
    const entryBytes = Buffer.byteLength(json);
    while (this.events.length && (this.events.length >= this.maxEvents || this.bytes + entryBytes > this.maxBytes)) {
      const removed = this.events.shift();
      this.bytes -= removed.__bytes;
      this.dropped++;
    }
    if (entryBytes > this.maxBytes) { this.dropped++; return false; }
    Object.defineProperty(entry, '__bytes', { value: entryBytes, enumerable: false });
    this.events.push(entry);
    this.bytes += entryBytes;
    return true;
  }

  snapshot(options = {}) {
    const limit = Math.max(0, Number(options.limit) || this.events.length);
    const source = limit >= this.events.length ? this.events : this.events.slice(-limit);
    return {
      enabled: this.enabled,
      events: source.map((entry) => ({
        at: entry.at,
        event: entry.event,
        severity: entry.severity,
        requestId: entry.requestId,
        traceId: entry.traceId,
        payload: entry.payload,
      })),
      retained: this.events.length,
      bytes: this.bytes,
      dropped: this.dropped,
      maxEvents: this.maxEvents,
      maxBytes: this.maxBytes,
    };
  }

  clear() { this.events.length = 0; this.bytes = 0; return this; }
}

function redact(value, allow, seen = new WeakSet(), depth = 0) {
  if (value == null || typeof value !== 'object') return value;
  if (depth > 12) return '[depth-limit]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 256).map((item) => redact(item, allow, seen, depth + 1));
  const output = Object.create(null);
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEY.test(key) && !allow.includes(key)) output[key] = '[redacted]';
    else output[key] = redact(child, allow, seen, depth + 1);
  }
  return output;
}

export default SessionFlightRecorder;
