"use strict";

const { QueueFullError } = require('../errors/index.cjs');
const { serializeForStore } = require('../support/utilities.cjs');

class MemoryOutboxStore {
  constructor(options = {}) {
    this.maxRecords = Math.max(1, Number(options.maxRecords || 100_000));
    this.records = new Map();
  }

  async insert(record) {
    if (this.records.size >= this.maxRecords && !this.records.has(record.id)) {
      throw new QueueFullError('Phone outbox capacity exceeded.', { code: 'PHONE_OUTBOX_FULL' });
    }
    const saved = serializeForStore(record);
    this.records.set(saved.id, saved);
    return serializeForStore(saved);
  }

  async reserve(options = {}) {
    const now = Date.now();
    const limit = Math.max(1, Number(options.limit || 100));
    const leaseMs = Math.max(1000, Number(options.leaseMs || 60_000));
    const records = Array.from(this.records.values())
      .filter((record) => (record.status === 'pending' && Number(record.availableAt) <= now) || (record.status === 'reserved' && Number(record.leaseUntil) <= now))
      .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
      .slice(0, limit);

    for (const record of records) {
      record.status = 'reserved';
      record.leaseUntil = now + leaseMs;
      record.workerId = options.workerId || null;
      record.attempts = Number(record.attempts || 0) + 1;
      record.updatedAt = now;
      this.records.set(record.id, record);
    }
    return serializeForStore(records);
  }

  async published(id, result) {
    const record = this.records.get(String(id));
    if (!record) return false;
    Object.assign(record, {
      status: 'published',
      result: serializeForStore(result),
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      leaseUntil: 0,
      workerId: null,
    });
    return true;
  }

  async failed(id, error, options = {}) {
    const record = this.records.get(String(id));
    if (!record) return false;
    record.lastError = {
      name: error?.name || 'Error',
      code: error?.code || null,
      message: String(error?.message || error),
      at: Date.now(),
    };
    record.updatedAt = Date.now();
    record.leaseUntil = 0;
    record.workerId = null;
    if (Number(record.attempts || 0) >= Number(options.maxAttempts || record.maxAttempts || 10)) {
      record.status = 'failed';
    } else {
      record.status = 'pending';
      record.availableAt = Number(options.retryAt || Date.now());
    }
    return true;
  }

  async get(id) {
    const record = this.records.get(String(id));
    return record ? serializeForStore(record) : null;
  }

  async list(options = {}) {
    let values = Array.from(this.records.values());
    if (options.status) values = values.filter((record) => record.status === options.status);
    return serializeForStore(values.slice(0, Math.max(1, Number(options.limit || 1000))));
  }

  snapshot() {
    const statuses = Object.create(null);
    for (const record of this.records.values()) statuses[record.status] = (statuses[record.status] || 0) + 1;
    return { type: 'memory', records: this.records.size, maxRecords: this.maxRecords, statuses };
  }

  async close() { this.records.clear(); }
}

module.exports = { MemoryOutboxStore };
