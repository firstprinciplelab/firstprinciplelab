'use strict';

export class FlightRecorder {
  constructor(options = {}) {
    this.limit = Math.max(0, Number(options.limit ?? options.historyLimit) || 256);
    this.entries = this.limit ? new Array(this.limit) : [];
    this.cursor = 0;
    this.count = 0;
  }
  record(entry) {
    if (!this.limit) return null;
    const value = Object.freeze({ at: Date.now(), ...entry });
    this.entries[this.cursor] = value;
    this.cursor = (this.cursor + 1) % this.limit;
    this.count = Math.min(this.count + 1, this.limit);
    return value;
  }
  all() {
    if (!this.count) return [];
    const output = [];
    const start = this.count === this.limit ? this.cursor : 0;
    for (let index = 0; index < this.count; index++) output.push(this.entries[(start + index) % this.limit]);
    return output;
  }
  latest(count = 20) { return this.all().slice(-Math.max(0, Number(count) || 0)); }
  clear() { this.entries.fill(undefined); this.cursor = 0; this.count = 0; }
}
