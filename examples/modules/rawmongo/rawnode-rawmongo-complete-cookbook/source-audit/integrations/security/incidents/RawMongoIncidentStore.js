'use strict';

import { SecurityIncident } from '../contracts/SecurityIncident.js';
import { SecurityIncidentError } from '../support/errors.js';

/** Optimistically-versioned distributed incident store for RawMongo. */
export class RawMongoIncidentStore {
  constructor(database, options = {}) {
    if (!database) throw new TypeError('RawMongoIncidentStore requires a database binding.');
    this.database = database;
    this.collectionName = options.collection || 'security_incidents';
    this.name = options.name || 'rawmongo-incidents';
    this.distributed = true;
    this.stats = { puts: 0, gets: 0, lists: 0, conflicts: 0, errors: 0 };
  }

  collection() {
    const db = typeof this.database.db === 'function' ? this.database.db() : this.database;
    return db?.collection?.(this.collectionName)
      || db?.table?.(this.collectionName)
      || this.database?.collection?.(this.collectionName)
      || this.database?.table?.(this.collectionName)
      || null;
  }

  async put(value, options = {}) {
    const incident = value instanceof SecurityIncident ? value : new SecurityIncident(value);
    const collection = this.collection();
    if (!collection?.updateOne) throw new SecurityIncidentError('RawMongo incident collection is unavailable.', { code: 'SECURITY_INCIDENT_COLLECTION_UNAVAILABLE' });
    const filter = { id: incident.id };
    if (options.expectedVersion != null) filter.version = Number(options.expectedVersion);
    const document = snake(incident.toJSON());
    try {
      const result = await collection.updateOne(
        filter,
        options.expectedVersion === 0
          ? { $setOnInsert: document }
          : { $set: document },
        { upsert: options.expectedVersion == null || Number(options.expectedVersion) === 0 },
      );
      if (options.expectedVersion != null && !writeMatched(result)) this.conflict(incident.id, options.expectedVersion);
      this.stats.puts++;
      return incident;
    } catch (error) {
      if (isDuplicate(error)) this.conflict(incident.id, options.expectedVersion, error);
      this.stats.errors++;
      throw error;
    }
  }

  conflict(id, expectedVersion, cause = null) {
    this.stats.conflicts++;
    throw new SecurityIncidentError(`Incident '${id}' version conflict.`, {
      code: 'SECURITY_INCIDENT_VERSION_CONFLICT',
      cause,
      details: { expected: expectedVersion ?? null },
    });
  }

  async get(id) {
    this.stats.gets++;
    const row = await this.collection()?.findOne?.({ id: String(id) });
    return row ? new SecurityIncident(camel(row)) : null;
  }

  async list(options = {}) {
    this.stats.lists++;
    const filter = {};
    if (options.status) filter.status = Array.isArray(options.status) ? { $in: options.status } : options.status;
    if (options.tenantId) filter.tenant_id = options.tenantId;
    if (options.severity) filter.severity = options.severity;
    let cursor = this.collection()?.find?.(filter);
    cursor = cursor?.sort?.({ updated_at: -1 }) || cursor;
    if (options.limit) cursor = cursor?.limit?.(Number(options.limit)) || cursor;
    const rows = cursor?.toArray ? await cursor.toArray() : Array.isArray(cursor) ? cursor : [];
    return rows.map((row) => new SecurityIncident(camel(row)));
  }

  async delete(id) {
    const result = await this.collection()?.deleteOne?.({ id: String(id) });
    return Number(result?.deletedCount || result) > 0;
  }

  async health() {
    try {
      const collection = this.collection();
      return { ok: !!collection?.updateOne, ready: !!collection?.updateOne, live: true, distributed: true, name: this.name, collection: this.collectionName, stats: { ...this.stats } };
    } catch (error) {
      return { ok: false, ready: false, live: true, distributed: true, name: this.name, error: error?.message, stats: { ...this.stats } };
    }
  }

  snapshot() { return { name: this.name, distributed: true, collection: this.collectionName, stats: { ...this.stats } }; }
  async close() {}
}

function writeMatched(result) {
  if (!result || typeof result !== 'object') return Number(result) > 0;
  return Number(result.matchedCount || 0) > 0
    || Number(result.modifiedCount || 0) > 0
    || Number(result.upsertedCount || 0) > 0
    || result.upsertedId != null
    || Number(result.n || 0) > 0;
}
function isDuplicate(error) { return error?.code === 11000 || error?.code === 11001 || /duplicate key|E11000/i.test(error?.message || ''); }
function snake(value) { const out = {}; for (const [key, child] of Object.entries(value)) out[key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)] = child; return out; }
function camel(value) { const out = {}; for (const [key, child] of Object.entries(value || {})) out[key.replace(/_([a-z])/g, (_m, letter) => letter.toUpperCase())] = child; return out; }
export default RawMongoIncidentStore;
