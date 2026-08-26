export class PageCache {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxEntries = Math.max(1, Number(options.maxEntries || 32));
    this.maxBytes = Math.max(1_024, Number(options.maxBytes || 8 * 1024 * 1024));
    this.defaultTtlMs = Math.max(0, Number(options.ttlMs || 30_000));
    this.entries = new Map();
    this.bytes = 0;
    this.metrics = { hits: 0, misses: 0, stale: 0, evictions: 0, writes: 0 };
  }

  key(url, options = {}) {
    const normalized = new URL(String(url), location.href);
    normalized.hash = '';
    return `${String(options.method || 'GET').toUpperCase()}:${normalized.href}:${options.variant || ''}`;
  }

  get(url, options = {}) {
    if (!this.enabled) return null;
    const key = options.key || this.key(url, options);
    const entry = this.entries.get(key);
    if (!entry) { this.metrics.misses++; return null; }
    if (entry.expiresAt > 0 && entry.expiresAt <= Date.now()) {
      this.delete(key);
      this.metrics.stale++;
      return null;
    }
    this.entries.delete(key);
    entry.lastAccessedAt = Date.now();
    this.entries.set(key, entry);
    this.metrics.hits++;
    return entry.value;
  }

  set(url, value, options = {}) {
    if (!this.enabled || options.enabled === false) return false;
    const key = options.key || this.key(url, options);
    const bytes = byteLength(value);
    if (bytes > this.maxBytes) return false;
    this.delete(key);
    const ttlMs = Math.max(0, Number(options.ttlMs ?? value?.cache?.ttlMs ?? this.defaultTtlMs));
    this.entries.set(key, { key, value, bytes, createdAt: Date.now(), lastAccessedAt: Date.now(), expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0, tags: new Set(options.tags || value?.cache?.tags || []) });
    this.bytes += bytes;
    this.metrics.writes++;
    this._trim();
    return true;
  }

  has(url, options = {}) { return Boolean(this.get(url, options)); }
  delete(urlOrKey, options = {}) {
    const key = String(urlOrKey).includes(':') && this.entries.has(urlOrKey) ? urlOrKey : this.key(urlOrKey, options);
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.entries.delete(key);
    this.bytes -= entry.bytes;
    return true;
  }
  invalidateTag(tag) {
    let count = 0;
    for (const [key, entry] of this.entries) if (entry.tags.has(tag)) { this.delete(key); count++; }
    return count;
  }
  clear() { const count = this.entries.size; this.entries.clear(); this.bytes = 0; return count; }
  snapshot() { return { enabled: this.enabled, size: this.entries.size, entries: this.entries.size, bytes: this.bytes, maxEntries: this.maxEntries, maxBytes: this.maxBytes, keys: [...this.entries.keys()], metrics: { ...this.metrics } }; }

  _trim() {
    while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.entries.keys().next().value;
      if (!oldest) break;
      this.delete(oldest);
      this.metrics.evictions++;
    }
  }
}
function byteLength(value) { try { return new Blob([JSON.stringify(value)]).size; } catch { return Number.POSITIVE_INFINITY; } }
export default PageCache;
