'use strict';

const { ValidationDatabaseAdapter } = require('./DatabaseAdapter');
const { ValidationAdapterError } = require('../errors');

function isPlainObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

class RawMongoValidationAdapter extends ValidationDatabaseAdapter {
  constructor(options = {}) {
    super();
    this.db = options.db || options.connection || null;
    this.modelResolver = options.modelResolver || null;
    this.tenantKey = options.tenantKey || 'tenant_id';
    this.teamKey = options.teamKey || 'team_id';
    this.softDeleteKey = options.softDeleteKey || 'deleted_at';
    this._inFlight = new Map();
  }

  async unique(query) {
    const record = await this._findOne(query);
    return record == null;
  }

  async exists(query) {
    const record = await this._findOne(query);
    return record != null;
  }

  async _findOne({ collection, column, value, options = {}, context }) {
    if (!collection) throw new ValidationAdapterError('Database validation requires a collection or model name.');
    const filter = { [column]: value };
    if (options.where && isPlainObject(options.where)) Object.assign(filter, options.where);
    if (options.ignore !== undefined && options.ignore !== null) {
      const ignoreColumn = options.ignoreColumn || '_id';
      filter[ignoreColumn] = { $ne: options.ignore };
    }
    if (options.withTrashed !== true && options.softDeletes !== false) filter[this.softDeleteKey] = null;
    if (options.global !== true) {
      if (context?.tenantId != null) filter[options.tenantKey || this.tenantKey] = context.tenantId;
      if (context?.teamId != null) filter[options.teamKey || this.teamKey] = context.teamId;
    }

    const key = JSON.stringify([collection, filter], (_name, item) => typeof item === 'bigint' ? String(item) : item);
    if (this._inFlight.has(key)) return this._inFlight.get(key);
    const operation = this._executeFindOne(collection, filter).finally(() => this._inFlight.delete(key));
    this._inFlight.set(key, operation);
    return operation;
  }

  async _executeFindOne(collection, filter) {
    try {
      if (typeof this.modelResolver === 'function') {
        const model = await this.modelResolver(collection);
        if (model?.findOne) return await model.findOne(filter);
      }
      if (this.db?.collection) {
        const target = this.db.collection(collection);
        if (target?.findOne) return await target.findOne(filter);
      }
      if (this.db?.findOne) return await this.db.findOne(collection, filter);
      throw new Error('No compatible RawMongo findOne API was supplied.');
    } catch (error) {
      throw new ValidationAdapterError('RawMongo validation query failed.', { collection, filter }, error);
    }
  }
}

module.exports = { RawMongoValidationAdapter };
