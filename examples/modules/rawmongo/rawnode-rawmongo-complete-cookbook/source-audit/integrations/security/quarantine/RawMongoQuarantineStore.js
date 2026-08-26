'use strict';

import { SecurityCapacityError, SecurityConfigurationError } from '../support/errors.js';

/**
 * Durable, multi-node quarantine store backed by a RawMongo-compatible
 * collection. Records are idempotent per tenant/type/fingerprint and expired
 * or explicitly released records are never returned as active quarantines.
 */
export class RawMongoQuarantineStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoQuarantineStore requires a database binding.');
    this.database = database;
    this.collectionName = options.collection || 'security_quarantine';
    this.name = options.name || 'rawmongo-quarantine';
    this.distributed = true;
    this.maxListLimit = Math.max(1, Math.min(100_000, Number(options.maxListLimit) || 10_000));
    this.stats = { puts: 0, gets: 0, deletes: 0, lists: 0, reactivated: 0, errors: 0 };
  }

  collection() {
    const db = typeof this.database.db === 'function' ? this.database.db() : this.database;
    return db?.collection?.(this.collectionName)
      || db?.table?.(this.collectionName)
      || this.database?.collection?.(this.collectionName)
      || this.database?.table?.(this.collectionName)
      || null;
  }

  async put(record) {
    assertRecord(record);
    const collection = this.collection();
    if (!collection?.updateOne) {
      throw new SecurityConfigurationError('RawMongo quarantine collection is unavailable.', {
        code: 'SECURITY_QUARANTINE_COLLECTION_UNAVAILABLE',
        details: { collection: this.collectionName },
      });
    }

    const filter = scopeFilter(record.type, record.fingerprint, record.tenantId);
    const document = toDocument(record);
    try {
      const result = await collection.updateOne(
        filter,
        {
          $set: document,
          $unset: { released_at: '', released_by: '', release_reason: '' },
        },
        { upsert: true },
      );
      if (Number(result?.matchedCount || result?.nMatched || 0) > 0) this.stats.reactivated++;
      this.stats.puts++;
      return fromDocument(document);
    } catch (error) {
      this.stats.errors++;
      if (isCapacityError(error)) {
        throw new SecurityCapacityError('RawMongo security quarantine storage rejected the record.', {
          code: 'SECURITY_QUARANTINE_STORAGE_CAPACITY_EXCEEDED',
          cause: error,
        });
      }
      throw error;
    }
  }

  async get(type, fingerprint, tenantId = null) {
    this.stats.gets++;
    const collection = this.collection();
    if (!collection?.findOne) return null;
    const now = new Date();
    const filters = tenantId == null
      ? [scopeFilter(type, fingerprint, null)]
      : [scopeFilter(type, fingerprint, tenantId), scopeFilter(type, fingerprint, null)];
    for (const filter of filters) {
      const row = await collection.findOne({
        ...filter,
        released_at: null,
        $or: [
          { expires_at: null },
          { expires_at: { $exists: false } },
          { expires_at: { $gt: now } },
        ],
      });
      if (row) return fromDocument(row);
    }
    return null;
  }

  async delete(type, fingerprint, tenantId = null, options = {}) {
    const collection = this.collection();
    if (!collection) return false;
    const filters = tenantId == null
      ? [scopeFilter(type, fingerprint, null)]
      : [scopeFilter(type, fingerprint, tenantId), scopeFilter(type, fingerprint, null)];
    const releasedAt = new Date();
    let removed = false;

    for (const filter of filters) {
      let result;
      if (options.hard === true && typeof collection.deleteOne === 'function') {
        result = await collection.deleteOne(filter);
        removed = Number(result?.deletedCount || result || 0) > 0 || removed;
      } else if (typeof collection.updateOne === 'function') {
        result = await collection.updateOne(
          { ...filter, released_at: null },
          { $set: {
            released_at: releasedAt,
            released_by: options.actorFingerprint || null,
            release_reason: options.reason || null,
            updated_at: releasedAt,
          } },
          { upsert: false },
        );
        removed = writeMatched(result) || removed;
      }
    }
    if (removed) this.stats.deletes++;
    return removed;
  }

  async list(options = {}) {
    this.stats.lists++;
    const collection = this.collection();
    if (!collection?.find) return [];
    const limit = Math.max(1, Math.min(this.maxListLimit, Number(options.limit) || 1_000));
    const filter = {};
    if (options.tenantId) filter.tenant_id = options.tenantId;
    if (options.type) filter.type = options.type;
    if (options.severity) filter.severity = options.severity;
    if (options.incidentId) filter.incident_id = options.incidentId;
    if (options.includeReleased !== true) filter.released_at = null;
    if (options.includeExpired !== true) {
      filter.$or = [
        { expires_at: null },
        { expires_at: { $exists: false } },
        { expires_at: { $gt: new Date() } },
      ];
    }

    let cursor = collection.find(filter);
    cursor = cursor?.sort?.({ created_at: -1 }) || cursor;
    cursor = cursor?.limit?.(limit) || cursor;
    const rows = cursor?.toArray ? await cursor.toArray() : Array.isArray(cursor) ? cursor.slice(0, limit) : [];
    return rows.slice(0, limit).map(fromDocument);
  }

  async health() {
    try {
      const collection = this.collection();
      const ready = !!collection?.updateOne && !!collection?.findOne;
      return {
        ok: ready,
        ready,
        live: true,
        distributed: true,
        durable: true,
        name: this.name,
        collection: this.collectionName,
        stats: { ...this.stats },
      };
    } catch (error) {
      this.stats.errors++;
      return {
        ok: false,
        ready: false,
        live: true,
        distributed: true,
        durable: true,
        name: this.name,
        collection: this.collectionName,
        error: error?.message || String(error),
        stats: { ...this.stats },
      };
    }
  }

  snapshot() {
    return {
      name: this.name,
      distributed: true,
      durable: true,
      collection: this.collectionName,
      maxListLimit: this.maxListLimit,
      stats: { ...this.stats },
    };
  }

  async close() {}
}

function scopeFilter(type, fingerprint, tenantId) {
  return {
    tenant_id: tenantId || null,
    type: String(type),
    fingerprint: String(fingerprint),
  };
}

function toDocument(record) {
  return {
    id: record.id,
    tenant_id: record.tenantId || null,
    type: String(record.type),
    fingerprint: String(record.fingerprint),
    severity: record.severity || 'high',
    reason: record.reason || 'security_incident',
    incident_id: record.incidentId || null,
    source: record.source || 'security',
    metadata: clone(record.metadata || {}),
    created_at: toDate(record.createdAt) || new Date(),
    updated_at: new Date(),
    expires_at: toDate(record.expiresAt),
    released_at: null,
  };
}

function fromDocument(row) {
  return clone({
    id: row?.id,
    tenantId: row?.tenant_id ?? row?.tenantId ?? null,
    type: row?.type,
    fingerprint: row?.fingerprint,
    severity: row?.severity || 'high',
    reason: row?.reason || 'security_incident',
    incidentId: row?.incident_id ?? row?.incidentId ?? null,
    source: row?.source || 'security',
    metadata: row?.metadata || {},
    createdAt: toIso(row?.created_at ?? row?.createdAt),
    expiresAt: toIso(row?.expires_at ?? row?.expiresAt),
    releasedAt: toIso(row?.released_at ?? row?.releasedAt),
  });
}

function assertRecord(record) {
  if (!record || typeof record !== 'object' || !record.type || !record.fingerprint) {
    throw new TypeError('RawMongo quarantine record requires type and fingerprint.');
  }
}
function writeMatched(result) {
  if (!result || typeof result !== 'object') return Number(result) > 0;
  return Number(result.matchedCount || result.modifiedCount || result.n || 0) > 0;
}
function toDate(value) { if (!value) return null; const date = value instanceof Date ? value : new Date(value); return Number.isFinite(date.getTime()) ? date : null; }
function toIso(value) { const date = toDate(value); return date ? date.toISOString() : null; }
function clone(value) { return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)); }
function isCapacityError(error) { return error?.code === 16500 || /quota|capacity|storage.*full|disk.*full/i.test(error?.message || ''); }

export default RawMongoQuarantineStore;
