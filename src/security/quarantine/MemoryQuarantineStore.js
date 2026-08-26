'use strict';

import { SecurityCapacityError } from '../support/errors.js';

/** Bounded process-local quarantine store that never silently forgets an active quarantine. */
export class MemoryQuarantineStore {
  constructor(options = {}) {
    this.name = options.name || 'memory-quarantine';
    this.distributed = false;
    this.maxItems = Math.max(1, Number(options.maxItems) || 100_000);
    this.rows = new Map();
    this.stats = { puts: 0, gets: 0, deletes: 0, capacityRejected: 0, expired: 0 };
  }

  key(type, fingerprint, tenantId = null) { return `${tenantId || '*'}:${type}:${fingerprint}`; }

  async put(record) {
    const key = this.key(record.type, record.fingerprint, record.tenantId);
    if (!this.rows.has(key) && this.rows.size >= this.maxItems) {
      this.pruneExpired();
      if (this.rows.size >= this.maxItems) {
        this.stats.capacityRejected++;
        throw new SecurityCapacityError('Process-local security quarantine capacity is exhausted.', {
          code: 'SECURITY_QUARANTINE_CAPACITY_EXCEEDED',
          details: { maxItems: this.maxItems },
        });
      }
    }
    this.rows.set(key, structured(record));
    this.stats.puts++;
    return structured(record);
  }

  async get(type, fingerprint, tenantId = null) {
    this.stats.gets++;
    for (const key of [this.key(type, fingerprint, tenantId), this.key(type, fingerprint, null)]) {
      const row = this.rows.get(key);
      if (!row) continue;
      if (expired(row)) {
        this.rows.delete(key);
        this.stats.expired++;
        continue;
      }
      return structured(row);
    }
    return null;
  }

  async delete(type, fingerprint, tenantId = null) {
    let removed = false;
    for (const key of [this.key(type, fingerprint, tenantId), this.key(type, fingerprint, null)]) removed = this.rows.delete(key) || removed;
    if (removed) this.stats.deletes++;
    return removed;
  }

  async list(options = {}) {
    this.pruneExpired();
    const rows = [];
    for (const row of this.rows.values()) {
      if (options.tenantId && row.tenantId !== options.tenantId) continue;
      if (options.type && row.type !== options.type) continue;
      rows.push(structured(row));
    }
    rows.sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')));
    const limit = Math.max(0, Number(options.limit) || 0);
    return limit ? rows.slice(0, limit) : rows;
  }

  pruneExpired(now = Date.now()) {
    let count = 0;
    for (const [key, row] of this.rows) {
      if (!expired(row, now)) continue;
      this.rows.delete(key);
      count++;
    }
    this.stats.expired += count;
    return count;
  }

  async health() {
    return {
      ok: this.rows.size < this.maxItems || this.stats.capacityRejected === 0,
      ready: this.rows.size < this.maxItems || this.stats.capacityRejected === 0,
      live: true,
      distributed: false,
      name: this.name,
      items: this.rows.size,
      saturated: this.rows.size >= this.maxItems,
      stats: { ...this.stats },
    };
  }

  snapshot() { return { name: this.name, distributed: false, items: this.rows.size, maxItems: this.maxItems, stats: { ...this.stats } }; }
  async close() { this.rows.clear(); }
}

function expired(record, now = Date.now()) {
  return !!record?.expiresAt && new Date(record.expiresAt).getTime() <= now;
}
function structured(value) { return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)); }
export default MemoryQuarantineStore;
