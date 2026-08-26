"use strict";

const { QueueFullError } = require('../errors/index.cjs');
const { createId, serializeForStore } = require('../support/utilities.cjs');

class RawMongoQueueStore {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('RawMongo queue collection is required.');
    this.collection = collection;
    this.maxItems = Number(options.maxItems || 1_000_000);
    this.maxAttempts = Number(options.maxAttempts || 8);
    this.leaseMs = Number(options.leaseMs || 30_000);
  }

  async enqueue(payload, options = {}) {
    if (typeof this.collection.countDocuments === 'function' && await this.collection.countDocuments({ status: { $in: ['pending', 'processing'] } }) >= this.maxItems) throw new QueueFullError();
    const now = new Date();
    const job = { id: options.id || createId('phone_job'), payload: serializeForStore(payload), status: 'pending', priority: Number(options.priority || 0), available_at: new Date(options.availableAt || Date.now()), attempts: Number(options.attempts || 0), max_attempts: Number(options.maxAttempts || this.maxAttempts), lease_until: null, lease_owner: null, tenant_id: options.tenantId || null, created_at: now, updated_at: now };
    await this.collection.insertOne(job);
    return job;
  }

  async claim(options = {}) {
    const limit = Math.max(1, Number(options.limit || 1));
    const owner = options.owner || `worker:${process.pid}`;
    const jobs = [];
    for (let index = 0; index < limit; index++) {
      const now = new Date();
      const result = await this.collection.findOneAndUpdate(
        { $or: [{ status: 'pending', available_at: { $lte: now } }, { status: 'processing', lease_until: { $lte: now } }] },
        { $set: { status: 'processing', lease_owner: owner, lease_until: new Date(Date.now() + Number(options.leaseMs || this.leaseMs)), updated_at: now } },
        { sort: { priority: -1, available_at: 1, created_at: 1 }, returnDocument: 'after' },
      );
      const value = result?.value || result;
      if (!value) break;
      jobs.push(value);
    }
    return jobs;
  }

  async ack(id, owner = null) { const query = { id: String(id) }; if (owner) query.lease_owner = owner; return (await this.collection.deleteOne(query)).deletedCount > 0; }
  async fail(id, error, options = {}) {
    const query = { id: String(id) };
    const current = await this.collection.findOne?.(query);
    const attempts = Number(current?.attempts || 0) + 1;
    const dead = attempts >= Number(current?.max_attempts || this.maxAttempts) || options.deadLetter === true;
    const update = dead
      ? { $set: { status: 'failed', attempts, lease_owner: null, lease_until: null, last_error: safe(error), updated_at: new Date() } }
      : { $set: { status: 'pending', attempts, available_at: new Date(Date.now() + Number(options.delayMs || 500 * Math.pow(2, attempts - 1))), lease_owner: null, lease_until: null, last_error: safe(error), updated_at: new Date() } };
    await this.collection.updateOne(query, update);
    return { deadLettered: dead };
  }
  snapshot() { return { type: 'rawmongo', collection: this.collection.name || null }; }
  async close() {}
}
function safe(error) { return { code: error?.code || null, message: error?.message || String(error), at: new Date() }; }
module.exports = { RawMongoQueueStore };
