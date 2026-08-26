'use strict';

import { randomId, redact } from '../support/safe.js';

export class MemoryDeadLetterStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries) || 10_000); this.entries = new Map(); this.stats = { added: 0, replayed: 0, removed: 0, evicted: 0 }; }
  async add(input = {}) { while (this.entries.size >= this.maxEntries) { this.entries.delete(this.entries.keys().next().value); this.stats.evicted++; } const id = input.id || randomId('dead'); const record = Object.freeze({ id, service: input.service || null, operation: input.operation || null, envelope: redact(input.envelope), error: redact(input.error), attempts: Number(input.attempts || 1), failedAt: Date.now(), metadata: redact(input.metadata || {}) }); this.entries.set(id, record); this.stats.added++; return record; }
  async get(id) { return this.entries.get(String(id)) || null; }
  async list(options = {}) { let entries = [...this.entries.values()]; if (options.service) entries = entries.filter((entry) => entry.service === options.service); if (options.operation) entries = entries.filter((entry) => entry.operation === options.operation); const limit = Math.max(0, Number(options.limit) || entries.length); return entries.slice(-limit); }
  async remove(id) { const removed = this.entries.delete(String(id)); if (removed) this.stats.removed++; return removed; }
  async replay(id, handler) { const record = await this.get(id); if (!record) return null; const value = await handler(record); this.stats.replayed++; if (value?.ok !== false) await this.remove(id); return value; }
  snapshot() { return { driver: 'memory', entries: this.entries.size, maxEntries: this.maxEntries, stats: { ...this.stats } }; }
  async close() { this.entries.clear(); }
}
export default MemoryDeadLetterStore;
