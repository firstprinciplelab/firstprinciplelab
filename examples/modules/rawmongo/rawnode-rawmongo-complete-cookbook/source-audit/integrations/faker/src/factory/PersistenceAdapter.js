'use strict';

import { FakerFactoryError } from '../core/errors.js';
import { asArray, immediate, structuredCloneSafe } from '../core/utils.js';

function operationResultLike(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return (
    'acknowledged' in value ||
    'insertedId' in value ||
    'insertedIds' in value ||
    'matchedCount' in value ||
    'modifiedCount' in value ||
    'upsertedCount' in value
  );
}

function insertedIdAt(insertedIds, index) {
  if (Array.isArray(insertedIds)) return insertedIds[index];
  if (insertedIds && typeof insertedIds === 'object') return insertedIds[index] ?? insertedIds[String(index)];
  return undefined;
}

/**
 * Normalize database-driver operation results back into record-shaped values.
 * RawMongo/model APIs may return documents, arrays, or Mongo-style acknowledgement
 * objects; factories should always continue with coherent persisted records.
 */
export function normalizePersistedRecords(result, records) {
  const input = asArray(records);
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.records)) return result.records;
  if (Array.isArray(result?.documents)) return result.documents;

  if (result?.insertedIds) {
    return input.map((record, index) => {
      const insertedId = insertedIdAt(result.insertedIds, index);
      return insertedId === undefined || record?._id !== undefined
        ? record
        : { ...record, _id: insertedId };
    });
  }

  if (input.length === 1) {
    if (result?.insertedId !== undefined) {
      const record = input[0];
      return [record?._id !== undefined ? record : { ...record, _id: result.insertedId }];
    }
    if (result && typeof result === 'object' && !operationResultLike(result)) return [result];
  }

  // Acknowledgement-only results preserve the generated records as the
  // authoritative values while still allowing inserted ids to be merged above.
  return input;
}

export class MemoryPersistenceAdapter {
  constructor() {
    this.collections = new Map();
  }

  async persist(record, context = {}) {
    const name = context.factory?.name || context.collection || 'records';
    const list = this.collections.get(name) || [];
    const stored = structuredCloneSafe(record);
    list.push(stored);
    this.collections.set(name, list);
    return stored;
  }

  async persistMany(records, context = {}) {
    const out = [];
    for (const record of records) out.push(await this.persist(record, context));
    return out;
  }

  all(name) { return (this.collections.get(name) || []).map(structuredCloneSafe); }
  clear(name = undefined) { name === undefined ? this.collections.clear() : this.collections.delete(name); }
}

/** Generic adapter for RawMongo models, query builders, or repositories. */
export class RawMongoPersistenceAdapter {
  constructor(target, options = {}) {
    this.target = target;
    this.collection = options.collection || null;
    this.chunkSize = Math.max(1, Number(options.chunkSize || 1_000));
  }

  _resolveTarget(context = {}) {
    const target = context.model || context.factory?.options?.model || this.target;
    if (!target) throw new FakerFactoryError('RawMongo persistence target is not configured.');
    return target;
  }

  async persist(record, context = {}) {
    const target = this._resolveTarget(context);
    if (typeof target.create === 'function') return await target.create(record);
    if (typeof target.insertOne === 'function') return await target.insertOne(record);
    if (typeof target.insert === 'function') return await target.insert(record);
    if (typeof target.save === 'function') return await target.save(record);
    if (typeof target.table === 'function') {
      const collection = context.collection || this.collection || context.factory?.options?.collection;
      if (!collection) throw new FakerFactoryError('RawMongo table persistence requires a collection name.');
      return await target.table(collection).insert(record);
    }
    throw new FakerFactoryError('Persistence target does not expose create(), insertOne(), insert(), save(), or table().');
  }

  async persistMany(records, context = {}) {
    const target = this._resolveTarget(context);
    if (typeof target.insertMany === 'function') return await target.insertMany(records);
    if (typeof target.createMany === 'function') return await target.createMany(records);
    if (typeof target.table === 'function') {
      const collection = context.collection || this.collection || context.factory?.options?.collection;
      if (!collection) throw new FakerFactoryError('RawMongo table persistence requires a collection name.');
      const table = target.table(collection);
      if (typeof table.insertMany === 'function') return await table.insertMany(records);
      if (typeof table.insert === 'function') return await table.insert(records);
    }

    const out = [];
    for (let index = 0; index < records.length; index++) {
      out.push(await this.persist(records[index], context));
      if ((index + 1) % this.chunkSize === 0) await immediate();
    }
    return out;
  }
}

export function normalizePersistenceAdapter(adapter) {
  if (!adapter) return null;
  if (typeof adapter === 'function') return { persist: adapter };
  if (typeof adapter.persist === 'function' || typeof adapter.persistMany === 'function') return adapter;
  return new RawMongoPersistenceAdapter(adapter);
}

export async function persistRecords(adapter, records, context = {}) {
  if (!adapter) throw new FakerFactoryError(`Factory "${context.factory?.name || 'unknown'}" has no persistence adapter.`);
  const list = asArray(records);
  if (list.length === 0) return [];

  const chunkSize = Math.max(1, Number(context.chunkSize || adapter.chunkSize || list.length));
  const output = [];

  for (let start = 0; start < list.length; start += chunkSize) {
    const chunk = list.slice(start, start + chunkSize);
    let result;

    if (typeof adapter.persistMany === 'function') {
      result = await adapter.persistMany(chunk, context);
    } else if (typeof adapter.persist === 'function') {
      const rows = [];
      for (const record of chunk) rows.push(await adapter.persist(record, context));
      result = rows;
    } else {
      throw new FakerFactoryError('Persistence adapter must expose persist() or persistMany().');
    }

    output.push(...normalizePersistedRecords(result, chunk));
    if (start + chunkSize < list.length) await immediate();
  }

  return output;
}
