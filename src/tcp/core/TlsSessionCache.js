'use strict';

export class TlsSessionCache {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 10_000);
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 64 * 1024 * 1024);
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 6 * 60 * 60 * 1000);
    this.cleanupIntervalMs = Math.max(0, Number(options.cleanupIntervalMs) || Math.min(this.ttlMs, 60_000));
    this.unrefTimers = options.unrefTimers !== false;
    this._map = new Map();
    this.bytes = 0; this.hits = 0; this.misses = 0; this.evictions = 0;
    this._timer = null;
    if (this.cleanupIntervalMs > 0) { this._timer = setInterval(() => this.prune(), this.cleanupIntervalMs); if (this.unrefTimers) this._timer.unref?.(); }
  }
  _key(sessionId) { return Buffer.isBuffer(sessionId) ? sessionId.toString('hex') : String(sessionId); }
  get(sessionId) {
    const key = this._key(sessionId); const entry = this._map.get(key);
    if (!entry) { this.misses++; return null; }
    if (entry.expiresAt <= Date.now()) { this._delete(key, entry); this.misses++; return null; }
    this._map.delete(key); this._map.set(key, entry); this.hits++; return entry.data;
  }
  set(sessionId, sessionData) {
    const key = this._key(sessionId); const data = Buffer.from(sessionData); const previous = this._map.get(key);
    if (previous) this._delete(key, previous);
    const entry = { data, bytes: data.length, expiresAt: Date.now() + this.ttlMs };
    this._map.set(key, entry); this.bytes += entry.bytes; this._evict(); return this;
  }
  _delete(key, entry = this._map.get(key)) { if (!entry) return false; this._map.delete(key); this.bytes = Math.max(0, this.bytes - entry.bytes); return true; }
  _evict() { while (this._map.size > this.maxEntries || this.bytes > this.maxBytes) { const key = this._map.keys().next().value; if (key === undefined) break; this._delete(key); this.evictions++; } }
  prune(now = Date.now()) { let removed = 0; for (const [key, entry] of this._map) { if (entry.expiresAt > now) continue; this._delete(key, entry); removed++; } return removed; }
  clear() { this._map.clear(); this.bytes = 0; }
  close() { if (this._timer) clearInterval(this._timer); this._timer = null; this.clear(); }
  ref() { this._timer?.ref?.(); return this; }
  unref() { this._timer?.unref?.(); return this; }
  size() { return this._map.size; }
  snapshot() { return { entries: this._map.size, bytes: this.bytes, maxEntries: this.maxEntries, maxBytes: this.maxBytes, ttlMs: this.ttlMs, hits: this.hits, misses: this.misses, evictions: this.evictions }; }
}
export default TlsSessionCache;
