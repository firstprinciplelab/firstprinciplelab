'use strict';

/** Durable inbox deduplication backed by RawMongo. */
export class RawMongoInbox {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoInbox requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_inbox';
    this.collection = resolveCollection(database, this.collectionName);
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.stats = { admitted: 0, duplicates: 0, completed: 0, failed: 0 };
  }

  async begin(id, metadata = {}) {
    const now = Date.now();
    try {
      await this.collection.insertOne({
        message_id: String(id),
        service: metadata.service || null,
        operation: metadata.operation || null,
        correlation_id: metadata.correlationId || null,
        state: 'processing',
        metadata,
        created_at: new Date(now),
        updated_at: new Date(now),
        expires_at: new Date(now + this.ttlMs),
      });
      this.stats.admitted++;
      return true;
    } catch (error) {
      if (!duplicateKey(error)) throw error;
      this.stats.duplicates++;
      return false;
    }
  }

  async get(id) {
    return await this.collection.findOne({ message_id: String(id) });
  }

  async complete(id, result = null) {
    const now = Date.now();
    const value = await this.collection.updateOne(
      { message_id: String(id) },
      { $set: { state: 'completed', result, completed_at: new Date(now), updated_at: new Date(now), expires_at: new Date(now + this.ttlMs) } },
    );
    const updated = matchedCount(value) > 0;
    if (updated) this.stats.completed++;
    return updated;
  }

  async fail(id, error = null, options = {}) {
    this.stats.failed++;
    if (options.retain !== true) {
      const value = await this.collection.deleteOne({ message_id: String(id) });
      return deletedCount(value) > 0;
    }
    const now = Date.now();
    const value = await this.collection.updateOne(
      { message_id: String(id) },
      { $set: { state: 'failed', error: { code: error?.code || null, message: error?.message || String(error) }, failed_at: new Date(now), updated_at: new Date(now), expires_at: new Date(now + this.ttlMs) } },
    );
    return matchedCount(value) > 0;
  }

  snapshot() { return { driver: 'rawmongo', collection: this.collectionName, ttlMs: this.ttlMs, stats: { ...this.stats } }; }
  async close() {}
}

function resolveCollection(database, name) {
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.db === 'function') return database.db().collection(name);
  if (database[name]) return database[name];
  throw new TypeError(`RawMongo database cannot resolve collection '${name}'.`);
}
function duplicateKey(error) { return error?.code === 11000 || /duplicate\s+key/i.test(error?.message || ''); }
function matchedCount(result) { return Number(result?.matchedCount ?? result?.result?.n ?? 0); }
function deletedCount(result) { return Number(result?.deletedCount ?? result?.result?.n ?? 0); }

export default RawMongoInbox;
