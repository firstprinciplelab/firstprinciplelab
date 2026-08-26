'use strict';

export class FakeRawMongo {
  constructor() { this.collections = new Map(); this.closeCalls = 0; }
  table(name) {
    const key = String(name);
    if (!this.collections.has(key)) this.collections.set(key, new Map());
    return new FakeRawMongoTable(this.collections.get(key));
  }
  async close() { this.closeCalls++; }
}

class FakeRawMongoTable {
  constructor(documents) { this.documents = documents; }
  async find(id) { return clone(this.documents.get(String(id)) || null); }
  async findOneAndUpdate(filter, update, options = {}) {
    const id = String(filter._id);
    const existing = this.documents.get(id) || null;
    if (existing && matches(existing, filter)) {
      const next = apply(existing, update, false);
      this.documents.set(id, next);
      return clone(next);
    }
    if (!options.upsert) return null;
    if (existing) {
      const error = new Error('duplicate key');
      error.code = 11000;
      throw error;
    }
    const created = apply({ _id: id }, update, true);
    this.documents.set(id, created);
    return clone(created);
  }
  async deleteOne(filter) { return { deletedCount: this.documents.delete(String(filter._id)) ? 1 : 0 }; }
  where(field, value) { return new FakeQuery(this.documents, field, value); }
  limit() { return { get: async () => [...this.documents.values()].slice(0, 1).map(clone) }; }
}

class FakeQuery {
  constructor(documents, field, value) { this.documents = documents; this.field = field; this.value = value; }
  async first() { return clone([...this.documents.values()].find((doc) => equal(doc[this.field], this.value)) || null); }
  async get() { return [...this.documents.values()].filter((doc) => equal(doc[this.field], this.value)).map(clone); }
  async delete() { let count = 0; for (const [id, doc] of this.documents) if (equal(doc[this.field], this.value)) { this.documents.delete(id); count++; } return count; }
}

function matches(doc, filter) {
  for (const [key, expected] of Object.entries(filter || {})) {
    if (key === '$or') {
      if (!expected.some((candidate) => matches(doc, candidate))) return false;
      continue;
    }
    if (expected && typeof expected === 'object' && '$exists' in expected) {
      if (Object.prototype.hasOwnProperty.call(doc, key) !== expected.$exists) return false;
      continue;
    }
    if (!equal(doc[key], expected)) return false;
  }
  return true;
}
function equal(left, right) { return String(left) === String(right); }
function apply(input, update, inserting) {
  const output = clone(input) || {};
  if (inserting) Object.assign(output, clone(update.$setOnInsert || {}));
  Object.assign(output, clone(update.$set || {}));
  for (const [key, amount] of Object.entries(update.$inc || {})) output[key] = (Number(output[key]) || 0) + Number(amount);
  return output;
}
function clone(value) { return value == null ? value : structuredClone(value); }
export default FakeRawMongo;
