'use strict';

import { redact } from './redact.js';

function bytes(value) {
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 256; }
}

/** Bounded in-memory lifecycle recorder with mandatory payload redaction. */
export class ConsoleFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.limit = Math.max(0, Number(options.limit) || 512);
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 4 * 1024 * 1024);
    this.redaction = options.redaction || {};
    this.events = [];
    this.bytes = 0;
    this.sequence = 0;
    this.dropped = 0;
  }

  record(event, payload = {}) {
    if (!this.enabled || this.limit === 0) return null;
    const safePayload = redact(payload, this.redaction);
    const entry = Object.freeze({
      sequence: ++this.sequence,
      at: new Date().toISOString(),
      event: String(event),
      payload: Object.freeze(safePayload),
    });
    const size = bytes(entry);

    // A single oversized diagnostic must never evict the whole recorder only to
    // remain over budget. Preserve a compact marker instead.
    if (size > this.maxBytes) {
      this.dropped++;
      return this.record(`${event}:dropped`, { reason: 'max-bytes', bytes: size });
    }

    this.events.push({ entry, size });
    this.bytes += size;
    while (this.events.length > this.limit || this.bytes > this.maxBytes) {
      const removed = this.events.shift();
      this.bytes -= removed?.size || 0;
      this.dropped++;
    }
    return entry;
  }

  snapshot(options = {}) {
    const limit = Math.max(0, Number(options.limit) || this.events.length);
    return this.events.slice(-limit).map(({ entry }) => structuredClone(entry));
  }

  health() {
    return {
      ok: true,
      enabled: this.enabled,
      size: this.events.length,
      bytes: this.bytes,
      maxBytes: this.maxBytes,
      limit: this.limit,
      dropped: this.dropped,
      sequence: this.sequence,
    };
  }

  clear() { this.events.length = 0; this.bytes = 0; this.dropped = 0; }
}

export default ConsoleFlightRecorder;
