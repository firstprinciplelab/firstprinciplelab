'use strict';

import { EventEmitter } from 'node:events';
import { toJsonSafe } from '../support/serialization.js';
import { redact } from '../diagnostics/redact.js';

export class CommandProgressBus extends EventEmitter {
  constructor(options = {}) {
    super();
    this.limit = Math.max(0, Number(options.historyLimit) || 512);
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 4 * 1024 * 1024);
    this.bridge = options.bridge || null;
    this.channel = options.channel || 'rawnode:console:progress';
    this.redaction = options.redaction || {};
    this.history = [];
    this.bytes = 0;
    this.sequence = 0;
  }

  publish(correlationId, event, payload = {}) {
    const record = Object.freeze({
      schemaVersion: 1,
      sequence: ++this.sequence,
      at: new Date().toISOString(),
      correlationId: String(correlationId || ''),
      event: String(event || 'progress'),
      payload: toJsonSafe(redact(payload, this.redaction)),
    });
    const size = byteLength(record);
    if (size <= this.maxBytes && this.limit > 0) {
      this.history.push({ record, size });
      this.bytes += size;
      while (this.history.length > this.limit || this.bytes > this.maxBytes) {
        const removed = this.history.shift(); this.bytes -= removed?.size || 0;
      }
    }
    this.emit('progress', record);
    this.emit(record.correlationId, record);
    void this._bridge(record);
    return record;
  }

  subscribe(correlationId, listener) { this.on(String(correlationId), listener); return () => this.off(String(correlationId), listener); }
  list(correlationId = null) { return this.history.map((entry) => entry.record).filter((entry) => !correlationId || entry.correlationId === String(correlationId)); }
  clear() { this.history.length = 0; this.bytes = 0; }

  async _bridge(record) {
    try {
      if (typeof this.bridge?.publish === 'function') await this.bridge.publish(this.channel, JSON.stringify(record));
      else if (typeof this.bridge?.dispatch === 'function') await this.bridge.dispatch('console:progress', record);
    } catch (error) { this.emit('bridgeError', error); }
  }
}
function byteLength(value) { try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 256; } }
export default CommandProgressBus;
