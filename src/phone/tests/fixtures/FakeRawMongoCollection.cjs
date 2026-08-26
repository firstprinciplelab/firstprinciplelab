'use strict';

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function comparable(value) {
  return value instanceof Date ? value.getTime() : value;
}

function matches(document, query = {}) {
  for (const [key, expected] of Object.entries(query)) {
    const actual = document?.[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
      for (const [operator, operand] of Object.entries(expected)) {
        const left = comparable(actual);
        const right = comparable(operand);
        if (operator === '$gt' && !(left > right)) return false;
        if (operator === '$gte' && !(left >= right)) return false;
        if (operator === '$lt' && !(left < right)) return false;
        if (operator === '$lte' && !(left <= right)) return false;
        if (operator === '$eq' && left !== right) return false;
      }
      continue;
    }
    if (comparable(actual) !== comparable(expected)) return false;
  }
  return true;
}

function applyUpdate(document, update = {}) {
  if (update.$set) {
    for (const [key, value] of Object.entries(update.$set)) document[key] = clone(value);
  }
  if (update.$unset) {
    for (const key of Object.keys(update.$unset)) delete document[key];
  }
  return document;
}

class FakeRawMongoCollection {
  constructor(name = 'phone_idempotency') {
    this.name = name;
    this.documents = new Map();
  }

  async findOne(query = {}) {
    for (const document of this.documents.values()) {
      if (matches(document, query)) return clone(document);
    }
    return null;
  }

  async insertOne(document) {
    const id = String(document._id);
    if (this.documents.has(id)) {
      const error = new Error('E11000 duplicate key error');
      error.code = 11000;
      throw error;
    }
    this.documents.set(id, clone(document));
    return { acknowledged: true, insertedId: id };
  }

  async updateOne(query, update, options = {}) {
    for (const [id, document] of this.documents.entries()) {
      if (!matches(document, query)) continue;
      applyUpdate(document, update);
      this.documents.set(id, document);
      return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
    }
    if (options.upsert) {
      const base = {};
      for (const [key, value] of Object.entries(query || {})) {
        if (!value || typeof value !== 'object' || value instanceof Date || Array.isArray(value)) base[key] = clone(value);
      }
      applyUpdate(base, update);
      const id = String(base._id);
      this.documents.set(id, base);
      return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: id };
    }
    return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
  }

  async findOneAndUpdate(query, update, options = {}) {
    for (const [id, document] of this.documents.entries()) {
      if (!matches(document, query)) continue;
      const before = clone(document);
      applyUpdate(document, update);
      this.documents.set(id, document);
      return options.returnDocument === 'before' ? before : clone(document);
    }
    return null;
  }

  async deleteOne(query = {}) {
    for (const [id, document] of this.documents.entries()) {
      if (!matches(document, query)) continue;
      this.documents.delete(id);
      return { acknowledged: true, deletedCount: 1 };
    }
    return { acknowledged: true, deletedCount: 0 };
  }

  snapshot() {
    return Array.from(this.documents.values(), clone);
  }
}

module.exports = { FakeRawMongoCollection };
