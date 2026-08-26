'use strict';

import { EventEmitter } from 'node:events';
import { deepClone, deepEqual, deletePath, getPath, setPath } from '../utils/document.js';

function comparable(value) {
  if (value && typeof value.toHexString === 'function') return value.toHexString();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function equal(left, right) {
  if (deepEqual(left, right)) return true;
  return comparable(left) === comparable(right);
}

function valuesAt(document, path) {
  const value = getPath(document, path);
  return Array.isArray(value) ? value : [value];
}

function matchCondition(actual, condition) {
  if (condition instanceof RegExp) return condition.test(String(actual ?? ''));
  if (!condition || typeof condition !== 'object' || Array.isArray(condition) || condition instanceof Date) {
    if (Array.isArray(actual)) return actual.some((entry) => equal(entry, condition));
    return equal(actual, condition);
  }

  for (const [operator, expected] of Object.entries(condition)) {
    switch (operator) {
      case '$eq': if (!equal(actual, expected)) return false; break;
      case '$ne': if (equal(actual, expected)) return false; break;
      case '$gt': if (!(comparable(actual) > comparable(expected))) return false; break;
      case '$gte': if (!(comparable(actual) >= comparable(expected))) return false; break;
      case '$lt': if (!(comparable(actual) < comparable(expected))) return false; break;
      case '$lte': if (!(comparable(actual) <= comparable(expected))) return false; break;
      case '$in': {
        const candidates = Array.isArray(expected) ? expected : [];
        const values = Array.isArray(actual) ? actual : [actual];
        if (!values.some((value) => candidates.some((candidate) => matchCondition(value, candidate)))) return false;
        break;
      }
      case '$nin': {
        const candidates = Array.isArray(expected) ? expected : [];
        const values = Array.isArray(actual) ? actual : [actual];
        if (values.some((value) => candidates.some((candidate) => matchCondition(value, candidate)))) return false;
        break;
      }
      case '$exists': if ((actual !== undefined) !== Boolean(expected)) return false; break;
      case '$regex': {
        const expression = expected instanceof RegExp ? expected : new RegExp(String(expected), condition.$options || '');
        if (!expression.test(String(actual ?? ''))) return false;
        break;
      }
      case '$options': break;
      case '$size': if (!Array.isArray(actual) || actual.length !== Number(expected)) return false; break;
      case '$all': {
        if (!Array.isArray(actual) || !Array.isArray(expected)) return false;
        if (!expected.every((entry) => actual.some((value) => matchCondition(value, entry)))) return false;
        break;
      }
      case '$elemMatch': if (!Array.isArray(actual) || !actual.some((entry) => matchesFilter(entry, expected))) return false; break;
      case '$not': if (matchCondition(actual, expected)) return false; break;
      default:
        if (operator.startsWith('$')) return false;
        if (!matchCondition(actual?.[operator], expected)) return false;
    }
  }
  return true;
}

export function matchesFilter(document, filter = {}) {
  if (!filter || !Object.keys(filter).length) return true;
  if (Array.isArray(filter.$and) && !filter.$and.every((entry) => matchesFilter(document, entry))) return false;
  if (Array.isArray(filter.$or) && !filter.$or.some((entry) => matchesFilter(document, entry))) return false;
  if (Array.isArray(filter.$nor) && filter.$nor.some((entry) => matchesFilter(document, entry))) return false;
  if (filter.$expr === false) return false;

  for (const [path, condition] of Object.entries(filter)) {
    if (path.startsWith('$')) continue;
    if (!matchCondition(getPath(document, path), condition)) return false;
  }
  return true;
}

function applyProjection(document, projection) {
  if (!projection || !Object.keys(projection).length) return deepClone(document);
  const include = Object.entries(projection).filter(([, value]) => value === 1 || value === true).map(([path]) => path);
  const exclude = Object.entries(projection).filter(([, value]) => value === 0 || value === false).map(([path]) => path);
  if (include.length) {
    const output = {};
    for (const path of include) {
      const value = getPath(document, path);
      if (value !== undefined) setPath(output, path, deepClone(value));
    }
    if (projection._id !== 0 && document._id !== undefined) output._id = deepClone(document._id);
    return output;
  }
  const output = deepClone(document);
  for (const path of exclude) deletePath(output, path);
  return output;
}

function compareBySort(left, right, sort) {
  for (const [path, direction] of Object.entries(sort || {})) {
    const a = comparable(getPath(left, path));
    const b = comparable(getPath(right, path));
    if (equal(a, b)) continue;
    const order = a == null ? -1 : b == null ? 1 : (a < b ? -1 : 1);
    return Number(direction) < 0 ? -order : order;
  }
  return 0;
}

function pullMatches(value, condition) {
  if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
    return matchesFilter(value && typeof value === 'object' ? value : { value },
      value && typeof value === 'object' ? condition : { value: condition });
  }
  return equal(value, condition);
}

export function applyUpdate(document, update, { inserting = false } = {}) {
  if (!update || typeof update !== 'object') return document;
  const operatorUpdate = Object.keys(update).some((key) => key.startsWith('$'));
  if (!operatorUpdate) {
    const id = document._id;
    for (const key of Object.keys(document)) delete document[key];
    Object.assign(document, deepClone(update));
    if (document._id === undefined && id !== undefined) document._id = id;
    return document;
  }

  const applyEntries = (name, callback) => {
    for (const [path, value] of Object.entries(update[name] || {})) callback(path, value);
  };
  applyEntries('$set', (path, value) => setPath(document, path, deepClone(value)));
  applyEntries('$setOnInsert', (path, value) => { if (inserting) setPath(document, path, deepClone(value)); });
  applyEntries('$unset', (path) => deletePath(document, path));
  applyEntries('$inc', (path, value) => setPath(document, path, Number(getPath(document, path, 0)) + Number(value)));
  applyEntries('$mul', (path, value) => setPath(document, path, Number(getPath(document, path, 0)) * Number(value)));
  applyEntries('$min', (path, value) => { const current = getPath(document, path); if (current === undefined || comparable(value) < comparable(current)) setPath(document, path, deepClone(value)); });
  applyEntries('$max', (path, value) => { const current = getPath(document, path); if (current === undefined || comparable(value) > comparable(current)) setPath(document, path, deepClone(value)); });
  applyEntries('$rename', (path, target) => { const value = getPath(document, path); if (value !== undefined) { deletePath(document, path); setPath(document, target, value); } });
  applyEntries('$currentDate', (path, value) => setPath(document, path, value?.$type === 'timestamp' ? Date.now() : new Date()));
  applyEntries('$push', (path, value) => {
    const array = Array.isArray(getPath(document, path)) ? getPath(document, path) : [];
    const values = value && typeof value === 'object' && Array.isArray(value.$each) ? value.$each : [value];
    array.push(...deepClone(values));
    if (value?.$slice != null) {
      const slice = Number(value.$slice);
      const selected = slice >= 0 ? array.slice(0, slice) : array.slice(slice);
      array.splice(0, array.length, ...selected);
    }
    setPath(document, path, array);
  });
  applyEntries('$addToSet', (path, value) => {
    const array = Array.isArray(getPath(document, path)) ? getPath(document, path) : [];
    const values = value && typeof value === 'object' && Array.isArray(value.$each) ? value.$each : [value];
    for (const entry of values) if (!array.some((existing) => equal(existing, entry))) array.push(deepClone(entry));
    setPath(document, path, array);
  });
  applyEntries('$pull', (path, value) => {
    const array = Array.isArray(getPath(document, path)) ? getPath(document, path) : [];
    setPath(document, path, array.filter((entry) => !pullMatches(entry, value)));
  });
  return document;
}

function makeId(sequence) {
  return `memory-${String(sequence).padStart(12, '0')}`;
}

export class MemoryCursor {
  constructor(documents = [], options = {}) {
    this.documents = documents.map((entry) => deepClone(entry));
    this.options = { ...options };
    this.index = 0;
    this.closed = false;
  }
  sort(value) { this.options.sort = value; return this; }
  project(value) { this.options.projection = value; return this; }
  skip(value) { this.options.skip = Math.max(0, Number(value) || 0); return this; }
  limit(value) { this.options.limit = Math.max(0, Number(value) || 0); return this; }
  batchSize() { return this; }
  hint() { return this; }
  collation() { return this; }
  maxTimeMS() { return this; }
  _materialize() {
    let values = this.documents.slice();
    if (this.options.sort) values.sort((a, b) => compareBySort(a, b, this.options.sort));
    if (this.options.skip) values = values.slice(this.options.skip);
    if (this.options.limit) values = values.slice(0, this.options.limit);
    if (this.options.projection) values = values.map((entry) => applyProjection(entry, this.options.projection));
    return values;
  }
  async toArray() { if (this.closed) return []; return this._materialize(); }
  async next() {
    if (this.closed) return null;
    const values = this._materialize();
    if (this.index >= values.length) { await this.close(); return null; }
    return deepClone(values[this.index++]);
  }
  async tryNext() { return this.next(); }
  async hasNext() { return !this.closed && this.index < this._materialize().length; }
  async close() { this.closed = true; return undefined; }
  async *[Symbol.asyncIterator]() { try { for (let value; (value = await this.next()) != null;) yield value; } finally { await this.close(); } }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export class MemoryCollection {
  constructor(db, name, documents = []) {
    this.db = db;
    this.client = db.client;
    this.collectionName = name;
    this.namespace = `${db.databaseName}.${name}`;
    this._documents = documents.map((entry) => deepClone(entry));
    this._indexes = [{ name: '_id_', key: { _id: 1 }, unique: true }];
    this._sequence = this._documents.length;
  }
  seed(documents, { replace = false } = {}) { if (replace) this._documents.length = 0; this._documents.push(...documents.map((entry) => deepClone(entry))); return this; }
  all() { return this._documents.map((entry) => deepClone(entry)); }
  find(filter = {}, options = {}) { return new MemoryCursor(this._documents.filter((entry) => matchesFilter(entry, filter)), options); }
  async findOne(filter = {}, options = {}) { return (await this.find(filter, { ...options, limit: 1 }).toArray())[0] || null; }
  async insertOne(document) {
    const value = deepClone(document);
    if (value._id === undefined) value._id = makeId(++this._sequence);
    if (this._documents.some((entry) => equal(entry._id, value._id))) throw Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
    this._documents.push(value);
    return { acknowledged: true, insertedId: deepClone(value._id) };
  }
  async insertMany(documents, options = {}) {
    const insertedIds = {};
    let insertedCount = 0;
    for (let index = 0; index < documents.length; index++) {
      try {
        const result = await this.insertOne(documents[index]);
        insertedIds[index] = result.insertedId;
        insertedCount++;
      } catch (error) {
        if (options.ordered !== false) throw error;
      }
    }
    return { acknowledged: true, insertedCount, insertedIds };
  }
  async updateOne(filter, update, options = {}) { return this._update(filter, update, { ...options, multi: false }); }
  async updateMany(filter, update, options = {}) { return this._update(filter, update, { ...options, multi: true }); }
  async replaceOne(filter, replacement, options = {}) { return this._update(filter, replacement, { ...options, multi: false }); }
  async _update(filter, update, options) {
    let matchedCount = 0; let modifiedCount = 0; let upsertedId = null;
    for (const document of this._documents) {
      if (!matchesFilter(document, filter)) continue;
      matchedCount++;
      const before = deepClone(document);
      applyUpdate(document, update);
      if (!deepEqual(before, document)) modifiedCount++;
      if (!options.multi) break;
    }
    if (!matchedCount && options.upsert) {
      const base = Object.fromEntries(Object.entries(filter || {}).filter(([key, value]) => !key.startsWith('$') && !(value && typeof value === 'object' && Object.keys(value).some((entry) => entry.startsWith('$')))));
      applyUpdate(base, update, { inserting: true });
      upsertedId = (await this.insertOne(base)).insertedId;
    }
    return { acknowledged: true, matchedCount, modifiedCount, upsertedCount: upsertedId == null ? 0 : 1, upsertedId };
  }
  async deleteOne(filter = {}) { return this._delete(filter, false); }
  async deleteMany(filter = {}) { return this._delete(filter, true); }
  async _delete(filter, multi) {
    let deletedCount = 0;
    for (let index = this._documents.length - 1; index >= 0; index--) {
      if (!matchesFilter(this._documents[index], filter)) continue;
      this._documents.splice(index, 1); deletedCount++;
      if (!multi) break;
    }
    return { acknowledged: true, deletedCount };
  }
  async findOneAndUpdate(filter, update, options = {}) {
    let document = this._documents.find((entry) => matchesFilter(entry, filter));
    const before = document ? deepClone(document) : null;
    if (!document && options.upsert) {
      const result = await this._update(filter, update, { ...options, multi: false, upsert: true });
      document = this._documents.find((entry) => equal(entry._id, result.upsertedId));
    } else if (document) applyUpdate(document, update);
    return deepClone((options.returnDocument === 'after' || options.returnOriginal === false) ? document : before);
  }
  async findOneAndReplace(filter, replacement, options = {}) { return this.findOneAndUpdate(filter, replacement, options); }
  async findOneAndDelete(filter) {
    const document = this._documents.find((entry) => matchesFilter(entry, filter));
    if (!document) return null;
    await this.deleteOne({ _id: document._id });
    return deepClone(document);
  }
  async countDocuments(filter = {}) { return this._documents.filter((entry) => matchesFilter(entry, filter)).length; }
  async estimatedDocumentCount() { return this._documents.length; }
  async distinct(path, filter = {}) {
    const output = [];
    for (const document of this._documents.filter((entry) => matchesFilter(entry, filter))) {
      for (const value of valuesAt(document, path)) if (!output.some((entry) => equal(entry, value))) output.push(deepClone(value));
    }
    return output;
  }
  aggregate(pipeline = []) {
    let documents = this.all();
    for (const stage of pipeline) {
      if (stage.$match) documents = documents.filter((entry) => matchesFilter(entry, stage.$match));
      else if (stage.$sort) documents.sort((a, b) => compareBySort(a, b, stage.$sort));
      else if (stage.$skip) documents = documents.slice(Number(stage.$skip) || 0);
      else if (stage.$limit) documents = documents.slice(0, Number(stage.$limit) || 0);
      else if (stage.$project) documents = documents.map((entry) => applyProjection(entry, stage.$project));
      else if (stage.$count) documents = [{ [stage.$count]: documents.length }];
      else if (stage.$unwind) {
        const path = String(stage.$unwind.path || stage.$unwind).replace(/^\$/, '');
        documents = documents.flatMap((entry) => (Array.isArray(getPath(entry, path)) ? getPath(entry, path) : []).map((value) => { const clone = deepClone(entry); setPath(clone, path, value); return clone; }));
      }
    }
    return new MemoryCursor(documents);
  }
  async createIndex(key, options = {}) {
    const name = options.name || Object.entries(key).map(([path, direction]) => `${path}_${direction}`).join('_');
    const existing = this._indexes.find((entry) => entry.name === name);
    if (existing) return name;
    this._indexes.push({ name, key: deepClone(key), ...deepClone(options) });
    return name;
  }
  async createIndexes(specifications = []) { return Promise.all(specifications.map((entry) => this.createIndex(entry.key, entry))); }
  listIndexes() { return new MemoryCursor(this._indexes); }
  async dropIndex(name) { const before = this._indexes.length; this._indexes = this._indexes.filter((entry) => entry.name !== name || name === '_id_'); return { ok: 1, dropped: before - this._indexes.length }; }
  async dropIndexes() { this._indexes = this._indexes.filter((entry) => entry.name === '_id_'); return { ok: 1 }; }
  watch() { return new MemoryCursor([]); }
}

export class MemoryDb {
  constructor(client, databaseName, options = {}) {
    this.client = client;
    this.databaseName = databaseName;
    this.options = options;
    this._collections = new Map();
  }
  collection(name) { if (!this._collections.has(name)) this._collections.set(name, new MemoryCollection(this, name)); return this._collections.get(name); }
  async createCollection(name) { return this.collection(name); }
  async dropCollection(name) { return this._collections.delete(name); }
  listCollections(filter = {}) {
    const values = Array.from(this._collections.keys()).map((name) => ({ name, type: 'collection' })).filter((entry) => matchesFilter(entry, filter));
    return new MemoryCursor(values);
  }
  async collections() { return Array.from(this._collections.values()); }
  async dropDatabase() { this._collections.clear(); return { ok: 1 }; }
  async command(command) {
    if (command.ping) return { ok: 1 };
    if (command.listCollections) return { ok: 1, cursor: { id: 0, ns: `${this.databaseName}.$cmd.listCollections`, firstBatch: await this.listCollections(command.filter || {}).toArray() } };
    if (command.create) { await this.createCollection(command.create); return { ok: 1 }; }
    if (command.drop) { await this.dropCollection(command.drop); return { ok: 1 }; }
    return { ok: 1 };
  }
}

class MemorySession {
  constructor(client) { this.client = client; this.inTransaction = false; this._afterCommit = []; this._afterRollback = []; }
  startTransaction() { this.inTransaction = true; return this; }
  afterCommit(callback) { this._afterCommit.push(callback); return this; }
  afterRollback(callback) { this._afterRollback.push(callback); return this; }
  async commitTransaction() { this.inTransaction = false; for (const callback of this._afterCommit.splice(0)) await callback(); return { ok: 1 }; }
  async abortTransaction() { this.inTransaction = false; for (const callback of this._afterRollback.splice(0)) await callback(); return { ok: 1 }; }
  async withTransaction(callback) { this.startTransaction(); try { const value = await callback(this); await this.commitTransaction(); return value; } catch (error) { await this.abortTransaction(); throw error; } }
  async endSession() { if (this.inTransaction) await this.abortTransaction(); }
}

export class MemoryMongoClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = { profile: 'testing', ...options };
    this.s = { connected: false, defaultDb: options.defaultDb || 'test' };
    this._databases = new Map();
  }
  async connect() { this.s.connected = true; this.emit('open', this); return this; }
  db(name = this.s.defaultDb) { if (!this._databases.has(name)) this._databases.set(name, new MemoryDb(this, name)); return this._databases.get(name); }
  startSession() { return new MemorySession(this); }
  async withSession(callback) { const session = this.startSession(); try { return await callback(session); } finally { await session.endSession(); } }
  async executeCommand(dbName, command) { return this.db(dbName).command(command); }
  capabilities() { return Object.freeze({ sessions: true, transactions: true, retryableWrites: false, topologyType: 'Memory' }); }
  async close() { this.s.connected = false; this.emit('close'); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export class ScriptedConnection extends EventEmitter {
  constructor(responses = []) { super(); this.responses = responses.slice(); this.commands = []; this.id = 'scripted'; this.address = 'scripted:0'; this.isReady = true; }
  enqueue(...responses) { this.responses.push(...responses); return this; }
  async command(command, options = {}) {
    this.commands.push({ command: deepClone(command), options: { ...options } });
    if (!this.responses.length) return { ok: 1 };
    const response = this.responses.shift();
    if (response instanceof Error) throw response;
    if (typeof response === 'function') return response(command, options, this);
    return deepClone(response);
  }
  async connect() { return this; }
  destroy() { this.isReady = false; this.emit('close'); }
}

export class FakeClock {
  constructor(now = 0) { this.now = Number(now) || 0; this.tasks = []; this.sequence = 0; }
  setTimeout(callback, delay = 0) { const id = ++this.sequence; this.tasks.push({ id, at: this.now + Math.max(0, Number(delay) || 0), callback }); this.tasks.sort((a, b) => a.at - b.at || a.id - b.id); return id; }
  clearTimeout(id) { this.tasks = this.tasks.filter((task) => task.id !== id); }
  async tick(ms = 0) { const target = this.now + Math.max(0, Number(ms) || 0); while (this.tasks[0]?.at <= target) { const task = this.tasks.shift(); this.now = task.at; await task.callback(); } this.now = target; }
  snapshot() { return Object.freeze({ now: this.now, pending: this.tasks.length }); }
}
