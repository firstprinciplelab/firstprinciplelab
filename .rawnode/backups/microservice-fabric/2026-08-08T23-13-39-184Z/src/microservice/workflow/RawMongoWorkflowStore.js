'use strict';

/** Durable optimistic workflow store backed by RawMongo. */
export class RawMongoWorkflowStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoWorkflowStore requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_workflows';
    this.collection = resolveCollection(database, this.collectionName);
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 30 * 86_400_000);
    this.stats = { created: 0, read: 0, updated: 0, conflicts: 0, deleted: 0, listed: 0 };
  }

  async create(record) {
    const value = toStorageRecord(record, this.retentionMs);
    await this.collection.insertOne(value);
    this.stats.created++;
    return fromStorageRecord(value);
  }

  async get(id) {
    const value = await this.collection.findOne({ id: String(id) });
    this.stats.read++;
    return fromStorageRecord(value);
  }

  async update(id, patch, options = {}) {
    const filter = { id: String(id) };
    if (options.expectedRevision != null) filter.revision = Number(options.expectedRevision);
    const normalizedPatch = toStoragePatch(patch, this.retentionMs);
    delete normalizedPatch.id;
    delete normalizedPatch.revision;
    delete normalizedPatch.createdAt;
    const result = await this.collection.findOneAndUpdate(
      filter,
      { $set: { ...normalizedPatch, updatedAt: new Date() }, $inc: { revision: 1 } },
      { returnDocument: 'after' },
    );
    const value = result?.value ?? result;
    if (!value && options.expectedRevision != null) {
      this.stats.conflicts++;
      const error = new Error('Workflow revision conflict.');
      error.code = 'MICROSERVICE_WORKFLOW_REVISION_CONFLICT';
      error.retryable = true;
      throw error;
    }
    if (value) this.stats.updated++;
    return fromStorageRecord(value);
  }

  async list(options = {}) {
    const filter = {};
    if (options.name) filter.name = String(options.name);
    if (options.state) filter.state = String(options.state);
    const cursor = this.collection.find?.(filter);
    const values = await cursor?.sort?.({ updatedAt: -1 })?.limit?.(Math.max(1, Number(options.limit) || 100))?.toArray?.() || [];
    this.stats.listed++;
    return values.map(fromStorageRecord);
  }

  async delete(id) {
    const result = await this.collection.deleteOne?.({ id: String(id) });
    const deleted = Number(result?.deletedCount ?? result?.result?.n ?? 0) > 0;
    if (deleted) this.stats.deleted++;
    return deleted;
  }

  snapshot() {
    return { driver: 'rawmongo', collection: this.collectionName, retentionMs: this.retentionMs, stats: { ...this.stats } };
  }

  async close() {}
}

function toStorageRecord(record, retentionMs) {
  const now = Date.now();
  return {
    ...structuredClone(record),
    id: String(record.id),
    revision: Number(record.revision || 0),
    createdAt: toDate(record.createdAt, now),
    updatedAt: toDate(record.updatedAt, now),
    expiresAt: toDate(record.expiresAt, now + retentionMs),
  };
}

function toStoragePatch(patch = {}, retentionMs) {
  const value = structuredClone(patch || {});
  if ('createdAt' in value) value.createdAt = toDate(value.createdAt, Date.now());
  if ('updatedAt' in value) value.updatedAt = toDate(value.updatedAt, Date.now());
  if ('expiresAt' in value) value.expiresAt = toDate(value.expiresAt, Date.now() + retentionMs);
  return value;
}

function fromStorageRecord(record) {
  if (!record) return null;
  const value = structuredClone(record);
  if (value.createdAt instanceof Date) value.createdAt = value.createdAt.getTime();
  if (value.updatedAt instanceof Date) value.updatedAt = value.updatedAt.getTime();
  if (value.expiresAt instanceof Date) value.expiresAt = value.expiresAt.getTime();
  if (value.completedAt instanceof Date) value.completedAt = value.completedAt.getTime();
  if (value.failedAt instanceof Date) value.failedAt = value.failedAt.getTime();
  return value;
}

function toDate(value, fallback) {
  if (value instanceof Date) return value;
  const number = Number(value);
  return new Date(Number.isFinite(number) && number > 0 ? number : fallback);
}

function resolveCollection(database, name) {
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.db === 'function') return database.db().collection(name);
  if (database[name]) return database[name];
  throw new TypeError(`RawMongo database cannot resolve collection '${name}'.`);
}

export default RawMongoWorkflowStore;
