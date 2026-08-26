'use strict';

export class MemoryInbox {
  constructor(options = {}) { this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000); this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000); this.entries = new Map(); this.stats = { admitted: 0, duplicates: 0, completed: 0, failed: 0, evicted: 0 }; }
  has(id) { this.prune(); return this.entries.has(String(id)); }
  get(id) { this.prune(); return this.entries.get(String(id)) || null; }
  begin(id, metadata = {}) { this.prune(); const key = String(id); if (this.entries.has(key)) { this.stats.duplicates++; return false; } while (this.entries.size >= this.maxEntries) { this.entries.delete(this.entries.keys().next().value); this.stats.evicted++; } this.entries.set(key, { state: 'processing', createdAt: Date.now(), expiresAt: Date.now() + this.ttlMs, metadata }); this.stats.admitted++; return true; }
  complete(id, result = null) { const record = this.entries.get(String(id)); if (!record) return false; record.state = 'completed'; record.completedAt = Date.now(); record.result = result; this.stats.completed++; return true; }
  fail(id, error = null, options = {}) { const key = String(id); const record = this.entries.get(key); if (!record) return false; this.stats.failed++; if (options.retain === true) { record.state = 'failed'; record.error = { code: error?.code || null, message: error?.message || String(error) }; } else this.entries.delete(key); return true; }
  prune(now = Date.now()) { for (const [key, record] of this.entries) if (record.expiresAt <= now) this.entries.delete(key); }
  snapshot() { this.prune(); return { driver: 'memory', entries: this.entries.size, maxEntries: this.maxEntries, ttlMs: this.ttlMs, stats: { ...this.stats } }; }
  async close() { this.entries.clear(); }
}
export default MemoryInbox;
