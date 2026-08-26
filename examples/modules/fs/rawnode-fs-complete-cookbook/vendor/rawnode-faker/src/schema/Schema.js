'use strict';

import { FakerField, SKIP_FIELD, field } from './Field.js';
import { FakerSchemaError } from '../core/errors.js';
import { getPath, isPlainObject, setPath } from '../core/utils.js';
import { fromJsonSchema } from './JsonSchema.js';

function normalizeField(definition) {
  if (definition instanceof FakerField) return definition;
  if (definition instanceof FakerSchema) return field.object(definition);
  if (typeof definition === 'function') return field.custom(definition);
  if (Array.isArray(definition)) {
    if (definition.length !== 1) throw new FakerSchemaError('Array field shorthand must contain exactly one item definition.');
    return field.array(normalizeField(definition[0]));
  }
  if (isPlainObject(definition)) {
    if ('type' in definition || 'generator' in definition || 'compute' in definition) {
      return fieldFromContract(definition);
    }
    return field.object(new FakerSchema('AnonymousObject', definition));
  }
  return field.literal(definition);
}

function fieldFromContract(contract) {
  const type = String(contract.type || (contract.compute ? 'computed' : 'any')).toLowerCase();
  let out;
  switch (type) {
    case 'string': out = field.string(contract); break;
    case 'email': out = field.email(contract.generator); break;
    case 'uuid': out = field.uuid(contract.generator); break;
    case 'url': out = field.url(contract.generator); break;
    case 'number': out = field.number(contract); break;
    case 'integer': out = field.integer(contract); break;
    case 'float': out = field.float(contract); break;
    case 'boolean': out = field.boolean(contract); break;
    case 'date': out = field.date(contract); break;
    case 'enum': out = field.enum(contract.values || contract.enum); break;
    case 'literal': out = field.literal(contract.value); break;
    case 'array': out = field.array(normalizeField(contract.items || field.any()), contract); break;
    case 'object': out = field.object(contract.schema instanceof FakerSchema ? contract.schema : new FakerSchema(contract.name || 'Object', contract.fields || contract.shape || {})); break;
    case 'computed': out = field.computed(contract.dependsOn || contract.dependencies || [], contract.compute); break;
    default: out = field.custom(contract.generator || (() => contract.value), contract); break;
  }

  if (contract.optional) out = out.optional(contract.optionalProbability ?? 0.5);
  if (contract.nullable) out = out.nullable(contract.nullableProbability ?? 0.1);
  if (Object.prototype.hasOwnProperty.call(contract, 'default')) out = out.default(contract.default);
  if (contract.unique) out = out.unique(contract.unique === true ? {} : contract.unique);
  if (contract.pattern) out = out.pattern(contract.pattern);
  if (contract.refine) out = out.refine(contract.refine, contract.message);
  if (contract.transform) out = out.transform(contract.transform);
  return out;
}

function topologicalOrder(fields) {
  const keys = Object.keys(fields);
  const state = new Map();
  const order = [];

  const visit = (key, trail = []) => {
    const status = state.get(key);
    if (status === 2) return;
    if (status === 1) {
      throw new FakerSchemaError(`Circular schema dependency: ${[...trail, key].join(' -> ')}`, {
        path: key,
      });
    }
    state.set(key, 1);
    const deps = fields[key].options.dependencies || [];
    for (const dependency of deps) {
      const root = String(dependency).split('.')[0];
      if (root === key) throw new FakerSchemaError(`Field "${key}" cannot depend on itself.`, { path: key });
      if (fields[root]) visit(root, [...trail, key]);
    }
    state.set(key, 2);
    order.push(key);
  };

  for (const key of keys) visit(key);
  return order;
}

export class FakerSchema {
  constructor(nameOrFields, fieldsOrOptions = {}, maybeOptions = {}) {
    if (typeof nameOrFields === 'string') {
      this.name = nameOrFields;
      this.options = { strict: true, version: '1.0.0', ...maybeOptions };
      this.fields = this._normalizeFields(fieldsOrOptions);
    } else {
      this.name = fieldsOrOptions.name || 'AnonymousSchema';
      this.options = { strict: true, version: '1.0.0', ...fieldsOrOptions };
      this.fields = this._normalizeFields(nameOrFields || {});
    }
    this._refinements = [];
    this._compiled = null;
  }

  static define(name, fields, options = {}) { return new FakerSchema(name, fields, options); }
  static from(name, contract, options = {}) { return new FakerSchema(name, contract, options); }
  static fromJSONSchema(name, contract, options = {}) { return fromJsonSchema(name, contract, options, FakerSchema); }

  _normalizeFields(fields) {
    if (!isPlainObject(fields)) throw new FakerSchemaError('Schema fields must be a plain object.');
    return Object.freeze(Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, normalizeField(value)])));
  }

  compile() {
    if (this._compiled) return this._compiled;
    const order = Object.freeze(topologicalOrder(this.fields));
    this._compiled = Object.freeze({
      name: this.name,
      version: this.options.version,
      order,
      fields: this.fields,
      generatedAt: Date.now(),
    });
    return this._compiled;
  }

  generate(faker, context = {}) {
    if (!faker) throw new FakerSchemaError(`Schema "${this.name}" requires a faker instance.`);
    const timer = faker.metrics.timer('schema_generate', { schema: this.name });
    const record = {};
    const compiled = this.compile();
    const baseContext = {
      ...context,
      faker,
      schema: this,
      record,
      root: context.root || record,
      index: context.index ?? 0,
      params: context.params || {},
    };

    try {
      for (const key of compiled.order) {
        const descriptor = compiled.fields[key];
        const value = descriptor._resolveSync({ ...baseContext, path: key, current: getPath(record, key) });
        if (value !== SKIP_FIELD) setPath(record, key, value);
      }
      this._applyRefinements(record, baseContext);
      const result = this.options.transform ? this.options.transform(record, baseContext) : record;
      const validation = this.validate(result, { throw: false });
      if (!validation.ok) throw new FakerSchemaError(`Generated value failed schema "${this.name}" validation.`, { issues: validation.issues });
      faker.metrics.increment('schema_generated_total', 1, { schema: this.name });
      faker.events.dispatch('faker:schema:generated', { schema: this.name, index: baseContext.index });
      return result;
    } catch (error) {
      faker.metrics.increment('schema_failed_total', 1, { schema: this.name });
      faker.events.dispatch('faker:schema:failed', { schema: this.name, message: error.message });
      throw error;
    } finally {
      timer();
    }
  }

  async generateAsync(faker, context = {}) {
    if (!faker) throw new FakerSchemaError(`Schema "${this.name}" requires a faker instance.`);
    const timer = faker.metrics.timer('schema_generate_async', { schema: this.name });
    const record = {};
    const compiled = this.compile();
    const baseContext = {
      ...context,
      faker,
      schema: this,
      record,
      root: context.root || record,
      index: context.index ?? 0,
      params: context.params || {},
    };

    try {
      for (const key of compiled.order) {
        const descriptor = compiled.fields[key];
        const value = await descriptor._resolveAsync({ ...baseContext, path: key, current: getPath(record, key) });
        if (value !== SKIP_FIELD) setPath(record, key, value);
      }
      await this._applyRefinementsAsync(record, baseContext);
      const result = this.options.transform ? await this.options.transform(record, baseContext) : record;
      const validation = await this.validateAsync(result, { throw: false });
      if (!validation.ok) throw new FakerSchemaError(`Generated value failed schema "${this.name}" validation.`, { issues: validation.issues });
      faker.metrics.increment('schema_generated_total', 1, { schema: this.name });
      faker.events.dispatch('faker:schema:generated', { schema: this.name, index: baseContext.index });
      return result;
    } catch (error) {
      faker.metrics.increment('schema_failed_total', 1, { schema: this.name });
      faker.events.dispatch('faker:schema:failed', { schema: this.name, message: error.message });
      throw error;
    } finally {
      timer();
    }
  }

  validate(value, options = {}) {
    const basePath = options.path || '';
    const issues = [];
    if (!isPlainObject(value)) {
      issues.push({ path: basePath, code: 'type', message: 'Expected an object.', value });
    } else {
      for (const [key, descriptor] of Object.entries(this.fields)) {
        const path = basePath ? `${basePath}.${key}` : key;
        issues.push(...descriptor.validate(getPath(value, key), { path, record: value, schema: this }));
      }
      if (this.options.strict) {
        for (const key of Object.keys(value)) {
          if (!Object.prototype.hasOwnProperty.call(this.fields, key)) {
            issues.push({ path: basePath ? `${basePath}.${key}` : key, code: 'unknown', message: 'Unknown field.', value: value[key] });
          }
        }
      }
      for (const refinement of this._refinements) {
        let ok = false;
        try { ok = refinement.validator(value, { schema: this }) === true; } catch {}
        if (!ok) issues.push({ path: basePath, code: 'refinement', message: refinement.message, value });
      }
    }
    const result = { ok: issues.length === 0, value, issues };
    if (!result.ok && options.throw !== false) {
      throw new FakerSchemaError(`Schema "${this.name}" validation failed.`, { issues });
    }
    return result;
  }

  async validateAsync(value, options = {}) {
    const result = this.validate(value, { ...options, throw: false });
    if (isPlainObject(value)) {
      // Re-run async-capable refinements and replace sync refinement issues.
      const baseIssues = result.issues.filter((issue) => issue.code !== 'refinement' || issue.path !== (options.path || ''));
      for (const refinement of this._refinements) {
        let ok = false;
        try { ok = await refinement.validator(value, { schema: this }); } catch {}
        if (!ok) baseIssues.push({ path: options.path || '', code: 'refinement', message: refinement.message, value });
      }
      result.issues = baseIssues;
      result.ok = baseIssues.length === 0;
    }
    if (!result.ok && options.throw !== false) throw new FakerSchemaError(`Schema "${this.name}" validation failed.`, { issues: result.issues });
    return result;
  }

  refine(validator, message = 'Schema refinement failed.') {
    if (typeof validator !== 'function') throw new TypeError('Schema refinement must be a function.');
    this._refinements.push({ validator, message });
    return this;
  }

  extend(nameOrFields, maybeFields = undefined) {
    const name = typeof nameOrFields === 'string' ? nameOrFields : `${this.name}Extended`;
    const fields = typeof nameOrFields === 'string' ? maybeFields : nameOrFields;
    const schema = new FakerSchema(name, { ...this.fields, ...fields }, this.options);
    schema._refinements = this._refinements.slice();
    return schema;
  }

  pick(...keys) {
    const list = keys.flat().map(String);
    const picked = {};
    for (const key of list) if (this.fields[key]) picked[key] = this.fields[key];
    return new FakerSchema(`${this.name}Pick`, picked, this.options);
  }

  omit(...keys) {
    const excluded = new Set(keys.flat().map(String));
    const fields = Object.fromEntries(Object.entries(this.fields).filter(([key]) => !excluded.has(key)));
    return new FakerSchema(`${this.name}Omit`, fields, this.options);
  }

  describe() {
    return {
      name: this.name,
      version: this.options.version,
      strict: this.options.strict,
      order: this.compile().order,
      fields: Object.fromEntries(Object.entries(this.fields).map(([key, descriptor]) => [key, descriptor.describeDefinition()])),
      refinements: this._refinements.length,
    };
  }

  clone(name = this.name) {
    const schema = new FakerSchema(name, { ...this.fields }, this.options);
    schema._refinements = this._refinements.slice();
    return schema;
  }

  _applyRefinements(record, context) {
    for (const refinement of this._refinements) {
      const result = refinement.validator(record, context);
      if (result && typeof result.then === 'function') {
        throw new FakerSchemaError(`Async schema refinement encountered in synchronous generation for "${this.name}".`);
      }
      if (result !== true) throw new FakerSchemaError(typeof refinement.message === 'function' ? refinement.message(record, context) : refinement.message);
    }
  }

  async _applyRefinementsAsync(record, context) {
    for (const refinement of this._refinements) {
      if (await refinement.validator(record, context) !== true) {
        throw new FakerSchemaError(typeof refinement.message === 'function' ? refinement.message(record, context) : refinement.message);
      }
    }
  }
}

export function defineSchema(name, fields, options = {}) {
  return new FakerSchema(name, fields, options);
}

export { field, FakerField } from './Field.js';
export default FakerSchema;
