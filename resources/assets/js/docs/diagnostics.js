'use strict';

const KEY = Symbol.for('RawNode.Docs.Diagnostics.v1');

export class DocsDiagnostics {
  constructor(options = {}) {
    this.maxEvents = Math.max(32, Math.min(2048, Number(options.maxEvents || 256)));
    this.events = [];
    this.counters = Object.create(null);
    this.startedAt = Date.now();
  }

  record(type, detail = {}) {
    const event = Object.freeze({ type: String(type || 'unknown').slice(0, 120), at: Date.now(), detail: sanitize(detail) });
    this.events.push(event);
    if (this.events.length > this.maxEvents) this.events.splice(0, this.events.length - this.maxEvents);
    this.counters[event.type] = (this.counters[event.type] || 0) + 1;
    return event;
  }

  snapshot() {
    return Object.freeze({
      uptimeMs: Date.now() - this.startedAt,
      counters: Object.freeze({ ...this.counters }),
      events: Object.freeze(this.events.slice()),
      sdspa: globalThis.RawNode?.sdspa?.diagnostics?.() || null,
      live: globalThis.RawNode?.Live?.diagnostics?.() || globalThis.RawNode?.liveStats?.() || null,
    });
  }

  clear() { this.events.length = 0; this.counters = Object.create(null); }
}

export function docsDiagnostics(options = {}) {
  const current = globalThis[KEY];
  if (current instanceof DocsDiagnostics) return current;
  const created = new DocsDiagnostics(options);
  try { Object.defineProperty(globalThis, KEY, { value: created, enumerable: false, configurable: false, writable: false }); }
  catch { globalThis[KEY] = created; }
  return created;
}

function sanitize(value, depth = 0) {
  if (depth > 5) return '[depth-limit]';
  if (Array.isArray(value)) return value.slice(0, 50).map((entry) => sanitize(entry, depth + 1));
  if (!value || typeof value !== 'object') return value;
  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value).slice(0, 100)) {
    output[key] = /password|secret|token|cookie|authorization|credential|private|hash/i.test(key)
      ? '[redacted]'
      : sanitize(entry, depth + 1);
  }
  return output;
}

export default docsDiagnostics;
