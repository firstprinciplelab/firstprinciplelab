'use strict';

import { randomId, redact } from '../support/safe.js';

/** Durable dead-letter operations backed by RawMongo. */
export class RawMongoDeadLetterStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoDeadLetterStore requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_dead_letters';
    this.collection = resolveCollection(database, this.collectionName);
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 30 * 86_400_000);
    this.stats = { added: 0, replayed: 0, removed: 0, replayFailed: 0 };
  }

  async add(input = {}) {
    const now = Date.now();
    const record = {
      id: String(input.id || randomId('dead')),
      service: input.service || null,
      operation: input.operation || null,
      correlation_id: input.envelope?.correlationId || input.correlationId || null,
      envelope: redact(input.envelope),
      error: redact(input.error),
      attempts: Number(input.attempts || 1),
      replay_state: 'pending',
      failed_at: new Date(now),
      updated_at: new Date(now),
      expires_at: new Date(now + Number(input.retentionMs || this.retentionMs)),
      metadata: redact(input.metadata || {}),
    };
    await this.collection.insertOne(record);
    this.stats.added++;
    return record;
  }

  async get(id) { return await this.collection.findOne({ id: String(id) }); }

  async list(options = {}) {
    const filter = {};
    if (options.service) filter.service = String(options.service);
    if (options.operation) filter.operation = String(options.operation);
    if (options.replayState) filter.replay_state = String(options.replayState);
    const cursor = this.collection.find(filter);
    return await cursor?.sort?.({ failed_at: -1 })?.limit?.(Math.max(1, Number(options.limit) || 100))?.toArray?.() || [];
  }

  async remove(id) {
    const result = await this.collection.deleteOne({ id: String(id) });
    const removed = Number(result?.deletedCount ?? result?.result?.n ?? 0) > 0;
    if (removed) this.stats.removed++;
    return removed;
  }

  async replay(id, handler) {
    const key = String(id);
    const now = new Date();
    const claimed = await this.collection.findOneAndUpdate(
      { id: key, replay_state: { $in: ['pending', 'failed'] } },
      { $set: { replay_state: 'replaying', replay_started_at: now, updated_at: now } },
      { returnDocument: 'after' },
    );
    const record = claimed?.value ?? claimed;
    if (!record?.id) return null;
    try {
      const value = await handler(record);
      this.stats.replayed++;
      if (value?.ok !== false) await this.remove(key);
      else await this.collection.updateOne({ id: key }, { $set: { replay_state: 'failed', replay_error: redact(value?.error), updated_at: new Date() } });
      return value;
    } catch (error) {
      this.stats.replayFailed++;
      await this.collection.updateOne({ id: key }, { $set: { replay_state: 'failed', replay_error: redact(error), updated_at: new Date() } });
      throw error;
    }
  }

  snapshot() { return { driver: 'rawmongo', collection: this.collectionName, retentionMs: this.retentionMs, stats: { ...this.stats } }; }
  async close() {}
}

function resolveCollection(database, name) {
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.db === 'function') return database.db().collection(name);
  if (database[name]) return database[name];
  throw new TypeError(`RawMongo database cannot resolve collection '${name}'.`);
}

export default RawMongoDeadLetterStore;
