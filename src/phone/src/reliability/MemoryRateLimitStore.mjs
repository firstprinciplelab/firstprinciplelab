'use strict';

export class MemoryRateLimitStore {
  constructor(options = {}) { this.maxKeys = Math.max(1, Number(options.maxKeys) || 100_000); this.entries = new Map(); }
  async acquire(key, options = {}) {
    const now = Number(options.now || Date.now()); const limit = Math.max(1, Number(options.limit) || 1); const interval = Math.max(1, Number(options.intervalMs) || 1000);
    const name = String(key); let list = this.entries.get(name) || []; let start = 0;
    while (start < list.length && now - list[start] >= interval) start += 1;
    if (start) list = list.slice(start);
    if (list.length >= limit) { this.entries.set(name, list); return { allowed: false, retryAfterMs: Math.max(1, interval - (now - list[0])), remaining: 0 }; }
    if (!this.entries.has(name) && this.entries.size >= this.maxKeys) this.entries.delete(this.entries.keys().next().value);
    list.push(now); this.entries.set(name, list);
    return { allowed: true, retryAfterMs: 0, remaining: Math.max(0, limit - list.length) };
  }
  async reset(key) { return this.entries.delete(String(key)); }
  snapshot() { return { keys: this.entries.size, maxKeys: this.maxKeys }; }
  close() { this.entries.clear(); }
}
export default MemoryRateLimitStore;
