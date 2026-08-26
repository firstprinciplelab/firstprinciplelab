'use strict';

export class RateLimiter {
  constructor(options = {}) {
    this.limit = Math.max(0, Number(options.limit) || 0);
    this.windowMs = Math.max(1, Number(options.windowMs) || 1000);
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000);
    this.ttlMs = Math.max(this.windowMs, Number(options.ttlMs) || this.windowMs * 2);
    this.entries = new Map();
  }
  consume(key, amount = 1, now = Date.now()) {
    if (this.limit <= 0) return { allowed: true, remaining: Infinity, resetAt: now + this.windowMs };
    const normalized = String(key || 'unknown');
    let entry = this.entries.get(normalized);
    if (!entry || now - entry.startedAt >= this.windowMs) entry = { startedAt: now, count: 0, touchedAt: now };
    entry.count += Math.max(0, Number(amount) || 0); entry.touchedAt = now;
    this.entries.delete(normalized); this.entries.set(normalized, entry);
    this._evict(now);
    return { allowed: entry.count <= this.limit, remaining: Math.max(0, this.limit - entry.count), resetAt: entry.startedAt + this.windowMs, count: entry.count };
  }
  _evict(now = Date.now()) {
    for (const [key, entry] of this.entries) { if (now - entry.touchedAt > this.ttlMs) this.entries.delete(key); else break; }
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value);
  }
  clear() { this.entries.clear(); }
  snapshot() { return { limit: this.limit, windowMs: this.windowMs, entries: this.entries.size, maxEntries: this.maxEntries }; }
}
export default RateLimiter;
