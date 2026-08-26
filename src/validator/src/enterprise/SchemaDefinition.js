'use strict';

const { cloneSafe, deepFreeze, isPlainObject } = require('./support');
const { RuleBuilder } = require('./RuleBuilder');

function optionalRule(rule, deep = false) {
  if (rule instanceof RuleBuilder) {
    let output = rule.optional();
    if (deep) {
      const descriptor = rule.toSchemaRule();
      if (isPlainObject(descriptor.schema)) {
        output = output.schema(new SchemaDefinition(descriptor.schema).deepPartial().fields);
      }
      if (descriptor.items instanceof RuleBuilder) {
        const item = descriptor.items;
        const itemDescriptor = item.toSchemaRule();
        if (isPlainObject(itemDescriptor.schema)) {
          output = output.items(item.schema(new SchemaDefinition(itemDescriptor.schema).deepPartial().fields));
        }
      } else if (isPlainObject(descriptor.items) && !descriptor.items._fluent) {
        output = output.items(new SchemaDefinition(descriptor.items).deepPartial().fields);
      }
    }
    return output;
  }
  if (typeof rule === 'string') {
    const parts = rule.split('|').map((part) => part.trim()).filter(Boolean).filter((part) => part !== 'required');
    if (!parts.includes('optional')) parts.push('optional');
    return parts.join('|');
  }
  if (isPlainObject(rule)) {
    const output = { ...rule, required: false, optional: true };
    if (deep && isPlainObject(rule.schema)) output.schema = new SchemaDefinition(rule.schema).deepPartial().fields;
    if (deep && isPlainObject(rule.items) && !rule.items._fluent) output.items = new SchemaDefinition(rule.items).deepPartial().fields;
    return output;
  }
  return rule;
}

class SchemaDefinition {
  constructor(fields = {}, options = {}) {
    if (!isPlainObject(fields)) throw new TypeError('Schema fields must be a plain object.');
    this.fields = { ...fields };
    this.options = cloneSafe(options);
  }

  extend(fields = {}) { return new SchemaDefinition({ ...this.fields, ...fields }, this.options); }
  merge(other) {
    const source = other instanceof SchemaDefinition ? other : new SchemaDefinition(other || {});
    return new SchemaDefinition({ ...this.fields, ...source.fields }, { ...this.options, ...source.options });
  }
  pick(fields = []) {
    const allowed = new Set(Array.isArray(fields) ? fields : [fields]);
    return new SchemaDefinition(Object.fromEntries(Object.entries(this.fields).filter(([key]) => allowed.has(key))), this.options);
  }
  omit(fields = []) {
    const blocked = new Set(Array.isArray(fields) ? fields : [fields]);
    return new SchemaDefinition(Object.fromEntries(Object.entries(this.fields).filter(([key]) => !blocked.has(key))), this.options);
  }
  partial() {
    return new SchemaDefinition(
      Object.fromEntries(Object.entries(this.fields).map(([key, rule]) => [key, optionalRule(rule, false)])),
      this.options,
    );
  }
  deepPartial() {
    return new SchemaDefinition(
      Object.fromEntries(Object.entries(this.fields).map(([key, rule]) => [key, optionalRule(rule, true)])),
      this.options,
    );
  }
  required() {
    const out = Object.create(null);
    for (const [key, rule] of Object.entries(this.fields)) {
      if (rule && typeof rule.required === 'function') out[key] = rule.required();
      else if (typeof rule === 'string') {
        const parts = rule.split('|').map((part) => part.trim()).filter(Boolean).filter((part) => part !== 'optional');
        out[key] = parts.includes('required') ? parts.join('|') : `required|${parts.join('|')}`;
      }
      else out[key] = { ...(rule || {}), required: true, optional: false };
    }
    return new SchemaDefinition(out, this.options);
  }
  unknownKeys(policy) { return new SchemaDefinition(this.fields, { ...this.options, unknownKeys: policy }); }
  strict(enabled = true) { return this.unknownKeys(enabled ? 'error' : 'preserve'); }
  stripUnknown(enabled = true) { return this.unknownKeys(enabled ? 'strip' : 'preserve'); }
  refine(callback, message = 'The input is invalid.', code = 'SCHEMA_REFINEMENT_FAILED', options = {}) {
    if (typeof callback !== 'function') throw new TypeError('Schema.refine() expects a function.');
    const refinements = [...(this.options.refinements || []), { callback, message, code, ...options }];
    return new SchemaDefinition(this.fields, { ...this.options, refinements });
  }
  transform(callback) {
    if (typeof callback !== 'function') throw new TypeError('Schema.transform() expects a function.');
    const transforms = [...(this.options.transforms || []), callback];
    return new SchemaDefinition(this.fields, { ...this.options, transforms });
  }
  version(value) { return new SchemaDefinition(this.fields, { ...this.options, version: String(value) }); }
  describe(value) { return new SchemaDefinition(this.fields, { ...this.options, description: String(value) }); }
  id(value) { return new SchemaDefinition(this.fields, { ...this.options, id: String(value) }); }
  compile(manager, options = {}) {
    if (!manager || typeof manager.compile !== 'function') throw new TypeError('SchemaDefinition.compile() requires a ValidatorManager.');
    return manager.compile(this, options);
  }
  toJSON() { return { fields: Object.fromEntries(Object.entries(this.fields).map(([key, rule]) => [key, rule && typeof rule.toJSON === 'function' ? rule.toJSON() : cloneSafe(rule)])), options: cloneSafe(this.options) }; }
  freeze() { deepFreeze(this.fields); deepFreeze(this.options); return this; }
}

const Schema = Object.freeze({
  object(fields = {}, options = {}) { return new SchemaDefinition(fields, options); },
  define(fields = {}, options = {}) { return new SchemaDefinition(fields, options); },
  from(value) { return value instanceof SchemaDefinition ? value : new SchemaDefinition(value || {}); },
});

module.exports = { SchemaDefinition, Schema };


