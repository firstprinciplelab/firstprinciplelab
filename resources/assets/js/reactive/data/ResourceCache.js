
'use strict';

export class ResourceCache {
  constructor(options = {}) { this.maxItems = Math.max(1, Number(options.maxItems) || 1000); this.maxBytes = Math.max(1024, Number(options.maxBytes) || 32 * 1024 * 1024); this.entries = new Map(); this.bytes = 0; }
  get(key, options = {}) { const entry = this.entries.get(String(key)); if (!entry) return undefined; if (entry.expiresAt && entry.expiresAt <= Date.now() && options.allowStale !== true) { this.delete(key); return undefined; } this.entries.delete(String(key)); this.entries.set(String(key), entry); return entry; }
  set(key, value, options = {}) { const id = String(key); this.delete(id); const bytes = Number(options.bytes) || estimate(value); const entry = { key: id, value, bytes, createdAt: Date.now(), updatedAt: Date.now(), expiresAt: options.ttlMs > 0 ? Date.now() + options.ttlMs : 0, staleAt: options.staleMs > 0 ? Date.now() + options.staleMs : 0, metadata: options.metadata || null }; this.entries.set(id, entry); this.bytes += bytes; this._evict(); return entry; }
  delete(key) { const entry = this.entries.get(String(key)); if (!entry) return false; this.entries.delete(String(key)); this.bytes -= entry.bytes; return true; }
  clear() { this.entries.clear(); this.bytes = 0; }
  _evict() { while (this.entries.size > this.maxItems || this.bytes > this.maxBytes) this.delete(this.entries.keys().next().value); }
  dehydrate() { return [...this.entries.values()].map(({ key, value, createdAt, updatedAt, expiresAt, staleAt, metadata }) => ({ key, value, createdAt, updatedAt, expiresAt, staleAt, metadata })); }
  hydrate(entries = []) { for (const entry of entries) this.set(entry.key, entry.value, { ttlMs: entry.expiresAt ? Math.max(0, entry.expiresAt - Date.now()) : 0, staleMs: entry.staleAt ? Math.max(0, entry.staleAt - Date.now()) : 0, metadata: entry.metadata }); return this; }
  snapshot() { return { size: this.entries.size, bytes: this.bytes, maxItems: this.maxItems, maxBytes: this.maxBytes }; }
}
function estimate(value) { try { return new TextEncoder().encode(JSON.stringify(value)).byteLength; } catch { return 1; } }
