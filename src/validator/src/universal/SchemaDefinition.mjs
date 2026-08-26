'use strict';

import { cloneSafe, deepFreeze, isPlainObject } from './support.mjs';

export class UniversalSchemaDefinition {
  constructor(fields = {}, options = {}) {
    if (!isPlainObject(fields)) throw new TypeError('Schema fields must be a plain object.');
    this.fields = deepFreeze({ ...fields });
    this.options = deepFreeze({ ...options });
    Object.freeze(this);
  }
  unknownKeys(policy) { return this.withOptions({ unknownKeys: policy }); }
  stripUnknown() { return this.unknownKeys('strip'); }
  passthrough() { return this.unknownKeys('preserve'); }
  strict() { return this.unknownKeys('error'); }
  id(value) { return this.withOptions({ id: String(value) }); }
  version(value) { return this.withOptions({ version: String(value) }); }
  describe(value) { return this.withOptions({ description: String(value) }); }
  coerce(value = true) { return this.withOptions({ coerce: value }); }
  refine(callback, options = {}) { return this.withOptions({ refinements: [...(this.options.refinements || []), { callback, ...options }] }); }
  transform(callback) { return this.withOptions({ transforms: [...(this.options.transforms || []), callback] }); }
  extend(fields = {}) { return new UniversalSchemaDefinition({ ...this.fields, ...fields }, this.options); }
  merge(schema) { const source = schema instanceof UniversalSchemaDefinition ? schema : new UniversalSchemaDefinition(schema); return new UniversalSchemaDefinition({ ...this.fields, ...source.fields }, { ...this.options, ...source.options }); }
  pick(...names) { const selected = new Set(names.flat().map(String)); return new UniversalSchemaDefinition(Object.fromEntries(Object.entries(this.fields).filter(([name]) => selected.has(name))), this.options); }
  omit(...names) { const omitted = new Set(names.flat().map(String)); return new UniversalSchemaDefinition(Object.fromEntries(Object.entries(this.fields).filter(([name]) => !omitted.has(name))), this.options); }
  partial(...names) { const selected = names.flat().map(String); const all = selected.length === 0; return new UniversalSchemaDefinition(Object.fromEntries(Object.entries(this.fields).map(([name, rule]) => [name, optionalRule(rule, all || selected.includes(name))])), this.options); }
  withOptions(options = {}) { return new UniversalSchemaDefinition(this.fields, { ...this.options, ...options }); }
  toSchema() { return { fields: { ...this.fields }, options: cloneSafe(this.options, { cycles: 'allow', blocked: 'strip', getters: 'skip' }) }; }
  toJSON() { return this.toSchema(); }
}

function optionalRule(rule, enabled) {
  if (!enabled) return rule;
  if (rule && typeof rule.optional === 'function') return rule.optional();
  if (typeof rule === 'string') return rule.split('|').includes('optional') ? rule : `${rule}|optional`;
  if (Array.isArray(rule)) return [rule[0], { ...(rule[1] || {}), optional: true }];
  if (isPlainObject(rule)) return { ...rule, optional: true };
  return rule;
}

export const Schema = Object.freeze({ object: (fields = {}, options = {}) => new UniversalSchemaDefinition(fields, options), from: (schema, options = {}) => schema instanceof UniversalSchemaDefinition ? schema : new UniversalSchemaDefinition(schema, options) });
export default Schema;
