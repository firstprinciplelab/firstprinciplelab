'use strict';

import { PhoneJob } from './PhoneJob.mjs';
import { PhoneConfigurationError } from '../errors/index.mjs';

export class RawMongoQueueStore {
  constructor(collection, options = {}) { if (!collection) throw new PhoneConfigurationError('RawMongo queue store requires a collection'); this.collection = collection; this.leaseMs = Math.max(1000, Number(options.leaseMs) || 30_000); }
  async enqueue(data) { const job = data instanceof PhoneJob ? data : new PhoneJob(data); await this.collection.insertOne(job.toJSON()); return job; }
  async claim(options = {}) {
    const out = []; const now = new Date(options.now || Date.now()); const count = Math.max(1, Number(options.count) || 1);
    for (let i = 0; i < count; i++) {
      const result = await this.collection.findOneAndUpdate({ status: 'pending', availableAt: { $lte: now } }, { $set: { status: 'processing', workerId: options.workerId || `worker-${process.pid}`, leaseUntil: new Date(now.getTime() + (options.leaseMs || this.leaseMs)), updatedAt: now } }, { sort: { priority: -1, availableAt: 1, createdAt: 1 }, returnDocument: 'after' });
      const doc = result?.value || result; if (!doc) break; out.push(new PhoneJob(doc));
    }
    return out;
  }
  async ack(id) { const result = await this.collection.deleteOne({ id: String(id) }); return result?.deletedCount || 0; }
  async fail(id, error, options = {}) { const current = await this.collection.findOne({ id: String(id) }); if (!current) return null; const attempts = Number(current.attempts || 0) + 1; if (attempts >= Number(current.maxAttempts || 5)) { await this.collection.updateOne({ id: String(id) }, { $set: { status: 'dead', attempts, lastError: { message: error?.message || String(error), code: error?.code || null, at: new Date() }, updatedAt: new Date() }, $unset: { leaseUntil: '', workerId: '' } }); return { deadLettered: true }; } await this.collection.updateOne({ id: String(id) }, { $set: { status: 'pending', attempts, availableAt: new Date(options.availableAt || Date.now() + Math.min(60_000, 1000 * (2 ** (attempts - 1)))), lastError: { message: error?.message || String(error), code: error?.code || null, at: new Date() }, updatedAt: new Date() }, $unset: { leaseUntil: '', workerId: '' } }); return { retry: true }; }
  async get(id) { const doc = await this.collection.findOne({ id: String(id) }); return doc ? new PhoneJob(doc) : null; }
  async cancel(id) { const result = await this.collection.updateOne({ id: String(id), status: { $in: ['pending', 'processing'] } }, { $set: { status: 'cancelled', updatedAt: new Date() } }); return !!result?.modifiedCount; }
  async list(options = {}) { const cursor = this.collection.find(options.status ? { status: options.status } : {}).sort({ createdAt: -1 }).limit(options.limit || 100); const docs = await cursor.toArray(); return docs.map((doc) => new PhoneJob(doc)); }
  async retryDead(id) { const result = await this.collection.updateOne({ id: String(id), status: 'dead' }, { $set: { status: 'pending', attempts: 0, availableAt: new Date(), updatedAt: new Date() }, $unset: { lastError: '', leaseUntil: '', workerId: '' } }); return !!result?.modifiedCount; }
  async stats() { const rows = await this.collection.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).toArray(); return Object.fromEntries(rows.map((row) => [row._id, row.count])); }
}
export default RawMongoQueueStore;
