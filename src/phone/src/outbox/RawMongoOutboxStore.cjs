"use strict";

const { serializeForStore } = require('../support/utilities.cjs');

class RawMongoOutboxStore {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('RawMongoOutboxStore requires a collection.');
    this.collection = collection;
    this.options = options;
  }

  async insert(record, options = {}) {
    await this.collection.insertOne(serializeForStore(record), options.transaction ? { session: options.transaction } : undefined);
    return record;
  }

  async reserve(options = {}) {
    const output = [];
    const now = new Date();
    const limit = Math.max(1, Number(options.limit || 100));
    const leaseUntil = new Date(Date.now() + Math.max(1000, Number(options.leaseMs || 60_000)));
    for (let index = 0; index < limit; index++) {
      const result = await this.collection.findOneAndUpdate(
        { $or: [{ status: 'pending', availableAt: { $lte: now } }, { status: 'reserved', leaseUntil: { $lte: now } }] },
        { $set: { status: 'reserved', leaseUntil, workerId: options.workerId || null, updatedAt: now }, $inc: { attempts: 1 } },
        { sort: { createdAt: 1 }, returnDocument: 'after' },
      );
      const value = result?.value || result;
      if (!value) break;
      output.push(value);
    }
    return output;
  }

  async published(id, result) {
    const response = await this.collection.updateOne(
      { id: String(id) },
      { $set: { status: 'published', result: serializeForStore(result), publishedAt: new Date(), updatedAt: new Date(), leaseUntil: null, workerId: null } },
    );
    return Number(response?.modifiedCount || response?.nModified || 0) > 0;
  }

  async failed(id, error, options = {}) {
    const record = await this.collection.findOne({ id: String(id) });
    if (!record) return false;
    const exhausted = Number(record.attempts || 0) >= Number(options.maxAttempts || record.maxAttempts || 10);
    const update = {
      status: exhausted ? 'failed' : 'pending',
      lastError: { name: error?.name || 'Error', code: error?.code || null, message: String(error?.message || error), at: new Date() },
      updatedAt: new Date(),
      leaseUntil: null,
      workerId: null,
    };
    if (!exhausted) update.availableAt = new Date(options.retryAt || Date.now());
    await this.collection.updateOne({ id: String(id) }, { $set: update });
    return true;
  }

  get(id) { return this.collection.findOne({ id: String(id) }); }
  async list(options = {}) {
    const query = options.status ? { status: options.status } : {};
    const cursor = this.collection.find(query).sort({ createdAt: 1 }).limit(Number(options.limit || 1000));
    return typeof cursor.toArray === 'function' ? cursor.toArray() : cursor;
  }
  snapshot() { return { type: 'rawmongo' }; }
  async close() {}
}

module.exports = { RawMongoOutboxStore };
