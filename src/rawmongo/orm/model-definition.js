'use strict';

import { canonicalHash } from '../utils/canonical.js';
import { relationDefinitions, normalizeDefinition } from './relations.js';

const cache = new WeakMap();

function array(value) { return Object.freeze(Array.isArray(value) ? [...value] : []); }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
function frozenObject(value) { return Object.freeze({ ...(object(value) || {}) }); }
function safeRelation(value) {
  try {
    const relation = normalizeDefinition(value);
    return Object.freeze({
      type: relation.type,
      model: typeof relation.model === 'function' ? relation.model.name : relation.model,
      localField: relation.localField,
      foreignField: relation.foreignField,
      as: relation.as,
      justOne: relation.justOne,
      match: relation.match,
      select: relation.select,
      sort: relation.sort,
      limit: relation.limit,
      populate: relation.populate,
      morphTypeField: relation.morphTypeField,
      morphIdField: relation.morphIdField,
      pivot: relation.pivot,
    });
  } catch {
    return null;
  }
}

function compileRelations(ModelClass) {
  const output = Object.create(null);
  for (const [name, raw] of relationDefinitions(ModelClass)) {
    // Resolver relations need an instance and therefore remain lazy in the
    // descriptor. Their names are still authoritative for type generation.
    if (typeof raw === 'function') output[name] = Object.freeze({ lazy: true, resolver: raw.name || null });
    else output[name] = safeRelation(raw) || Object.freeze({ invalid: true });
  }
  return Object.freeze(output);
}

function compileFields(ModelClass) {
  const meta = ModelClass._schemaMeta?.();
  if (!meta?.entries && !meta?.rules) return Object.freeze({});
  const output = Object.create(null);
  const entries = meta.entries || Object.entries(meta.rules || {}).map(([path, rule]) => ({ path, rule }));
  for (const { path, rule } of entries) {
    const type = rule?.type;
    output[path] = Object.freeze({
      path,
      type: typeof type === 'function' ? type.name : String(type || 'any'),
      required: rule?.required === true,
      nullable: rule?.nullable === true,
      immutable: rule?.immutable === true,
      encrypted: rule?.encrypted === true,
      default: typeof rule?.default === 'function' ? '[function]' : rule?.default,
      enum: Array.isArray(rule?.enum) ? Object.freeze([...rule.enum]) : null,
      arrayOf: typeof rule?.of === 'function' ? rule.of.name : rule?.of || null,
    });
  }
  return Object.freeze(output);
}

/** Immutable runtime contract shared by Model, Studio, schema tooling and types. */
export class ModelDefinition {
  constructor(ModelClass, input = {}) {
    this.kind = 'rawmongo-model';
    this.id = String(input.id || ModelClass.modelName || ModelClass.name);
    this.version = String(input.version || ModelClass.schemaVersion || 1);
    this.model = ModelClass;
    this.collection = String(input.collection || ModelClass.collectionName);
    this.database = input.database ?? ModelClass._resolveDbName?.() ?? ModelClass.database ?? null;
    this.connection = input.connection ?? ModelClass.connection ?? null;
    this.discriminator = input.discriminator ?? ModelClass.discriminator ?? null;
    this.fields = input.fields || compileFields(ModelClass);
    this.schema = ModelClass.schema || null;
    this.casts = frozenObject(ModelClass.casts);
    this.defaults = frozenObject(ModelClass.defaults);
    this.assignment = Object.freeze({
      fillable: array(ModelClass.fillable),
      guarded: array(ModelClass.guarded),
    });
    this.serialization = Object.freeze({
      hidden: array(ModelClass.hidden),
      visible: Array.isArray(ModelClass.visible) ? array(ModelClass.visible) : null,
      appends: array(ModelClass.appends),
      virtuals: Object.freeze(Array.from(ModelClass._virtuals?.keys?.() || [])),
      serializeVirtuals: ModelClass.serializeVirtuals === true,
    });
    this.timestamps = Object.freeze({
      enabled: ModelClass.timestamps === true,
      createdAt: ModelClass.createdAt || 'createdAt',
      updatedAt: ModelClass.updatedAt || 'updatedAt',
    });
    this.softDeletes = Object.freeze({
      enabled: ModelClass.softDeletes === true,
      field: ModelClass.deletedAt || 'deletedAt',
    });
    const tenancy = object(ModelClass.tenancy) || {};
    this.tenancy = Object.freeze({
      enabled: !!(ModelClass.tenantKey || tenancy.key || tenancy.required),
      required: tenancy.required === true,
      field: ModelClass.tenantKey || tenancy.key || null,
      databasePerTenant: tenancy.databasePerTenant === true,
    });
    this.concurrency = Object.freeze({
      enabled: !!ModelClass.versionKey,
      versionKey: ModelClass.versionKey || null,
    });
    this.identity = Object.freeze({
      primaryKey: ModelClass.primaryKey || '_id',
      fields: array(ModelClass.identityFields),
      tenant: this.tenancy.field,
      version: this.concurrency.versionKey,
    });
    this.scopes = Object.freeze({
      local: Object.freeze(Array.from(ModelClass._scopeRegistry?.().keys?.() || [])),
      global: Object.freeze(Object.keys(object(ModelClass.globalScopes) || {})),
    });
    this.relations = input.relations || compileRelations(ModelClass);
    this.hooks = typeof ModelClass.hookSummary === 'function'
      ? ModelClass.hookSummary()
      : Object.freeze({ pre: Object.freeze({}), post: Object.freeze({}) });
    this.validation = Object.freeze({
      strategy: typeof ModelClass.validatorStrategy === 'string'
        ? ModelClass.validatorStrategy
        : ModelClass.validatorStrategy?.name || null,
      strict: ModelClass.strict === true,
    });
    this.indexes = Object.freeze([...(Array.isArray(ModelClass.indexes) ? ModelClass.indexes : [])]);
    this.cache = frozenObject(ModelClass.cachePolicy || ModelClass.cache);
    this.audit = frozenObject(ModelClass.auditPolicy);
    this.events = frozenObject(ModelClass.eventPolicy);
    this.protection = frozenObject(ModelClass.fieldProtection);
    this.policies = frozenObject(ModelClass.persistencePolicies);
    this.compiledAt = new Date().toISOString();
    this.fingerprint = canonicalHash(this.toJSON({ includeRuntime: false, includeCompiledAt: false }));
    Object.freeze(this);
  }

  toJSON(options = {}) {
    const output = {
      kind: this.kind,
      id: this.id,
      version: this.version,
      collection: this.collection,
      database: this.database,
      connection: this.connection,
      discriminator: this.discriminator,
      fields: this.fields,
      casts: this.casts,
      defaults: this.defaults,
      assignment: this.assignment,
      serialization: this.serialization,
      timestamps: this.timestamps,
      softDeletes: this.softDeletes,
      tenancy: this.tenancy,
      concurrency: this.concurrency,
      identity: this.identity,
      scopes: this.scopes,
      relations: this.relations,
      hooks: this.hooks,
      validation: this.validation,
      indexes: this.indexes,
      cache: this.cache,
      audit: this.audit,
      events: this.events,
      protection: this.protection,
      policies: this.policies,
    };
    if (options.includeCompiledAt !== false) output.compiledAt = this.compiledAt;
    if (options.includeRuntime === true) output.model = this.model;
    if (this.fingerprint) output.fingerprint = this.fingerprint;
    return output;
  }

  static compile(ModelClass, options = {}) {
    if (typeof ModelClass !== 'function') throw new TypeError('ModelDefinition.compile(ModelClass) requires a model class.');
    if (options.refresh !== true && cache.has(ModelClass)) return cache.get(ModelClass);
    const custom = typeof ModelClass.definition === 'function'
      ? ModelClass.definition()
      : object(ModelClass.definition) || object(ModelClass.modelDefinition) || {};
    const definition = new ModelDefinition(ModelClass, { ...custom, ...(options.overrides || {}) });
    cache.set(ModelClass, definition);
    return definition;
  }

  static invalidate(ModelClass) { return cache.delete(ModelClass); }
  static has(ModelClass) { return cache.has(ModelClass); }
}

export function compileModelDefinition(ModelClass, options = {}) {
  return ModelDefinition.compile(ModelClass, options);
}

export default ModelDefinition;
