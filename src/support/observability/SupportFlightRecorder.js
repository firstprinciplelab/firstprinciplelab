'use strict';

import { byteLength, redact } from '../safe.js';

export class SupportFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxItems = Math.max(0, Number(options.maxItems) || 1_000);
    this.maxBytes = Math.max(0, Number(options.maxBytes) || 8 * 1024 * 1024);
    this.redaction = options.redaction || {};
    this.items = [];
    this.bytes = 0;
    this.dropped = 0;
  }

  record(type, payload = {}) {
    if (!this.enabled || !this.maxItems || !this.maxBytes) return null;
    const item = Object.freeze({ type: String(type), at: Date.now(), payload: redact(payload, this.redaction) });
    const bytes = byteLength(JSON.stringify(item));
    if (bytes > this.maxBytes) { this.dropped++; return null; }
    while (this.items.length && (this.items.length >= this.maxItems || this.bytes + bytes > this.maxBytes)) {
      const removed = this.items.shift();
      this.bytes -= removed.bytes;
      this.dropped++;
    }
    this.items.push({ item, bytes });
    this.bytes += bytes;
    return item;
  }

  recent(limit = 100, filter = null) {
    const source = filter ? this.items.filter(({ item }) => item.type.includes(String(filter))) : this.items;
    return Object.freeze(source.slice(-Math.max(0, Number(limit) || 0)).map(({ item }) => item));
  }
  clear() { this.items.length = 0; this.bytes = 0; }
  snapshot() { return Object.freeze({ enabled: this.enabled, maxItems: this.maxItems, maxBytes: this.maxBytes, items: this.items.length, bytes: this.bytes, dropped: this.dropped, recent: this.recent(Math.min(100, this.items.length)) }); }
}

export default SupportFlightRecorder;
