'use strict';

export class MemorySuppressionStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries) || 1_000_000); this.map = new Map(); }
  async get(key) { return this.map.get(String(key)) || null; }
  async set(key, value) { if (this.map.size >= this.maxEntries && !this.map.has(String(key))) this.map.delete(this.map.keys().next().value); this.map.set(String(key), value); return value; }
  async delete(key) { return this.map.delete(String(key)); }
  snapshot() { return { size: this.map.size, maxEntries: this.maxEntries }; }
}

export class SuppressionManager {
  constructor(options = {}) { this.store = options.store || new MemorySuppressionStore(options); this.prefix = options.prefix || 'phone:suppress:'; }
  key(destination, tenantId = '') { return `${this.prefix}${tenantId}:${destination}`; }
  async suppress(destination, options = {}) { return this.store.set(this.key(destination, options.tenantId), { destination, tenantId: options.tenantId || null, reason: options.reason || 'manual', source: options.source || 'application', createdAt: new Date() }); }
  async allow(destination, options = {}) { return this.store.delete(this.key(destination, options.tenantId)); }
  async find(destination, options = {}) { return this.store.get(this.key(destination, options.tenantId)); }
  async isSuppressed(destination, options = {}) { return !!(await this.find(destination, options)); }
  snapshot() { return this.store.snapshot?.() || null; }
}
export default SuppressionManager;
