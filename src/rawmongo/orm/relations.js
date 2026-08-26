'use strict';

import { deepClone, getPath, setPath } from '../utils/document.js';
import { RawMongoConfigurationError } from '../errors.js';

const kDefinitions = Symbol.for('rawmongo.relationDefinitions');

function inferForeignKey(ModelClass) { return `${ModelClass.name.replace(/Model$/, '').toLowerCase()}_id`; }
function valueOf(model, path) { return model?.get ? model.get(path) : getPath(model?._doc || model || {}, path); }

export class RelationDefinition {
  constructor(type, RelatedModel, options = {}) {
    if (typeof RelatedModel !== 'function' && typeof RelatedModel !== 'string') {
      throw new RawMongoConfigurationError('Relation requires a related Model class or registered model name.');
    }
    this.type = type;
    this.model = RelatedModel;
    this.localField = options.localField || options.localKey || '_id';
    this.foreignField = options.foreignField || options.foreignKey || '_id';
    this.as = options.as || options.name || null;
    this.justOne = options.justOne ?? ['belongsTo', 'hasOne', 'morphOne'].includes(type);
    this.match = options.match || null;
    this.select = options.select || null;
    this.sort = options.sort || null;
    this.limit = options.limit || null;
    this.populate = options.populate || null;
    this.morphTypeField = options.morphTypeField || null;
    this.morphIdField = options.morphIdField || null;
    this.pivot = options.pivot || null;
    Object.freeze(this);
  }

  toPopulateConfig(name) {
    return {
      path: name,
      model: this.model,
      localField: this.localField,
      foreignField: this.foreignField,
      as: this.as || name,
      justOne: this.justOne,
      match: this.match,
      select: this.select,
      sort: this.sort,
      limit: this.limit,
      populate: this.populate,
      relationType: this.type,
    };
  }
}

export class Relation {
  constructor(parent, definition, name = null) {
    this.parent = parent;
    this.definition = definition;
    this.name = name;
    this.RelatedModel = resolveModel(parent?.constructor, definition.model);
    if (!this.RelatedModel) throw new RawMongoConfigurationError(`Could not resolve model for relation '${name || definition.type}'.`);
    this.builder = this._buildQuery();
  }

  _buildQuery() {
    const d = this.definition;
    const query = this.RelatedModel.query();
    if (d.match) query.where(deepClone(d.match));
    if (d.select) query.select(d.select);
    if (d.sort) query.orderBy(d.sort);
    if (d.limit) query.limit(d.limit);
    if (d.populate) query.populate(d.populate);

    switch (d.type) {
      case 'hasMany':
      case 'hasOne':
      case 'morphMany':
      case 'morphOne': {
        const value = valueOf(this.parent, d.localField);
        query.where(d.foreignField, value ?? null);
        if (d.morphTypeField) query.where(d.morphTypeField, this.parent.constructor.name);
        break;
      }
      case 'belongsTo': {
        const value = valueOf(this.parent, d.localField);
        query.where(d.foreignField, value ?? null);
        break;
      }
      case 'belongsToMany': {
        const values = valueOf(this.parent, d.localField) || [];
        query.whereIn(d.foreignField, Array.isArray(values) ? values : [values]);
        break;
      }
      default:
        throw new RawMongoConfigurationError(`Unsupported relation type '${d.type}'.`);
    }
    return query;
  }

  query() { return this.builder; }
  async get() { return this.definition.justOne ? this.builder.first() : this.builder.get(); }
  async first() { return this.builder.first(); }
  async count() { return this.builder.count(); }
  async exists() { return (await this.builder.count()) > 0; }
  async paginate(...args) { return this.builder.paginate(...args); }
  cursor(...args) { return this.builder.cursor(...args); }
  stream(...args) { return this.builder.stream(...args); }
  where(...args) { this.builder.where(...args); return this; }
  orderBy(...args) { this.builder.orderBy(...args); return this; }
  select(...args) { this.builder.select(...args); return this; }
  limit(...args) { this.builder.limit(...args); return this; }
  populate(...args) { this.builder.populate(...args); return this; }
  [Symbol.asyncIterator]() { return this.builder.cursor()[Symbol.asyncIterator](); }
}

export function relationDefinitions(ModelClass) {
  const own = Object.prototype.hasOwnProperty.call(ModelClass, kDefinitions) ? ModelClass[kDefinitions] : null;
  if (own) return own;
  const inherited = Object.getPrototypeOf(ModelClass)?.[kDefinitions];
  const store = new Map(inherited ? inherited : []);
  Object.defineProperty(ModelClass, kDefinitions, { value: store, writable: false, enumerable: false, configurable: false });
  return store;
}

export function defineRelation(ModelClass, name, definitionOrResolver) {
  if (!name) throw new TypeError('Relation name is required.');
  relationDefinitions(ModelClass).set(String(name), definitionOrResolver);
  return ModelClass;
}

export function getRelationDefinition(modelOrClass, name) {
  const ModelClass = typeof modelOrClass === 'function' ? modelOrClass : modelOrClass?.constructor;
  const raw = relationDefinitions(ModelClass).get(String(name));
  if (!raw) return null;
  if (raw instanceof RelationDefinition) return raw;
  if (typeof raw === 'function') {
    const result = raw.call(typeof modelOrClass === 'function' ? null : modelOrClass, modelOrClass);
    return normalizeDefinition(result);
  }
  return normalizeDefinition(raw);
}

export function createRelation(parent, name) {
  const definition = getRelationDefinition(parent, name);
  if (!definition) throw new RawMongoConfigurationError(`Relation '${name}' is not defined on ${parent?.constructor?.name || 'Model'}.`);
  return new Relation(parent, definition, name);
}

export function normalizeDefinition(value) {
  if (value instanceof RelationDefinition) return value;
  if (!value || typeof value !== 'object') throw new RawMongoConfigurationError('Invalid relation definition.');
  return new RelationDefinition(value.type, value.model || value.RelatedModel, value);
}

export const relations = Object.freeze({
  belongsTo(RelatedModel, options = {}) {
    return new RelationDefinition('belongsTo', RelatedModel, {
      localField: options.foreignKey || options.localField || `${String(typeof RelatedModel === 'function' ? RelatedModel.name : RelatedModel).replace(/Model$/, '').toLowerCase()}_id`,
      foreignField: options.ownerKey || options.foreignField || '_id',
      ...options,
      justOne: true,
    });
  },
  hasOne(RelatedModel, options = {}) {
    return new RelationDefinition('hasOne', RelatedModel, {
      localField: options.localKey || options.localField || '_id',
      foreignField: options.foreignKey || options.foreignField || inferForeignKey(options.parentModel || { name: 'model' }),
      ...options,
      justOne: true,
    });
  },
  hasMany(RelatedModel, options = {}) {
    return new RelationDefinition('hasMany', RelatedModel, {
      localField: options.localKey || options.localField || '_id',
      foreignField: options.foreignKey || options.foreignField || inferForeignKey(options.parentModel || { name: 'model' }),
      ...options,
      justOne: false,
    });
  },
  belongsToMany(RelatedModel, options = {}) {
    return new RelationDefinition('belongsToMany', RelatedModel, {
      localField: options.foreignKey || options.localField || `${String(typeof RelatedModel === 'function' ? RelatedModel.name : RelatedModel).replace(/Model$/, '').toLowerCase()}_ids`,
      foreignField: options.relatedKey || options.foreignField || '_id',
      ...options,
      justOne: false,
    });
  },
  morphMany(RelatedModel, name, options = {}) {
    return new RelationDefinition('morphMany', RelatedModel, {
      localField: options.localKey || '_id',
      foreignField: options.foreignKey || `${name}_id`,
      morphTypeField: options.typeField || `${name}_type`,
      ...options,
      justOne: false,
    });
  },
  morphOne(RelatedModel, name, options = {}) {
    return new RelationDefinition('morphOne', RelatedModel, {
      localField: options.localKey || '_id',
      foreignField: options.foreignKey || `${name}_id`,
      morphTypeField: options.typeField || `${name}_type`,
      ...options,
      justOne: true,
    });
  },
});

export async function loadRelations(models, names, options = {}) {
  const list = Array.isArray(models) ? models : [models];
  const paths = Array.isArray(names) ? names : String(names || '').split(',').map((value) => value.trim()).filter(Boolean);
  if (!list.length || !paths.length) return models;
  const ModelClass = list[0]?.constructor;
  const collection = ModelClass?.query?.();
  if (!collection) return models;
  collection.populate(paths.map((path) => {
    const definition = getRelationDefinition(ModelClass, path);
    return definition ? { ...definition.toPopulateConfig(path), ...(options[path] || {}) } : { path };
  }));
  await collection._applyPopulate(list);
  for (const model of list) for (const path of paths) model?._relations?.add?.(path);
  return models;
}

export function assignRelation(model, name, value) {
  if (!model._relations) Object.defineProperty(model, '_relations', { value: new Set(), configurable: true });
  model._relations.add(String(name));
  if (model._doc) setPath(model._doc, name, value);
  else setPath(model, name, value);
  return model;
}

function resolveModel(OwnerModel, value) {
  if (typeof value === 'function') return value;
  return OwnerModel?.resolve?.(value) || null;
}
