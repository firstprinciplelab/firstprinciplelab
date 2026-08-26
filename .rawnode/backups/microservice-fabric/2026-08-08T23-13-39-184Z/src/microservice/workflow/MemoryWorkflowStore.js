'use strict';

import { deepFreeze } from '../support/safe.js';

export class MemoryWorkflowStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000); this.retentionMs = Math.max(1, Number(options.retentionMs) || 2_592_000_000); this.records = new Map(); }
  async create(record) { this.prune(); while (this.records.size >= this.maxEntries) this.records.delete(this.records.keys().next().value); const value = clone(record); this.records.set(value.id, value); return clone(value); }
  async get(id) { const value = this.records.get(String(id)); return value ? clone(value) : null; }
  async update(id, patch, options = {}) { const current = this.records.get(String(id)); if (!current) return null; if (options.expectedRevision != null && current.revision !== options.expectedRevision) { const error = new Error('Workflow revision conflict.'); error.code = 'MICROSERVICE_WORKFLOW_REVISION_CONFLICT'; error.retryable = true; throw error; } const next = { ...current, ...clone(patch), id: current.id, revision: current.revision + 1, updatedAt: Date.now(), expiresAt: patch.expiresAt || current.expiresAt || Date.now() + this.retentionMs }; this.records.set(current.id, next); return clone(next); }
  async list(options = {}) { this.prune(); let values = [...this.records.values()]; if (options.name) values = values.filter((entry) => entry.name === options.name); if (options.state) values = values.filter((entry) => entry.state === options.state); return values.slice(-(Math.max(0, Number(options.limit) || values.length))).map(clone); }
  async delete(id) { return this.records.delete(String(id)); }
  prune(now = Date.now()) { for (const [id, record] of this.records) if (record.expiresAt && record.expiresAt <= now) this.records.delete(id); }
  snapshot() { this.prune(); return { driver: 'memory', workflows: this.records.size, maxEntries: this.maxEntries, retentionMs: this.retentionMs }; }
  async close() { this.records.clear(); }
}
function clone(value) { return structuredClone(value); }
export default MemoryWorkflowStore;
