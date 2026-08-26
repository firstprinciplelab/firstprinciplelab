'use strict';

import { conflict } from '../errors.js';
import {
  normalizeMetadataRecord,
  normalizeSearchOptions,
  projectRecord,
} from './record.js';

function nowIso() { return new Date().toISOString(); }
function regexEscape(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export class RawMongoMetadata {
  constructor({ client, database = 'rawnode', collection = 'rnfs_objects', ...options } = {}) {
    if (!client) throw new Error('[RNFS] RawMongoMetadata requires client');
    this.client = client;
    this.database = database;
    this.collection = collection;
    this.options = options;
    this.maxSearchLimit = Math.max(1, Number(options.maxSearchLimit || 1000));
    this.closed = false;
  }

  _collection() {
    if (typeof this.client.collection === 'function') return this.client.collection(this.collection, this.database);
    if (typeof this.client.table === 'function') return this.client.table(this.collection);
    throw new Error('[RNFS] RawMongo client must expose collection(name, db) or table(name)');
  }

  async upsert(record, options = {}) {
    this._assertOpen();
    const collection = this._collection();
    const current = await this.getByURI(record.uri);
    const expectedRevision = options.expectedRevision ?? record.expectedRevision;
    if (expectedRevision != null && Number(current?.metadataRevision || 0) !== Number(expectedRevision)) {
      throw revisionConflict(record.uri, expectedRevision, current?.metadataRevision || 0);
    }
    const normalized = normalizeMetadataRecord({
      ...current,
      ...record,
      metadataRevision: Number(current?.metadataRevision || 0) + 1,
      createdAt: current?.createdAt || record.createdAt || nowIso(),
      updatedAt: nowIso(),
    }, this.options);
    delete normalized.expectedRevision;

    const filter = expectedRevision == null
      ? { uri: normalized.uri }
      : { uri: normalized.uri, metadataRevision: Number(expectedRevision) };
    if (typeof collection.findOneAndUpdate === 'function') {
      const result = await collection.findOneAndUpdate(filter, { $set: normalized }, {
        upsert: current == null,
        returnDocument: 'after',
      });
      const value = result?.value ?? result;
      if (!value) throw revisionConflict(normalized.uri, expectedRevision, current?.metadataRevision || 0);
      return value;
    }
    if (typeof collection.updateOne === 'function') {
      const result = await collection.updateOne(filter, { $set: normalized }, { upsert: current == null });
      if (expectedRevision != null && Number(result?.matchedCount || 0) === 0) {
        throw revisionConflict(normalized.uri, expectedRevision, current?.metadataRevision || 0);
      }
      return await collection.findOne({ uri: normalized.uri });
    }
    throw new Error('[RNFS] RawMongo collection does not support updateOne/findOneAndUpdate');
  }

  async getByURI(uri, options = {}) {
    this._assertOpen();
    const collection = this._collection();
    if (typeof collection.findOne === 'function') return collection.findOne({ uri: String(uri) }, options);
    if (typeof collection.where === 'function') return collection.where('uri', String(uri)).first();
    return null;
  }

  async getManyByURI(uris = [], options = {}) {
    this._assertOpen();
    const values = [...new Set(uris.map(String))];
    if (!values.length) return [];
    const collection = this._collection();
    if (typeof collection.find === 'function') {
      let cursor = collection.find({ uri: { $in: values } }, options.projection ? { projection: options.projection } : undefined);
      cursor = applyLimit(cursor, values.length);
      const rows = await toArrayBounded(cursor, values.length);
      const map = new Map(rows.map((row) => [row.uri, row]));
      return uris.map((uri) => map.get(String(uri)) || null);
    }
    return Promise.all(uris.map((uri) => this.getByURI(uri, options)));
  }

  async removeByURI(uri, options = {}) {
    this._assertOpen();
    const collection = this._collection();
    const filter = { uri: String(uri) };
    if (options.expectedRevision != null) filter.metadataRevision = Number(options.expectedRevision);
    if (typeof collection.deleteOne === 'function') {
      const result = await collection.deleteOne(filter);
      if (options.expectedRevision != null && Number(result?.deletedCount || 0) === 0) {
        const current = await this.getByURI(uri);
        if (current) throw revisionConflict(uri, options.expectedRevision, current.metadataRevision);
      }
      return Number(result?.deletedCount || 0) > 0;
    }
    if (typeof collection.where === 'function') return collection.where('uri', String(uri)).delete();
    return false;
  }

  async search(filter = {}, options = {}) {
    const page = await this.searchPage(filter, options);
    const rows = page.items;
    Object.defineProperties(rows, {
      nextCursor: { value: page.nextCursor, enumerable: false },
      truncated: { value: page.truncated, enumerable: false },
    });
    return rows;
  }

  async searchPage(filter = {}, options = {}) {
    this._assertOpen();
    const query = normalizeSearchOptions({ ...options, maxLimit: this.maxSearchLimit });
    const mongoQuery = buildQuery(filter, query.cursor);
    const collection = this._collection();
    const internalProjection = query.projection ? { ...query.projection, uri: 1 } : null;
    let cursor = collection.find(mongoQuery, internalProjection ? { projection: internalProjection } : undefined);
    if (typeof cursor?.sort === 'function') cursor = cursor.sort({ uri: 1 });
    cursor = applyLimit(cursor, query.limit + 1);
    const rows = await toArrayBounded(cursor, query.limit + 1);
    const truncated = rows.length > query.limit;
    const pageRows = truncated ? rows.slice(0, query.limit) : rows;
    const nextCursor = truncated ? pageRows.at(-1)?.uri || null : null;
    return {
      items: query.projection ? pageRows.map((record) => projectRecord(record, query.projection)) : pageRows,
      nextCursor,
      truncated,
    };
  }

  async count(filter = {}) {
    this._assertOpen();
    const collection = this._collection();
    const query = buildQuery(filter, null);
    if (typeof collection.countDocuments === 'function') return Number(await collection.countDocuments(query));
    const page = await this.searchPage(filter, { limit: this.maxSearchLimit });
    return page.items.length;
  }

  async upsertMany(records = [], options = {}) {
    const output = [];
    for (const record of records) output.push(await this.upsert(record, options));
    return output;
  }

  async removeManyByURI(uris = [], options = {}) {
    let removed = 0;
    for (const uri of uris) if (await this.removeByURI(uri, options)) removed++;
    return removed;
  }

  async ensureIndexes() {
    this._assertOpen();
    const collection = this._collection();
    if (typeof collection.createIndex !== 'function') return { ok: false, reason: 'createIndex unavailable' };
    await collection.createIndex({ uri: 1 }, { unique: true, name: 'rnfs_objects_uri' });
    await collection.createIndex({ inodeId: 1 }, { unique: true, sparse: true, name: 'rnfs_objects_inode' });
    await collection.createIndex({ tenantId: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_tenant_mount_path' });
    await collection.createIndex({ ownerId: 1, updatedAt: -1 }, { name: 'rnfs_objects_owner_updated', sparse: true });
    await collection.createIndex({ tags: 1 }, { name: 'rnfs_objects_tags', sparse: true });
    await collection.createIndex({ scheme: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_mount_path' });
    await collection.createIndex({ status: 1, updatedAt: 1 }, { name: 'rnfs_objects_status_updated', sparse: true });
    return { ok: true };
  }

  async health() {
    try {
      this._assertOpen();
      await this.getByURI('rnfs://health/__missing__');
      return { ok: true, state: 'ready', database: this.database, collection: this.collection };
    } catch (error) {
      return { ok: false, state: this.closed ? 'closed' : 'unavailable', error: error?.message || String(error) };
    }
  }

  async close() { this.closed = true; }
  _assertOpen() {
    if (this.closed) throw Object.assign(new Error('RNFS RawMongo metadata adapter is closed'), { code: 'RNFS_METADATA_CLOSED' });
  }
}

function buildQuery(filter, cursor) {
  const query = {};
  if (filter.ownerId) query.ownerId = filter.ownerId;
  if (filter.tenantId) query.tenantId = filter.tenantId;
  if (filter.contentType) query.contentType = filter.contentType;
  if (filter.mount) query.mount = filter.mount;
  if (filter.scheme) query.scheme = filter.scheme;
  if (filter.status) query.status = filter.status;
  if (filter.tags) query.tags = { $all: filter.tags };
  if (filter.prefix) query.path = { $regex: `^${regexEscape(filter.prefix)}` };
  if (cursor) query.uri = { $gt: cursor };
  return query;
}

function applyLimit(cursor, limit) {
  if (cursor && typeof cursor.limit === 'function') return cursor.limit(limit);
  return cursor;
}

async function toArrayBounded(cursor, limit) {
  if (cursor && typeof cursor.toArray === 'function') {
    const rows = await cursor.toArray();
    return rows.slice(0, limit);
  }
  const output = [];
  if (cursor && typeof cursor[Symbol.asyncIterator] === 'function') {
    for await (const row of cursor) {
      output.push(row);
      if (output.length >= limit) break;
    }
    return output;
  }
  return Array.isArray(cursor) ? cursor.slice(0, limit) : [];
}

function revisionConflict(uri, expected, actual) {
  return Object.assign(conflict('RNFS metadata revision conflict', {
    uri,
    expectedRevision: expected == null ? null : Number(expected),
    actualRevision: Number(actual || 0),
  }), { code: 'RNFS_METADATA_REVISION_CONFLICT' });
}
