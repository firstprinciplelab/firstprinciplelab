'use strict';

export class MemoryWorkflowStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000);
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 2_592_000_000);
    this.records = new Map();
    this.stats = {
      created: 0,
      read: 0,
      updated: 0,
      conflicts: 0,
      claimed: 0,
      claimRejected: 0,
      renewed: 0,
      released: 0,
      recovered: 0,
      deleted: 0,
      listed: 0,
    };
  }

  async create(record) {
    this.prune();
    const id = String(record.id);
    if (this.records.has(id)) throw workflowExists(id);
    while (this.records.size >= this.maxEntries) {
      const candidate = [...this.records].find(([, value]) => !activeLease(value));
      if (!candidate) throw capacityError();
      this.records.delete(candidate[0]);
    }
    const value = normalizeRecord(record, this.retentionMs);
    this.records.set(id, value);
    this.stats.created++;
    return clone(value);
  }

  async get(id) {
    this.prune();
    this.stats.read++;
    const value = this.records.get(String(id));
    return value ? clone(value) : null;
  }

  async update(id, patch, options = {}) {
    const current = this.records.get(String(id));
    if (!current) return null;
    assertRevision(current, options, this.stats);
    assertClaim(current, options, this.stats);
    const next = normalizeRecord({
      ...current,
      ...clone(patch || {}),
      id: current.id,
      revision: Number(current.revision || 0) + 1,
      updatedAt: Date.now(),
      expiresAt: patch?.expiresAt || current.expiresAt || Date.now() + this.retentionMs,
      leaseOwner: current.leaseOwner || null,
      leaseUntil: current.leaseUntil || null,
      fencingToken: Number(current.fencingToken || 0),
    }, this.retentionMs);
    this.records.set(current.id, next);
    this.stats.updated++;
    return clone(next);
  }

  async claim(id, owner, options = {}) {
    const current = this.records.get(String(id));
    if (!current) return null;
    const now = Number(options.now || Date.now());
    if (activeLease(current, now) && current.leaseOwner !== owner) {
      this.stats.claimRejected++;
      return null;
    }
    const next = {
      ...current,
      leaseOwner: String(owner),
      leaseUntil: now + Math.max(1, Number(options.ttlMs) || 30_000),
      fencingToken: Number(current.fencingToken || 0) + 1,
      revision: Number(current.revision || 0) + 1,
      updatedAt: now,
    };
    this.records.set(current.id, next);
    this.stats.claimed++;
    return clone(next);
  }

  async renewClaim(id, owner, fencingToken, options = {}) {
    const current = this.records.get(String(id));
    if (!current || current.leaseOwner !== String(owner) || Number(current.fencingToken) !== Number(fencingToken)) {
      return false;
    }
    const now = Number(options.now || Date.now());
    current.leaseUntil = now + Math.max(1, Number(options.ttlMs) || 30_000);
    current.updatedAt = now;
    this.stats.renewed++;
    return true;
  }

  async releaseClaim(id, owner, fencingToken) {
    const current = this.records.get(String(id));
    if (!current || current.leaseOwner !== String(owner) || Number(current.fencingToken) !== Number(fencingToken)) {
      return false;
    }
    current.leaseOwner = null;
    current.leaseUntil = null;
    current.updatedAt = Date.now();
    this.stats.released++;
    return true;
  }

  async recoverable(options = {}) {
    this.prune();
    const now = Number(options.now || Date.now());
    const states = new Set(options.states || ['running', 'compensating']);
    const limit = Math.max(1, Number(options.limit) || 100);
    const values = [...this.records.values()]
      .filter((record) => states.has(record.state) && !activeLease(record, now))
      .sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0))
      .slice(0, limit)
      .map(clone);
    this.stats.recovered += values.length;
    return values;
  }

  async list(options = {}) {
    this.prune();
    let values = [...this.records.values()];
    if (options.name) values = values.filter((entry) => entry.name === options.name);
    if (options.state) values = values.filter((entry) => entry.state === options.state);
    values.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    this.stats.listed++;
    return values.slice(0, Math.max(1, Number(options.limit) || values.length)).map(clone);
  }

  async delete(id) {
    const deleted = this.records.delete(String(id));
    if (deleted) this.stats.deleted++;
    return deleted;
  }

  prune(now = Date.now()) {
    for (const [id, record] of this.records) {
      if (record.expiresAt && record.expiresAt <= now && !activeLease(record, now)) {
        this.records.delete(id);
      }
    }
  }

  snapshot() {
    this.prune();
    return {
      driver: 'memory',
      workflows: this.records.size,
      maxEntries: this.maxEntries,
      retentionMs: this.retentionMs,
      stats: { ...this.stats },
    };
  }

  async close() { this.records.clear(); }
}

function normalizeRecord(record, retentionMs) {
  const now = Date.now();
  return {
    ...clone(record),
    id: String(record.id),
    revision: Number(record.revision || 0),
    fencingToken: Number(record.fencingToken || 0),
    leaseOwner: record.leaseOwner || null,
    leaseUntil: record.leaseUntil == null ? null : Number(record.leaseUntil),
    createdAt: Number(record.createdAt || now),
    updatedAt: Number(record.updatedAt || now),
    expiresAt: Number(record.expiresAt || now + retentionMs),
  };
}
function activeLease(record, now = Date.now()) {
  return Boolean(record?.leaseOwner && Number(record.leaseUntil || 0) > now);
}
function assertRevision(record, options, stats) {
  if (options.expectedRevision == null) return;
  if (Number(record.revision) === Number(options.expectedRevision)) return;
  stats.conflicts++;
  throw revisionConflict();
}
function assertClaim(record, options, stats) {
  if (options.owner == null && options.fencingToken == null) return;
  if (
    record.leaseOwner === String(options.owner)
    && Number(record.fencingToken) === Number(options.fencingToken)
  ) return;
  stats.conflicts++;
  throw leaseLost();
}
function clone(value) { return structuredClone(value); }
function workflowExists(id) {
  return Object.assign(new Error(`Workflow '${id}' already exists.`), {
    code: 'MICROSERVICE_WORKFLOW_EXISTS',
  });
}
function capacityError() {
  return Object.assign(new Error('All workflow records are actively leased.'), {
    code: 'MICROSERVICE_WORKFLOW_CAPACITY',
    retryable: true,
  });
}
function revisionConflict() {
  return Object.assign(new Error('Workflow revision conflict.'), {
    code: 'MICROSERVICE_WORKFLOW_REVISION_CONFLICT',
    retryable: true,
  });
}
function leaseLost() {
  return Object.assign(new Error('Workflow ownership lease was lost.'), {
    code: 'MICROSERVICE_WORKFLOW_LEASE_LOST',
    retryable: true,
  });
}

export default MemoryWorkflowStore;
