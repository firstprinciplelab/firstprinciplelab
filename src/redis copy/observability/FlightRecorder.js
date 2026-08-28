'use strict';

// src/redis/observability/FlightRecorder.js

export class FlightRecorder {
  constructor(options = {}) {
    this.limit = Math.max(0, Number(options.limit ?? options.historyLimit ?? 512) || 0);
    this.enabled = options.enabled !== false && this.limit > 0;
    this.items = this.limit ? new Array(this.limit) : [];
    this.cursor = 0;
    this.size = 0;
    this.sequence = 0;
  }

  record(type, data = null) {
    if (!this.enabled) return null;
    const event = Object.freeze({
      sequence: ++this.sequence,
      type: String(type || 'event'),
      at: Date.now(),
      data,
    });
    this.items[this.cursor] = event;
    this.cursor = (this.cursor + 1) % this.limit;
    if (this.size < this.limit) this.size++;
    return event;
  }

  recent(limit = this.size, predicate = null) {
    const max = Math.max(0, Math.min(this.size, Number(limit) || this.size));
    const out = [];
    for (let i = 0; i < this.size && out.length < max; i++) {
      const idx = (this.cursor - 1 - i + this.limit) % this.limit;
      const item = this.items[idx];
      if (!item) continue;
      if (typeof predicate === 'function' && !predicate(item)) continue;
      out.push(item);
    }
    return out;
  }

  clear() {
    this.items = this.limit ? new Array(this.limit) : [];
    this.cursor = 0;
    this.size = 0;
  }

  snapshot(limit = Math.min(this.size, 100)) {
    return {
      enabled: this.enabled,
      limit: this.limit,
      size: this.size,
      sequence: this.sequence,
      recent: this.recent(limit),
    };
  }
}

export default FlightRecorder;
