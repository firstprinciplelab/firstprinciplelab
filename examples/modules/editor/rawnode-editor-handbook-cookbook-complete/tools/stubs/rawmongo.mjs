'use strict';

class MemoryCollection {
  constructor(name) { this.name = name; this.rows = new Map(); }
  async findOne(query = {}) {
    return [...this.rows.values()].find((row) => Object.entries(query).every(([key, value]) => row?.[key] === value)) || null;
  }
  async insertOne(value) { this.rows.set(String(value?._id ?? value?.id ?? this.rows.size + 1), structuredClone(value)); return { acknowledged: true }; }
  async updateOne() { return { acknowledged: true, matchedCount: 0, modifiedCount: 0 }; }
  async deleteOne() { return { acknowledged: true, deletedCount: 0 }; }
  find() { return { sort() { return this; }, limit() { return this; }, async toArray() { return []; } }; }
}
const collections = new Map();
export const Mongo = Object.freeze({
  collection(name) {
    if (!collections.has(name)) collections.set(name, new MemoryCollection(name));
    return collections.get(name);
  },
  async ping() { return { ok: 1 }; },
  async transaction(callback) { return callback({}); },
});
export const Schema = Object.freeze({
  async create() { return true; },
  async ensureCollection() { return true; },
  async table(_name, callback) {
    const collection = { index() {} };
    await callback(collection);
    return true;
  },
  async drop() { return true; },
  async dropIndexIfExists() { return true; },
});
export default Mongo;
