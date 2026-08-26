'use strict';

import { cloneSafe, deepFreeze } from '../support.js';

export class AuthFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxItems = Math.max(1, Number(options.maxItems ?? 1_000));
    this.maxBytes = Math.max(1_024, Number(options.maxBytes ?? 8 * 1024 * 1024));
    this.records = new Array(this.maxItems);
    this.head = 0;
    this.length = 0;
    this.bytes = 0;
    this.dropped = 0;
  }

  record(type, payload = {}, options = {}) {
    if (!this.enabled) return null;
    const value = deepFreeze({
      type: String(type),
      at: Date.now(),
      severity: String(options.severity || 'info'),
      payload: cloneSafe(payload, {
        redact: true,
        maxDepth: options.maxDepth ?? 8,
        maxKeys: options.maxKeys ?? 256,
        maxStringBytes: options.maxStringBytes ?? 2_048,
      }),
    });
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (bytes > this.maxBytes) { this.dropped++; return null; }
    while (this.length && (this.length >= this.maxItems || this.bytes + bytes > this.maxBytes)) this._removeOldest();
    const index = (this.head + this.length) % this.maxItems;
    this.records[index] = { value, bytes };
    this.length++;
    this.bytes += bytes;
    return value;
  }

  _removeOldest() {
    if (!this.length) return;
    const record = this.records[this.head];
    this.records[this.head] = undefined;
    this.head = (this.head + 1) % this.maxItems;
    this.length--;
    this.bytes -= record?.bytes || 0;
    this.dropped++;
  }

  all(options = {}) {
    const output = [];
    for (let index = 0; index < this.length; index++) {
      const record = this.records[(this.head + index) % this.maxItems]?.value;
      if (!record) continue;
      if (options.type && record.type !== options.type) continue;
      if (options.since && record.at < Number(options.since)) continue;
      output.push(record);
    }
    return Object.freeze(output);
  }

  snapshot() {
    return deepFreeze({
      enabled: this.enabled,
      length: this.length,
      bytes: this.bytes,
      maxItems: this.maxItems,
      maxBytes: this.maxBytes,
      dropped: this.dropped,
      records: this.all(),
    });
  }

  clear() { this.records.fill(undefined); this.head = 0; this.length = 0; this.bytes = 0; return this; }
  close() { this.clear(); }
}
export default AuthFlightRecorder;
