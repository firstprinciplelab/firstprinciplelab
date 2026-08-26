import { QueryBuilder } from './QueryBuilder.js';
// import { pluralize } from '../support/Str.js'; // Assuming helper exists, or simplified below:

export class Model {
  constructor(attributes = {}) {
    this.attributes = attributes;
    this.original = { ...attributes };
    this.exists = false;
  }

  // ----------------------------------------------
  // Configuration
  // ----------------------------------------------

  static get collection() {
    // Simple pluralizer: User -> users
    return this.name.toLowerCase() + 's';
  }

  static get primaryKey() {
    return '_id';
  }

  // ----------------------------------------------
  // Database Connection
  // ----------------------------------------------

  static getRawCollection() {
    // We access the global app instance to resolve the DB connection
    // This is the Active Record "Magic" link
    const db = global.app.resolve('db').getDb();
    return db.collection(this.collection);
  }

  static newFromBuilder(attributes = {}) {
    const instance = new this(attributes);
    instance.exists = true;
    instance.original = { ...attributes };
    return instance;
  }

  // ----------------------------------------------
  // Static Query Proxies
  // ----------------------------------------------

  static where(field, operator, value) {
    return (new QueryBuilder(this)).where(field, operator, value);
  }

  static async find(id) {
    // Basic ID lookup. Note: Mongo often requires ObjectId casting.
    // We assume ID is passed correctly or handle ObjectId import if needed.
    const { ObjectId } = await import('mongodb'); 
    
    let queryId = id;
    if (typeof id === 'string' && id.length === 24) {
        try { queryId = new ObjectId(id); } catch(e){}
    }

    return (new QueryBuilder(this)).where(this.primaryKey, queryId).first();
  }

  static async create(attributes) {
    const instance = new this(attributes);
    await instance.save();
    return instance;
  }

  static async all() {
    return (new QueryBuilder(this)).get();
  }

  // ----------------------------------------------
  // Instance Methods
  // ----------------------------------------------

  async save() {
    const collection = this.constructor.getRawCollection();

    if (this.exists) {
      // Update
      const dirty = this.getDirty();
      if (Object.keys(dirty).length > 0) {
        await collection.updateOne(
          { [this.constructor.primaryKey]: this.attributes[this.constructor.primaryKey] },
          { $set: dirty }
        );
      }
    } else {
      // Insert
      const result = await collection.insertOne(this.attributes);
      this.attributes[this.constructor.primaryKey] = result.insertedId;
      this.exists = true;
    }
    
    this.original = { ...this.attributes };
    return this;
  }

  getDirty() {
    const dirty = {};
    for (const key in this.attributes) {
      if (this.attributes[key] !== this.original[key]) {
        dirty[key] = this.attributes[key];
      }
    }
    return dirty;
  }

  toJSON() {
    return this.attributes;
  }
}