'use strict';
import { cloneSafe } from '../Support/safe.js';
export default class ChatFlightRecorder {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maximumEntries = Math.max(32, Number(options.maximumEntries) || 1_024);
    this.entries = new Array(this.maximumEntries);
    this.cursor = 0;
    this.size = 0;
  }
  record(type, data = {}) {
    if (!this.enabled) return null;
    const entry = Object.freeze({ sequence: this.cursor + 1, type: String(type), data: cloneSafe(data, { maximumDepth: 8, maximumKeys: 256, maximumArray: 256 }), at: Date.now() });
    this.entries[this.cursor % this.maximumEntries] = entry;
    this.cursor++;
    this.size = Math.min(this.size + 1, this.maximumEntries);
    return entry;
  }
  recent(limit = 100, filter = null) {
    const count = Math.max(1, Math.min(this.size, Number(limit) || 100));
    const output = [];
    for (let offset = 0; offset < this.size && output.length < count; offset++) {
      const index = (this.cursor - 1 - offset + this.maximumEntries) % this.maximumEntries;
      const entry = this.entries[index];
      if (!entry || (typeof filter === 'function' && !filter(entry))) continue;
      output.push(entry);
    }
    return output.reverse();
  }
  snapshot() { return Object.freeze({ enabled: this.enabled, maximumEntries: this.maximumEntries, size: this.size, nextSequence: this.cursor + 1, recent: Object.freeze(this.recent(50)), at: Date.now() }); }
  clear() { this.entries.fill(undefined); this.cursor = 0; this.size = 0; }
}
