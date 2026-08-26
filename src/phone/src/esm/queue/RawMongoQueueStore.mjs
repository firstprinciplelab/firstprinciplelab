
'use strict';

import { createId, safeClone } from '../support/utilities.mjs';

export class RawMongoQueueStore {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('RawMongoQueueStore requires a collection or repository');
    this.collection = collection;
    this.collectionName = options.collectionName || 'phone_outbox';
  }
  async enqueue(message, options = {}) {
    const now = new Date();
    const job = { id: options.id || createId('phone_job'), message: typeof message.toJSON === 'function' ? message.toJSON() : safeClone(message), status: 'pending', priority: Number(options.priority || 0), available_at: new Date(options.availableAt || now), attempts: 0, max_attempts: Number(options.maxAttempts || 5), lease_until: null, worker_id: null, created_at: now, updated_at: now };
    await this.collection.insertOne(job); return safeClone(job);
  }
  async reserve(options = {}) {
    const jobs = [];
    for (let i = 0; i < Math.max(1, Number(options.limit || 1)); i++) {
      const now = new Date(); const leaseUntil = new Date(Date.now() + Number(options.leaseMs || 30_000));
      const result = await this.collection.findOneAndUpdate({ $or: [{ status: 'pending', available_at: { $lte: now } }, { status: 'reserved', lease_until: { $lte: now } }] }, { $set: { status: 'reserved', lease_until: leaseUntil, worker_id: options.workerId || null, updated_at: now }, $inc: { attempts: 1 } }, { sort: { priority: -1, available_at: 1, created_at: 1 }, returnDocument: 'after' });
      const job = result?.value || result; if (!job) break; jobs.push(job);
    }
    return safeClone(jobs);
  }
  async ack(id, result = null) { await this.collection.updateOne({ id }, { $set: { status: 'completed', result: safeClone(result), completed_at: new Date(), updated_at: new Date(), lease_until: null, worker_id: null } }); return true; }
  async fail(jobOrId, error, options = {}) {
    const id = typeof jobOrId === 'object' ? jobOrId.id : jobOrId;
    const job = typeof jobOrId === 'object' ? jobOrId : await this.collection.findOne({ id });
    const failed = Number(job?.attempts || 0) >= Number(options.maxAttempts || job?.max_attempts || 5);
    await this.collection.updateOne({ id }, { $set: { status: failed ? 'failed' : 'pending', available_at: new Date(options.retryAt || Date.now()), last_error: { code: error?.code, message: error?.message || String(error), at: new Date() }, completed_at: failed ? new Date() : null, updated_at: new Date(), lease_until: null, worker_id: null } });
    return { ...job, status: failed ? 'failed' : 'pending' };
  }
  async get(id) { return this.collection.findOne({ id }); }
  snapshot() { return { type: 'rawmongo', collection: this.collectionName }; }
  async close() {}
}

export default RawMongoQueueStore;
