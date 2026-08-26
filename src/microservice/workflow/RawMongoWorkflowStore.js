'use strict';

/** Durable optimistic workflow store with renewable RawMongo ownership leases. */
export class RawMongoWorkflowStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoWorkflowStore requires a database.');
    this.database = database;
    this.collectionName = options.collection || 'microservice_workflows';
    this.collection = resolveCollection(database, this.collectionName);
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 30 * 86_400_000);
    this.stats = {
      created: 0,
      read: 0,
      updated: 0,
      conflicts: 0,
      claimed: 0,
      claimRejected: 0,
      renewed: 0,
      released: 0,
      recovered: 0,
      deleted: 0,
      listed: 0,
    };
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
    if (options.owner != null) filter.leaseOwner = String(options.owner);
    if (options.fencingToken != null) filter.fencingToken = Number(options.fencingToken);

    const normalizedPatch = toStoragePatch(patch, this.retentionMs);
    for (const key of [
      'id',
      'revision',
      'createdAt',
      'leaseOwner',
      'leaseUntil',
      'fencingToken',
    ]) delete normalizedPatch[key];

    const result = await this.collection.findOneAndUpdate(
      filter,
      {
        $set: { ...normalizedPatch, updatedAt: new Date() },
        $inc: { revision: 1 },
      },
      { returnDocument: 'after' },
    );
    const value = result?.value ?? result;
    if (!value && (
      options.expectedRevision != null
      || options.owner != null
      || options.fencingToken != null
    )) {
      this.stats.conflicts++;
      throw options.owner != null ? workflowLeaseLost() : revisionConflict();
    }
    if (value) this.stats.updated++;
    return fromStorageRecord(value);
  }

  async claim(id, owner, options = {}) {
    const now = Number(options.now || Date.now());
    const ttlMs = Math.max(1, Number(options.ttlMs) || 30_000);
    const ownerValue = String(owner);
    const result = await this.collection.findOneAndUpdate(
      {
        id: String(id),
        $or: [
          { leaseOwner: ownerValue },
          { leaseOwner: null },
          { leaseOwner: { $exists: false } },
          { leaseUntil: null },
          { leaseUntil: { $exists: false } },
          { leaseUntil: { $lte: new Date(now) } },
        ],
      },
      {
        $set: {
          leaseOwner: ownerValue,
          leaseUntil: new Date(now + ttlMs),
          updatedAt: new Date(now),
        },
        $inc: { fencingToken: 1, revision: 1 },
      },
      { returnDocument: 'after' },
    );
    const value = result?.value ?? result;
    if (!value) {
      this.stats.claimRejected++;
      return null;
    }
    this.stats.claimed++;
    return fromStorageRecord(value);
  }

  async renewClaim(id, owner, fencingToken, options = {}) {
    const now = Number(options.now || Date.now());
    const ttlMs = Math.max(1, Number(options.ttlMs) || 30_000);
    const result = await this.collection.updateOne(
      {
        id: String(id),
        leaseOwner: String(owner),
        fencingToken: Number(fencingToken),
        leaseUntil: { $gt: new Date(now) },
      },
      {
        $set: {
          leaseUntil: new Date(now + ttlMs),
          updatedAt: new Date(now),
        },
      },
    );
    const renewed = matchedCount(result) === 1;
    if (renewed) this.stats.renewed++;
    return renewed;
  }

  async releaseClaim(id, owner, fencingToken) {
    const result = await this.collection.updateOne(
      {
        id: String(id),
        leaseOwner: String(owner),
        fencingToken: Number(fencingToken),
      },
      {
        $set: { leaseOwner: null, leaseUntil: null, updatedAt: new Date() },
      },
    );
    const released = matchedCount(result) === 1;
    if (released) this.stats.released++;
    return released;
  }

  async recoverable(options = {}) {
    const now = Number(options.now || Date.now());
    const states = options.states || ['running', 'compensating'];
    const filter = {
      state: { $in: states.map(String) },
      $or: [
        { leaseOwner: null },
        { leaseOwner: { $exists: false } },
        { leaseUntil: null },
        { leaseUntil: { $exists: false } },
        { leaseUntil: { $lte: new Date(now) } },
      ],
    };
    const cursor = this.collection.find?.(filter);
    const values = await cursor
      ?.sort?.({ updatedAt: 1 })
      ?.limit?.(Math.max(1, Number(options.limit) || 100))
      ?.toArray?.() || [];
    this.stats.recovered += values.length;
    return values.map(fromStorageRecord);
  }

  async list(options = {}) {
    const filter = {};
    if (options.name) filter.name = String(options.name);
    if (options.state) filter.state = String(options.state);
    const cursor = this.collection.find?.(filter);
    const values = await cursor
      ?.sort?.({ updatedAt: -1 })
      ?.limit?.(Math.max(1, Number(options.limit) || 100))
      ?.toArray?.() || [];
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
    return {
      driver: 'rawmongo',
      collection: this.collectionName,
      retentionMs: this.retentionMs,
      distributedClaims: true,
      stats: { ...this.stats },
    };
  }

  async close() {}
}

function toStorageRecord(record, retentionMs) {
  const now = Date.now();
  return {
    ...structuredClone(record),
    id: String(record.id),
    revision: Number(record.revision || 0),
    fencingToken: Number(record.fencingToken || 0),
    leaseOwner: record.leaseOwner || null,
    leaseUntil: record.leaseUntil == null ? null : toDate(record.leaseUntil, now),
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
  if ('leaseUntil' in value && value.leaseUntil != null) value.leaseUntil = toDate(value.leaseUntil, Date.now());
  return value;
}

function fromStorageRecord(record) {
  if (!record) return null;
  const value = structuredClone(record);
  for (const key of [
    'createdAt',
    'updatedAt',
    'expiresAt',
    'completedAt',
    'failedAt',
    'deadlineAt',
    'leaseUntil',
  ]) {
    if (value[key] instanceof Date) value[key] = value[key].getTime();
  }
  return value;
}

function toDate(value, fallback) {
  if (value instanceof Date) return value;
  const number = Number(value);
  return new Date(Number.isFinite(number) && number > 0 ? number : fallback);
}
function matchedCount(result) {
  return Number(result?.matchedCount ?? result?.result?.n ?? (result?.value ? 1 : 0));
}
function revisionConflict() {
  return Object.assign(new Error('Workflow revision conflict.'), {
    code: 'MICROSERVICE_WORKFLOW_REVISION_CONFLICT',
    retryable: true,
  });
}
function workflowLeaseLost() {
  return Object.assign(new Error('Workflow ownership lease was lost.'), {
    code: 'MICROSERVICE_WORKFLOW_LEASE_LOST',
    retryable: true,
  });
}
function resolveCollection(database, name) {
  if (typeof database.collection === 'function') return database.collection(name);
  if (typeof database.db === 'function') return database.db().collection(name);
  if (database[name]) return database[name];
  throw new TypeError(`RawMongo database cannot resolve collection '${name}'.`);
}

export default RawMongoWorkflowStore;
