"use strict";

class MemoryVerificationRepository {
  constructor(options = {}) { this.maxEntries = Number(options.maxEntries || 100_000); this.records = new Map(); }
  async get(id) { const value = this.records.get(String(id)); if (!value) return null; if (value.expiresAt <= Date.now()) { this.records.delete(String(id)); return null; } return { ...value }; }
  async set(id, value) { this.records.set(String(id), { ...value }); if (this.records.size > this.maxEntries) this._trim(); return value; }
  async delete(id) { return this.records.delete(String(id)); }
  _trim() { const now = Date.now(); for (const [key, value] of this.records) { if (value.expiresAt <= now || this.records.size > this.maxEntries) this.records.delete(key); if (this.records.size <= this.maxEntries) break; } }
  snapshot() { return { type: 'memory', entries: this.records.size, maxEntries: this.maxEntries }; }
  async close() { this.records.clear(); }
}
module.exports = { MemoryVerificationRepository };
