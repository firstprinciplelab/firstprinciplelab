"use strict";

const { normalizePhoneNumber } = require('../support/utilities.cjs');

class MemorySuppressionStore {
  constructor() { this.entries = new Map(); }
  async get(number, tenantId = '') { return this.entries.get(`${tenantId}:${number}`) || null; }
  async set(number, record, tenantId = '') { this.entries.set(`${tenantId}:${number}`, record); return record; }
  async delete(number, tenantId = '') { return this.entries.delete(`${tenantId}:${number}`); }
  snapshot() { return { type: 'memory', entries: this.entries.size }; }
  async close() { this.entries.clear(); }
}

class SuppressionManager {
  constructor(options = {}, dependencies = {}) {
    this.enabled = options.enabled === true;
    this.store = dependencies.store || options.store || new MemorySuppressionStore();
  }
  async suppress(number, options = {}) {
    const normalized = normalizePhoneNumber(number, { strict: false });
    return this.store.set(normalized, { reason: options.reason || 'manual', createdAt: Date.now(), expiresAt: options.expiresAt || null }, options.tenantId || '');
  }
  async allow(number, options = {}) { return this.store.delete(normalizePhoneNumber(number, { strict: false }), options.tenantId || ''); }
  async check(number, options = {}) {
    if (!this.enabled) return null;
    const normalized = normalizePhoneNumber(number, { strict: false });
    const record = await this.store.get(normalized, options.tenantId || '');
    if (record?.expiresAt && record.expiresAt <= Date.now()) { await this.store.delete(normalized, options.tenantId || ''); return null; }
    return record;
  }
  snapshot() { return { enabled: this.enabled, store: this.store.snapshot?.() || null }; }
  async close() { await this.store.close?.(); }
}

module.exports = { SuppressionManager, MemorySuppressionStore };
