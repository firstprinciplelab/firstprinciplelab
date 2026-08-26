'use strict';

import { redact } from '../support/safe.js';

export class FlightRecorder {
  constructor(options = {}) { this.limit = Math.max(0, Number(options.limit ?? options.historyLimit ?? 1_024)); this.recordPayloads = options.recordPayloads === true; this.entries = this.limit ? new Array(this.limit) : []; this.cursor = 0; this.length = 0; }
  record(type, input = {}) {
    if (!this.limit) return null;
    const entry = Object.freeze({ id: this.cursor + 1, type: String(type), at: Date.now(), service: input.service || null, operation: input.operation || null, instanceId: input.instanceId || null, transport: input.transport || null, durationMs: input.durationMs == null ? null : Number(input.durationMs), ok: input.ok !== false, code: input.code || input.error?.code || null, correlationId: input.correlationId || null, requestId: input.requestId || null, payload: this.recordPayloads ? redact(input.payload) : undefined, metadata: redact(input.metadata || {}) });
    this.entries[this.cursor % this.limit] = entry; this.cursor++; this.length = Math.min(this.length + 1, this.limit); return entry;
  }
  recent(options = {}) { const limit = Math.min(this.length, Math.max(0, Number(options.limit ?? this.length))); const output = []; for (let offset = limit; offset > 0; offset--) { const index = (this.cursor - offset) % this.limit; const entry = this.entries[index]; if (!entry) continue; if (options.service && entry.service !== options.service) continue; if (options.operation && entry.operation !== options.operation) continue; if (options.type && entry.type !== options.type) continue; output.push(entry); } return output; }
  snapshot() { return { limit: this.limit, length: this.length, cursor: this.cursor, entries: this.recent() }; }
  clear() { this.entries = this.limit ? new Array(this.limit) : []; this.cursor = 0; this.length = 0; }
}
export default FlightRecorder;
