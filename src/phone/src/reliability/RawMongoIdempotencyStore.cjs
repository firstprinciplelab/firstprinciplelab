'use strict';

const { serializeForStore } = require('../support/utilities.cjs');

function duplicateKey(error) {
  return error?.code === 11000 || /duplicate/i.test(error?.message || '');
}

class RawMongoIdempotencyStore {
  constructor(collection, options = {}) {
    if (!collection) throw new TypeError('RawMongo idempotency store requires a collection.');
    this.collection = collection;
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 24 * 60 * 60 * 1000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 120_000));
    this.collectionName = options.collectionName || collection.name || 'phone_idempotency';
  }

  async get(key) {
    const record = await this.collection.findOne({
      _id: String(key),
      expires_at: { $gt: new Date() },
    });
    return record ? this._record(record) : null;
  }

  async inspect(key) {
    return this.get(key);
  }

  async set(key, value, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const now = new Date();
    const record = value?.state
      ? serializeForStore(value)
      : {
          state: 'fulfilled',
          value: serializeForStore(value),
          completedAt: now.getTime(),
        };

    await this.collection.updateOne(
      { _id: String(key) },
      {
        $set: {
          ...record,
          updated_at: now,
          expires_at: new Date(now.getTime() + duration),
        },
        $unset: { owner: '', started_at: '' },
      },
      { upsert: true },
    );
    return value;
  }

  async begin(key, owner, leaseMs = this.leaseMs) {
    const normalized = String(key);
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const now = new Date();
      // TTL indexes are asynchronous. Remove an expired record explicitly before
      // attempting the unique-key insert so an expired fulfilled result cannot
      // block a new operation while MongoDB waits for its TTL sweep.
      await this.collection.deleteOne({ _id: normalized, expires_at: { $lte: now } });

      const pending = {
        _id: normalized,
        state: 'pending',
        owner: String(owner),
        started_at: now,
        updated_at: now,
        expires_at: new Date(now.getTime() + duration),
      };

      try {
        await this.collection.insertOne(pending);
        return { acquired: true, record: this._record(pending) };
      } catch (error) {
        if (!duplicateKey(error)) throw error;
      }

      const current = await this.get(normalized);
      if (current) return { acquired: false, record: current };
    }

    return { acquired: false, record: null };
  }

  async complete(key, owner, value, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const now = new Date();
    const result = await this.collection.updateOne(
      {
        _id: String(key),
        state: 'pending',
        owner: String(owner),
        expires_at: { $gt: now },
      },
      {
        $set: {
          state: 'fulfilled',
          value: serializeForStore(value),
          completed_at: now,
          updated_at: now,
          expires_at: new Date(now.getTime() + duration),
        },
        $unset: { owner: '', started_at: '' },
      },
    );
    return Number(result?.modifiedCount ?? result?.matchedCount ?? 0) > 0;
  }

  async extend(key, owner, leaseMs = this.leaseMs) {
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));
    const now = new Date();
    const result = await this.collection.updateOne(
      {
        _id: String(key),
        state: 'pending',
        owner: String(owner),
        expires_at: { $gt: now },
      },
      {
        $set: {
          updated_at: now,
          expires_at: new Date(now.getTime() + duration),
        },
      },
    );
    return Number(result?.modifiedCount ?? result?.matchedCount ?? 0) > 0;
  }

  async release(key, owner) {
    const result = await this.collection.deleteOne({
      _id: String(key),
      state: 'pending',
      owner: String(owner),
    });
    return Number(result?.deletedCount || 0) > 0;
  }

  async delete(key) {
    return Number((await this.collection.deleteOne({ _id: String(key) }))?.deletedCount || 0) > 0;
  }

  _record(record) {
    return {
      state: record.state,
      owner: record.owner || null,
      value: serializeForStore(record.value),
      startedAt: record.started_at?.getTime?.() || record.startedAt || null,
      completedAt: record.completed_at?.getTime?.() || record.completedAt || null,
      expiresAt: record.expires_at?.getTime?.() || record.expiresAt || null,
    };
  }

  snapshot() {
    return {
      type: 'rawmongo',
      collection: this.collectionName,
      ttlMs: this.ttlMs,
      leaseMs: this.leaseMs,
    };
  }

  async close() {}
}

module.exports = { RawMongoIdempotencyStore };
