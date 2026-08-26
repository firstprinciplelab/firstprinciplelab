
'use strict';

import { byteLength } from '../internal/utils.js';

export class LiveActionQueue {
  constructor(options = {}) { this.maxItems = Math.max(1, Number(options.maxItems) || 1000); this.maxBytes = Math.max(1024, Number(options.maxBytes) || 2 * 1024 * 1024); this.overflow = options.overflow || 'reject'; this.items = []; this.bytes = 0; }
  push(value) { const bytes = byteLength(value); if (bytes > this.maxBytes) throw new Error('Live packet exceeds queue byte limit.'); while (this.items.length >= this.maxItems || this.bytes + bytes > this.maxBytes) { if (this.overflow !== 'drop-oldest') return false; const removed = this.items.shift(); this.bytes -= removed.bytes; } this.items.push({ value, bytes }); this.bytes += bytes; return true; }
  shift() { const item = this.items.shift(); if (!item) return undefined; this.bytes -= item.bytes; return item.value; }
  clear() { this.items.length = 0; this.bytes = 0; }
  get length() { return this.items.length; }
  snapshot() { return { items: this.items.length, bytes: this.bytes, maxItems: this.maxItems, maxBytes: this.maxBytes }; }
}
