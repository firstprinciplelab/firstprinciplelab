'use strict';

import { Mongo } from '#rawmongo';
import { sanitizeObject } from '../support/normalize.js';

export async function toArray(result) {
  const awaited = await result;
  if (!awaited) return [];
  if (Array.isArray(awaited)) return awaited;
  if (typeof awaited.toArray === 'function') return awaited.toArray();
  if (typeof awaited.all === 'function') return awaited.all();
  if (typeof awaited.get === 'function') return awaited.get();
  if (Symbol.asyncIterator in Object(awaited)) {
    const out = [];
    for await (const row of awaited) out.push(row);
    return out;
  }
  return [];
}

export class BaseRepository {
  constructor({ app = null, db = null, collection, logger = console } = {}) {
    this.app = app;
    this.dbResolver = db;
    this.collectionName = collection;
    this.logger = logger || console;
  }

  db() {
    if (typeof this.dbResolver === 'function') return this.dbResolver();
    if (this.dbResolver) return this.dbResolver;
    try { return this.app?.resolve?.('db') || this.app?.resolve?.('database') || this.app?.resolve?.('rawmongo'); } catch {}
    return null;
  }

  col() {
    const db = this.db();
    if (db?.collection) return db.collection(this.collectionName);
    return Mongo.collection(this.collectionName);
  }

  async find(filter = {}, options = {}) {
    const col = this.col();
    if (col.find) return toArray(col.find(sanitizeObject(filter), options));
    if (col.where) return toArray(col.where(filter).get());
    return [];
  }

  async first(filter = {}, options = {}) {
    const col = this.col();
    if (col.findOne) return col.findOne(sanitizeObject(filter), options);
    const rows = await this.find(filter, options);
    return rows[0] || null;
  }

  async insert(document) {
    const doc = sanitizeObject({ ...document, created_at: document.created_at || new Date(), updated_at: document.updated_at || new Date() });
    const col = this.col();
    if (col.insertOne) {
      const res = await col.insertOne(doc);
      return { ...doc, _id: res?.insertedId || doc._id };
    }
    if (col.insert) return col.insert(doc);
    throw new Error(`Collection [${this.collectionName}] cannot insert.`);
  }

  async updateOne(filter, patch, options = {}) {
    const col = this.col();
    const update = sanitizeObject({ ...patch, $set: { ...(patch.$set || {}), updated_at: new Date() } });
    if (col.updateOne) return col.updateOne(sanitizeObject(filter), update, options);
    if (col.update) return col.update(sanitizeObject(filter), update, options);
    throw new Error(`Collection [${this.collectionName}] cannot update.`);
  }

  async deleteMany(filter) {
    const col = this.col();
    if (col.deleteMany) return col.deleteMany(sanitizeObject(filter));
    if (col.remove) return col.remove(sanitizeObject(filter));
    return null;
  }

  async archive(filter) {
    return this.updateOne(filter, { $set: { deleted_at: new Date() } }, { multi: true });
  }
}

export default BaseRepository;
