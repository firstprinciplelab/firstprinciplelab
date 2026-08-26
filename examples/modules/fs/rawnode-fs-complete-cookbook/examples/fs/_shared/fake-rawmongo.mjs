function clone(value) { return value == null ? value : structuredClone(value); }

function matches(document, query = {}) {
  for (const [key, expected] of Object.entries(query)) {
    const actual = key.split('.').reduce((value, segment) => value == null ? undefined : value[segment], document);
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$in' in expected && !expected.$in.includes(actual)) return false;
      if ('$gt' in expected && !(actual > expected.$gt)) return false;
      if ('$all' in expected && !expected.$all.every((item) => Array.isArray(actual) && actual.includes(item))) return false;
      if ('$regex' in expected && !(new RegExp(expected.$regex).test(String(actual ?? '')))) return false;
    } else if (actual !== expected) return false;
  }
  return true;
}

function project(document, projection) {
  if (!projection) return clone(document);
  const include = Object.entries(projection).filter(([, value]) => value).map(([key]) => key);
  if (!include.length) return clone(document);
  const output = {};
  for (const key of include) {
    const value = key.split('.').reduce((current, segment) => current == null ? undefined : current[segment], document);
    if (value !== undefined) output[key] = clone(value);
  }
  return output;
}

class Cursor {
  constructor(rows, projection = null) { this.rows = rows; this.projection = projection; this.maximum = Infinity; }
  sort(spec = {}) {
    const [[key, direction = 1]] = Object.entries(spec);
    this.rows.sort((left, right) => String(left[key] ?? '').localeCompare(String(right[key] ?? '')) * Math.sign(direction || 1));
    return this;
  }
  limit(value) { this.maximum = Math.max(0, Number(value) || 0); return this; }
  async toArray() { return this.rows.slice(0, this.maximum).map((row) => project(row, this.projection)); }
  async *[Symbol.asyncIterator]() { for (const row of await this.toArray()) yield row; }
}

class Collection {
  constructor(name) { this.name = name; this.rows = new Map(); this.indexes = []; }
  async createIndex(spec, options = {}) { this.indexes.push({ spec: clone(spec), options: clone(options) }); return options.name || JSON.stringify(spec); }
  async findOne(query, options = {}) { const row = [...this.rows.values()].find((entry) => matches(entry, query)); return row ? project(row, options.projection) : null; }
  find(query = {}, options = {}) { return new Cursor([...this.rows.values()].filter((entry) => matches(entry, query)).map(clone), options.projection || null); }
  async findOneAndUpdate(filter, update, options = {}) {
    const current = [...this.rows.values()].find((entry) => matches(entry, filter)) || null;
    if (!current && options.upsert !== true) return { value: null };
    const next = { ...(current || {}), ...(update.$set || {}) };
    this.rows.set(String(next.uri), clone(next));
    return { value: clone(next) };
  }
  async updateOne(filter, update, options = {}) {
    const current = [...this.rows.values()].find((entry) => matches(entry, filter)) || null;
    if (!current && options.upsert !== true) return { matchedCount: 0, modifiedCount: 0 };
    const next = { ...(current || {}), ...(update.$set || {}) };
    this.rows.set(String(next.uri), clone(next));
    return { matchedCount: current ? 1 : 0, modifiedCount: 1, upsertedCount: current ? 0 : 1 };
  }
  async deleteOne(filter) {
    const current = [...this.rows.values()].find((entry) => matches(entry, filter));
    if (!current) return { deletedCount: 0 };
    this.rows.delete(String(current.uri)); return { deletedCount: 1 };
  }
  async countDocuments(query = {}) { return [...this.rows.values()].filter((entry) => matches(entry, query)).length; }
}

export class FakeRawMongoClient {
  constructor() { this.collections = new Map(); this.closed = false; }
  collection(name, database = 'rawnode') {
    if (this.closed) throw new Error('Fake RawMongo client is closed.');
    const key = `${database}:${name}`;
    if (!this.collections.has(key)) this.collections.set(key, new Collection(name));
    return this.collections.get(key);
  }
  async close() { this.closed = true; }
}
