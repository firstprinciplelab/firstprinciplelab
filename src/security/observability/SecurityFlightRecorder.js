'use strict';

import { deepFreeze, redact } from '../support/safe.js';

export class SecurityFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxItems = Math.max(1, Number(options.maxItems) || 1_000);
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 8 * 1024 * 1024);
    this.items = [];
    this.bytes = 0;
    this.dropped = 0;
  }

  record(name, payload = {}, options = {}) {
    if (!this.enabled) return false;
    const value = {
      name: String(name),
      at: options.at || new Date().toISOString(),
      severity: options.severity || 'info',
      payload: redact(payload),
    };
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (bytes > this.maxBytes) { this.dropped++; return false; }

    while ((this.items.length >= this.maxItems || this.bytes + bytes > this.maxBytes) && this.items.length) {
      const removed = this.items.shift();
      this.bytes -= removed.bytes;
      this.dropped++;
    }

    this.items.push(Object.freeze({ value: deepFreeze(value), bytes }));
    this.bytes += bytes;
    return true;
  }

  recent(limit = 100) {
    return this.items.slice(-Math.max(0, Number(limit) || 0)).map((entry) => entry.value);
  }

  clear() {
    const count = this.items.length;
    this.items.length = 0;
    this.bytes = 0;
    return count;
  }

  snapshot() {
    return { enabled: this.enabled, items: this.items.length, bytes: this.bytes, dropped: this.dropped, recent: this.recent(100) };
  }
}

export default SecurityFlightRecorder;
