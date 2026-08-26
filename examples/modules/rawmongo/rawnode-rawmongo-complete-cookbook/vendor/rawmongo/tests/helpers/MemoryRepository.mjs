function clone(value) { return value == null ? value : structuredClone(value); }
function getPath(value, path) {
  let current = value;
  for (const part of String(path).split('.')) current = current?.[part];
  return current;
}
function equal(left, right) {
  if (left instanceof Date || right instanceof Date) return Number(new Date(left)) === Number(new Date(right));
  return String(left) === String(right);
}
function matchesValue(actual, expected) {
  if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
    if ('$exists' in expected) return (actual !== undefined) === Boolean(expected.$exists);
    if ('$ne' in expected) return !equal(actual, expected.$ne);
    if ('$in' in expected) return expected.$in.some((item) => equal(actual, item));
  }
  return equal(actual, expected);
}
function matches(document, filter = {}) {
  for (const [key, expected] of Object.entries(filter || {})) {
    if (key === '$or') {
      if (!expected.some((entry) => matches(document, entry))) return false;
      continue;
    }
    if (key === '$and') {
      if (!expected.every((entry) => matches(document, entry))) return false;
      continue;
    }
    if (!matchesValue(getPath(document, key), expected)) return false;
  }
  return true;
}
function setPath(target, path, value) {
  const parts = String(path).split('.');
  let current = target;
  for (let index = 0; index < parts.length - 1; index++) current = current[parts[index]] ||= {};
  current[parts.at(-1)] = clone(value);
}
function unsetPath(target, path) {
  const parts = String(path).split('.');
  let current = target;
  for (let index = 0; index < parts.length - 1; index++) current = current?.[parts[index]];
  if (current) delete current[parts.at(-1)];
}
function applyUpdate(document, update, inserting = false) {
  const output = clone(document || {});
  for (const [operator, values] of Object.entries(update || {})) {
    if (operator === '$set' || (operator === '$setOnInsert' && inserting)) {
      for (const [path, value] of Object.entries(values || {})) setPath(output, path, value);
    } else if (operator === '$inc') {
      for (const [path, value] of Object.entries(values || {})) setPath(output, path, Number(getPath(output, path) || 0) + Number(value));
    } else if (operator === '$unset') {
      for (const path of Object.keys(values || {})) unsetPath(output, path);
    }
  }
  return output;
}

export class MemoryRepository {
  constructor(identity = ['migration_id', 'backfill_id', 'build_id', 'id']) {
    this.documents = [];
    this.identity = identity;
    this.indexes = [];
  }
  keyOf(document) {
    for (const field of this.identity) if (document?.[field] != null) return `${field}:${document[field]}`;
    return JSON.stringify(document);
  }
  async createIndex(key, options = {}) { this.indexes.push({ key: clone(key), options: clone(options) }); return options.name || Object.keys(key).join('_'); }
  async findOne(filter = {}) { return clone(this.documents.find((item) => matches(item, filter)) || null); }
  async find(filter = {}) { return this.documents.filter((item) => matches(item, filter)).map(clone); }
  async updateOne(filter, update, options = {}) {
    const index = this.documents.findIndex((item) => matches(item, filter));
    if (index >= 0) {
      this.documents[index] = applyUpdate(this.documents[index], update, false);
      return { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
    }
    if (!options.upsert) return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
    const seed = Object.fromEntries(Object.entries(filter || {}).filter(([key, value]) => !key.startsWith('$') && !(value && typeof value === 'object')));
    const inserted = applyUpdate(seed, update, true);
    const key = this.keyOf(inserted);
    if (this.documents.some((item) => this.keyOf(item) === key)) {
      const error = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      throw error;
    }
    this.documents.push(inserted);
    return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: key };
  }
  async deleteMany(filter = {}) {
    const before = this.documents.length;
    this.documents = this.documents.filter((item) => !matches(item, filter));
    return { deletedCount: before - this.documents.length };
  }
  snapshot() { return clone(this.documents); }
}

export { matches, applyUpdate };
