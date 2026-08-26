'use strict';

import { estimateBytes, safeClone } from '../internal/primitives.js';

export class HistoryStore {
  constructor(options = {}) {
    this.maxItems = Math.max(1, Number(options.maxItems || options.maxEntries || options.historyLimit || 64));
    this.maxBytes = Math.max(1024, Number(options.maxBytes || options.historyMaxBytes || 64 * 1024 * 1024));
    this.items = [];
    this.bytes = 0;
  }

  get length() { return this.items.length; }

  get length() { return this.items.length; }

  add(commit, snapshot) {
    const entry = { ...safeClone(commit), snapshot: safeClone(snapshot) };
    const bytes = estimateBytes(entry);
    if (bytes > this.maxBytes) return false;
    this.items.push({ entry, bytes });
    this.bytes += bytes;
    while (this.items.length > this.maxItems || this.bytes > this.maxBytes) {
      const removed = this.items.shift();
      this.bytes -= removed?.bytes || 0;
    }
    return entry;
  }

  get(version) { return safeClone(this.items.find((item) => Number(item.entry.version) === Number(version))?.entry || null); }
  latest() { return safeClone(this.items.at(-1)?.entry || null); }
  list(options = {}) { const limit = Math.max(0, Number(options.limit ?? this.items.length)); return this.items.slice(-limit).map((item) => safeClone(item.entry)); }
  snapshot() { return { entries: this.items.length, items: this.items.length, bytes: this.bytes, maxEntries: this.maxItems, maxItems: this.maxItems, maxBytes: this.maxBytes }; }
  clear() { this.items.length = 0; this.bytes = 0; }
}

export default HistoryStore;
