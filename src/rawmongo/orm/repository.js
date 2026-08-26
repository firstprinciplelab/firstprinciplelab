
'use strict';

// src/rawmongo/orm/repository.js

export class MongoRepository {
  constructor(model = null, options = {}) {
    this.model = model || this.model || options.model || null;
    if (!this.model) throw new Error('MongoRepository requires a model class.');
    this.options = options;
  }

  query() { return this.model.query(); }
  newQuery() { return this.query(); }
  collection() { return this.model.native(); }

  find(id) { return this.model.query().find(id); }
  findOrFail(id) { return this.model.query().where('_id', id).firstOrFail(); }
  firstWhere(...args) { return this.model.query().where(...args).first(); }
  where(...args) { return this.model.query().where(...args); }
  all() { return this.model.query().get(); }
  paginate(perPage = 15, page = 1) { return this.model.query().paginate(perPage, page); }
  create(attributes, options = {}) { return this.model.create(attributes, options); }
  updateWhere(filter, values, options = {}) { return this.model.query().where(filter).update(values, options); }
  deleteWhere(filter, options = {}) { return this.model.query().where(filter).delete(options); }

  async updateOrCreate(where, values = {}, options = {}) {
    const found = await this.model.query().where(where).first();
    if (found) {
      found.fill(values);
      await found.save(options);
      return found;
    }
    return this.model.create({ ...where, ...values }, options);
  }
}

export class TenantMongoRepository extends MongoRepository {
  constructor(model, tenantId, options = {}) {
    super(model, options);
    this.tenantId = tenantId;
    this.tenantKey = options.tenantKey || 'tenant_id';
  }

  query() {
    return super.query().where(this.tenantKey, this.tenantId);
  }

  create(attributes, options = {}) {
    return this.model.create({ ...attributes, [this.tenantKey]: this.tenantId }, options);
  }
}
