'use strict';

import { SecurityIncident } from '../contracts/SecurityIncident.js';
import { SecurityCapacityError, SecurityIncidentError } from '../support/errors.js';

/**
 * Bounded process-local incident store.
 * Closed and resolved incidents may be retired under pressure; an active
 * incident is never silently evicted to admit a newer incident.
 */
export class MemoryIncidentStore {
  constructor(options = {}) {
    this.name = options.name || 'memory-incidents';
    this.distributed = false;
    this.maxItems = Math.max(1, Number(options.maxItems) || 100_000);
    this.rows = new Map();
    this.stats = { puts: 0, gets: 0, lists: 0, conflicts: 0, retired: 0, capacityRejected: 0 };
  }

  async put(value, options = {}) {
    const incident = value instanceof SecurityIncident ? value : new SecurityIncident(value);
    const current = this.rows.get(incident.id);
    if (options.expectedVersion != null && Number(current?.version || 0) !== Number(options.expectedVersion)) {
      this.stats.conflicts++;
      throw new SecurityIncidentError(`Incident '${incident.id}' version conflict.`, {
        code: 'SECURITY_INCIDENT_VERSION_CONFLICT',
        details: { expected: options.expectedVersion, actual: current?.version || 0 },
      });
    }
    if (!current && this.rows.size >= this.maxItems && !this.retireOne()) {
      this.stats.capacityRejected++;
      throw new SecurityCapacityError('Process-local security incident capacity is exhausted.', {
        code: 'SECURITY_INCIDENT_CAPACITY_EXCEEDED',
        details: { maxItems: this.maxItems },
      });
    }
    this.rows.delete(incident.id);
    this.rows.set(incident.id, incident.toJSON());
    this.stats.puts++;
    return new SecurityIncident(incident.toJSON());
  }

  retireOne() {
    let candidate = null;
    for (const [id, row] of this.rows) {
      if (!['resolved', 'closed'].includes(row.status)) continue;
      if (!candidate || String(row.updatedAt || '').localeCompare(String(candidate.row.updatedAt || '')) < 0) candidate = { id, row };
    }
    if (!candidate) return false;
    this.rows.delete(candidate.id);
    this.stats.retired++;
    return true;
  }

  async get(id) {
    this.stats.gets++;
    const value = this.rows.get(String(id));
    return value ? new SecurityIncident(value) : null;
  }

  async list(options = {}) {
    this.stats.lists++;
    let rows = [...this.rows.values()];
    if (options.status) rows = rows.filter((row) => (Array.isArray(options.status) ? options.status : [options.status]).includes(row.status));
    if (options.tenantId) rows = rows.filter((row) => row.tenantId === options.tenantId);
    if (options.severity) rows = rows.filter((row) => row.severity === options.severity);
    rows.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    if (options.limit) rows = rows.slice(0, Number(options.limit));
    return rows.map((row) => new SecurityIncident(row));
  }

  async delete(id) { return this.rows.delete(String(id)); }
  async health() {
    const active = [...this.rows.values()].filter((row) => !['resolved', 'closed'].includes(row.status)).length;
    const saturated = this.rows.size >= this.maxItems;
    return { ok: !saturated || active < this.maxItems, ready: !saturated || active < this.maxItems, live: true, distributed: false, name: this.name, items: this.rows.size, active, saturated, stats: { ...this.stats } };
  }
  snapshot() { return { name: this.name, distributed: false, items: this.rows.size, maxItems: this.maxItems, stats: { ...this.stats } }; }
  async close() { this.rows.clear(); }
}
export default MemoryIncidentStore;
