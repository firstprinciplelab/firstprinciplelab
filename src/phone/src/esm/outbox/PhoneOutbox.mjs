
'use strict';

import { createId, safeClone } from '../support/utilities.mjs';
import { QueueFullError } from '../errors/PhoneError.mjs';
import { PHONE_EVENTS } from '../events/PhoneEvents.mjs';

export class MemoryOutboxStore {
  constructor(options = {}) { this.maxRecords = Math.max(1, Number(options.maxRecords || 100_000)); this.records = new Map(); }
  async insert(record) {
    if (this.records.size >= this.maxRecords) throw new QueueFullError('Phone outbox capacity exceeded', { code: 'PHONE_OUTBOX_FULL' });
    this.records.set(record.id, safeClone(record)); return safeClone(record);
  }
  async reserve(options = {}) {
    const now = Date.now(); const limit = Math.max(1, Number(options.limit || 100)); const leaseMs = Math.max(1000, Number(options.leaseMs || 60_000));
    const records = Array.from(this.records.values()).filter((record) => (record.status === 'pending' && record.availableAt <= now) || (record.status === 'reserved' && record.leaseUntil <= now)).sort((a, b) => a.createdAt - b.createdAt).slice(0, limit);
    for (const record of records) { record.status = 'reserved'; record.leaseUntil = now + leaseMs; record.workerId = options.workerId || null; record.attempts += 1; record.updatedAt = now; this.records.set(record.id, record); }
    return safeClone(records);
  }
  async published(id, result) { const record = this.records.get(String(id)); if (!record) return false; Object.assign(record, { status: 'published', result: safeClone(result), publishedAt: Date.now(), updatedAt: Date.now(), leaseUntil: 0, workerId: null }); return true; }
  async failed(id, error, options = {}) { const record = this.records.get(String(id)); if (!record) return false; record.lastError = { name: error?.name, code: error?.code, message: error?.message || String(error), at: Date.now() }; record.updatedAt = Date.now(); record.leaseUntil = 0; record.workerId = null; if (record.attempts >= Number(options.maxAttempts || record.maxAttempts || 10)) record.status = 'failed'; else { record.status = 'pending'; record.availableAt = Number(options.retryAt || Date.now()); } return true; }
  async get(id) { const record = this.records.get(String(id)); return record ? safeClone(record) : null; }
  async list(options = {}) { let values = Array.from(this.records.values()); if (options.status) values = values.filter((record) => record.status === options.status); return safeClone(values.slice(0, Number(options.limit || 1000))); }
  snapshot() { const statuses = {}; for (const record of this.records.values()) statuses[record.status] = (statuses[record.status] || 0) + 1; return { type: 'memory', records: this.records.size, maxRecords: this.maxRecords, statuses }; }
  async close() { this.records.clear(); }
}

export class RawMongoOutboxStore {
  constructor(collection, options = {}) { if (!collection) throw new TypeError('RawMongoOutboxStore requires a collection'); this.collection = collection; this.prefix = options.prefix || 'phone_outbox'; }
  async insert(record, options = {}) { await this.collection.insertOne(safeClone(record), options.transaction ? { session: options.transaction } : undefined); return record; }
  async reserve(options = {}) {
    const output = []; const now = new Date(); const limit = Math.max(1, Number(options.limit || 100)); const leaseUntil = new Date(Date.now() + Math.max(1000, Number(options.leaseMs || 60_000)));
    for (let index = 0; index < limit; index++) {
      const result = await this.collection.findOneAndUpdate({ $or: [{ status: 'pending', availableAt: { $lte: now } }, { status: 'reserved', leaseUntil: { $lte: now } }] }, { $set: { status: 'reserved', leaseUntil, workerId: options.workerId || null, updatedAt: now }, $inc: { attempts: 1 } }, { sort: { createdAt: 1 }, returnDocument: 'after' });
      const value = result?.value || result; if (!value) break; output.push(value);
    }
    return output;
  }
  async published(id, result) { const response = await this.collection.updateOne({ id: String(id) }, { $set: { status: 'published', result: safeClone(result), publishedAt: new Date(), updatedAt: new Date(), leaseUntil: null, workerId: null } }); return Number(response?.modifiedCount || response?.nModified || 0) > 0; }
  async failed(id, error, options = {}) { const record = await this.collection.findOne({ id: String(id) }); if (!record) return false; const failed = Number(record.attempts || 0) >= Number(options.maxAttempts || record.maxAttempts || 10); const update = { status: failed ? 'failed' : 'pending', lastError: { name: error?.name, code: error?.code, message: error?.message || String(error), at: new Date() }, updatedAt: new Date(), leaseUntil: null, workerId: null }; if (!failed) update.availableAt = new Date(options.retryAt || Date.now()); await this.collection.updateOne({ id: String(id) }, { $set: update }); return true; }
  async get(id) { return this.collection.findOne({ id: String(id) }); }
  async list(options = {}) { const query = options.status ? { status: options.status } : {}; const cursor = this.collection.find(query).sort({ createdAt: 1 }).limit(Number(options.limit || 1000)); return typeof cursor.toArray === 'function' ? cursor.toArray() : cursor; }
  snapshot() { return { type: 'rawmongo' }; }
  async close() {}
}

export class PhoneOutbox {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.store = options.store || new MemoryOutboxStore(options);
    this.queue = options.queue;
    this.events = options.events;
    this.metrics = options.metrics;
    this.leaseMs = Math.max(1000, Number(options.leaseMs || 60_000));
  }
  async record(message, options = {}) {
    const now = Date.now();
    const record = {
      id: options.id || createId('phone_outbox'), message: typeof message.toJSON === 'function' ? message.toJSON() : safeClone(message),
      status: 'pending', availableAt: Number(options.availableAt || message.scheduleAt || now), attempts: 0,
      maxAttempts: Math.max(1, Number(options.maxAttempts || 10)), leaseUntil: 0, workerId: null,
      metadata: safeClone(options.metadata || {}), lastError: null, result: null,
      createdAt: now, updatedAt: now, publishedAt: null,
    };
    const saved = await this.store.insert(record, options);
    this.metrics?.increment?.('outbox_records_total');
    await this.events?.dispatch?.(PHONE_EVENTS.OUTBOXED, { message, record: saved });
    return saved;
  }
  async flush(options = {}) {
    if (!this.queue?.enabled) throw new Error('Phone outbox requires an enabled queue');
    const records = await this.store.reserve({ limit: options.limit || 100, leaseMs: options.leaseMs || this.leaseMs, workerId: options.workerId });
    const output = [];
    for (const record of records) {
      try {
        const result = await this.queue.enqueue(record.message, { availableAt: record.availableAt, maxAttempts: record.maxAttempts, id: record.id });
        await this.store.published(record.id, result); output.push({ id: record.id, published: true, result });
      } catch (error) {
        await this.store.failed(record.id, error, { maxAttempts: record.maxAttempts, retryAt: Date.now() + Number(options.retryDelayMs || 1000) }); output.push({ id: record.id, published: false, error });
      }
    }
    this.metrics?.gauge?.('outbox_pending', this.store.snapshot?.().statuses?.pending || 0);
    return output;
  }
  get(id) { return this.store.get(id); }
  list(options) { return this.store.list(options); }
  snapshot() { return { enabled: this.enabled, store: this.store.snapshot?.() || null }; }
  async close() { await this.store.close?.(); }
}

export default PhoneOutbox;
