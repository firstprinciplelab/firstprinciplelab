'use strict';

const { ValidationDatabaseAdapter } = require('./DatabaseAdapter');
const { ValidationAdapterError } = require('../errors');

function isPlainObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function stable(value) { return JSON.stringify(value, (_name, item) => typeof item === 'bigint' ? String(item) : item); }

class RawMongoValidationAdapter extends ValidationDatabaseAdapter {
  constructor(options = {}) {
    super();
    this.db = options.db || options.connection || null;
    this.modelResolver = options.modelResolver || null;
    this.tenantKey = options.tenantKey || 'tenant_id';
    this.teamKey = options.teamKey || 'team_id';
    this.softDeleteKey = options.softDeleteKey || 'deleted_at';
    this.maxInFlight = Math.max(1, Number(options.maxInFlight || 128));
    this.maxBatchSize = Math.max(1, Number(options.maxBatchSize || 1_000));
    this._inFlight = new Map();
    this.stats = { unique: 0, exists: 0, batches: 0, batchQueries: 0, deduped: 0, rejected: 0, failures: 0 };
  }

  async unique(query) { this.stats.unique++; const record = await this._findOne(query); return record == null; }
  async exists(query) { this.stats.exists++; const record = await this._findOne(query); return record != null; }

  async uniqueMany(queries = []) {
    const records = await this._resolveMany(queries);
    return queries.map((_query, index) => records[index] == null);
  }
  async existsMany(queries = []) {
    const records = await this._resolveMany(queries);
    return queries.map((_query, index) => records[index] != null);
  }

  async _resolveMany(queries = []) {
    const list = Array.from(queries || []);
    if (list.length > this.maxBatchSize) throw new ValidationAdapterError(`RawMongo validation batch exceeds ${this.maxBatchSize} queries.`);
    this.stats.batches++; this.stats.batchQueries += list.length;
    if (!list.length) return [];
    const grouped = new Map();
    for (let index = 0; index < list.length; index++) {
      const query = list[index];
      const descriptor = this._descriptor(query);
      const groupKey = stable([descriptor.collection, descriptor.column, descriptor.baseFilter]);
      const group = grouped.get(groupKey) || { descriptor, entries: [] };
      group.entries.push({ index, value: query.value, query });
      grouped.set(groupKey, group);
    }
    const output = new Array(list.length);
    await Promise.all([...grouped.values()].map(async (group) => {
      const records = await this._executeFindMany(group.descriptor.collection, group.descriptor.column, group.entries.map((entry) => entry.value), group.descriptor.baseFilter);
      if (records === null) {
        await Promise.all(group.entries.map(async (entry) => { output[entry.index] = await this._findOne(entry.query); }));
        return;
      }
      const byValue = new Map();
      for (const record of records) byValue.set(stable(record?.[group.descriptor.column]), record);
      for (const entry of group.entries) output[entry.index] = byValue.get(stable(entry.value)) || null;
    }));
    return output;
  }

  _descriptor({ collection, column, options = {}, context }) {
    if (!collection) throw new ValidationAdapterError('Database validation requires a collection or model name.');
    const baseFilter = {};
    if (options.where && isPlainObject(options.where)) Object.assign(baseFilter, options.where);
    if (options.ignore !== undefined && options.ignore !== null) baseFilter[options.ignoreColumn || '_id'] = { $ne: options.ignore };
    if (options.withTrashed !== true && options.softDeletes !== false) baseFilter[this.softDeleteKey] = null;
    if (options.global !== true) {
      if (context?.tenantId != null) baseFilter[options.tenantKey || this.tenantKey] = context.tenantId;
      if (context?.teamId != null) baseFilter[options.teamKey || this.teamKey] = context.teamId;
    }
    return { collection, column, baseFilter };
  }

  async _findOne(query) {
    query.context?.ensureActive?.();
    const descriptor = this._descriptor(query);
    const filter = { ...descriptor.baseFilter, [descriptor.column]: query.value };
    const key = stable([descriptor.collection, filter]);
    if (this._inFlight.has(key)) { this.stats.deduped++; return this._inFlight.get(key); }
    if (this._inFlight.size >= this.maxInFlight) { this.stats.rejected++; throw new ValidationAdapterError('RawMongo validation concurrency limit exceeded.', { maxInFlight: this.maxInFlight }); }
    const operation = this._executeFindOne(descriptor.collection, filter).finally(() => this._inFlight.delete(key));
    this._inFlight.set(key, operation);
    return operation;
  }

  async _target(collection) {
    if (typeof this.modelResolver === 'function') {
      const model = await this.modelResolver(collection);
      if (model) return model;
    }
    if (this.db?.collection) return this.db.collection(collection);
    return this.db;
  }

  async _executeFindOne(collection, filter) {
    try {
      const target = await this._target(collection);
      if (target?.findOne) return await target.findOne(filter);
      if (this.db?.findOne) return await this.db.findOne(collection, filter);
      throw new Error('No compatible RawMongo findOne API was supplied.');
    } catch (error) {
      this.stats.failures++;
      throw new ValidationAdapterError('RawMongo validation query failed.', { collection, filter }, error);
    }
  }

  async _executeFindMany(collection, column, values, baseFilter) {
    try {
      const target = await this._target(collection);
      if (!target?.find) return null;
      const cursor = target.find({ ...baseFilter, [column]: { $in: values } });
      if (cursor?.project) cursor.project({ [column]: 1 });
      if (cursor?.limit) cursor.limit(Math.max(values.length, 1));
      if (cursor?.toArray) return await cursor.toArray();
      if (Array.isArray(cursor)) return cursor;
      return null;
    } catch (error) {
      this.stats.failures++;
      throw new ValidationAdapterError('RawMongo validation batch query failed.', { collection, column, count: values.length }, error);
    }
  }

  health() { return { ok: this.db != null || this.modelResolver != null, available: this.db != null || this.modelResolver != null, inFlight: this._inFlight.size, maxInFlight: this.maxInFlight, maxBatchSize: this.maxBatchSize, capabilities: ['unique', 'exists', 'uniqueMany', 'existsMany'], stats: { ...this.stats } }; }
  snapshot() { return this.health(); }
}

module.exports = { RawMongoValidationAdapter };
