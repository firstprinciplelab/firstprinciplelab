'use strict';

import { deepFreeze } from './support.mjs';

export class UniversalFieldReference {
  constructor(path) { this.path = String(path); this.$ref = this.path; Object.freeze(this); }
  toJSON() { return { $ref: this.path }; }
}

export class UniversalRuleBuilder {
  constructor(type = 'any', state = {}) {
    this.type = type;
    this.operations = Object.freeze([...(state.operations || [])]);
    this.options = deepFreeze({ ...(state.options || {}) });
    this.messages = deepFreeze({ ...(state.messages || {}) });
    this.metaValue = deepFreeze({ ...(state.meta || {}) });
    Object.freeze(this);
  }
  use(name, ...args) { return this.with({ operations: [...this.operations, Object.freeze({ name: String(name), args: Object.freeze(args) })] }); }
  required() { return this.use('required'); }
  present() { return this.use('present'); }
  filled() { return this.use('filled'); }
  prohibited() { return this.use('prohibited'); }
  optional() { return this.use('optional'); }
  nullable() { return this.use('nullable'); }
  min(value) { return this.use('min', value); }
  max(value) { return this.use('max', value); }
  between(minimum, maximum) { return this.use('between', minimum, maximum); }
  minLength(value) { return this.use('minLength', value); }
  maxLength(value) { return this.use('maxLength', value); }
  length(value) { return this.use('length', value); }
  regex(pattern) { return this.use('regex', pattern); }
  in(...values) { return this.use('in', ...values.flat()); }
  notIn(...values) { return this.use('notIn', ...values.flat()); }
  email() { return this.use('isEmail'); }
  url(...protocols) { return this.use('isURL', ...protocols.flat()); }
  uuid() { return this.use('isUUID'); }
  ulid() { return this.use('isULID'); }
  ip() { return this.use('isIP'); }
  accepted() { return this.use('accepted'); }
  declined() { return this.use('declined'); }
  alpha() { return this.use('alpha'); }
  alphaNumeric() { return this.use('alphaNumeric'); }
  startsWith(value) { return this.use('startsWith', value); }
  endsWith(value) { return this.use('endsWith', value); }
  contains(value) { return this.use('contains', value); }
  finite() { return this.use('finite'); }
  multipleOf(value) { return this.use('multipleOf', value); }
  literal(value) { return this.use('literal', value); }
  oneOf(...values) { return this.use('in', ...values.flat()); }
  distinct(key = undefined) { return key === undefined ? this.use('distinct') : this.use('distinct', key); }
  json() { return this.use('isJSON'); }
  same(path) { return this.use('same', String(path?.path || path)); }
  different(path) { return this.use('different', String(path?.path || path)); }
  requiredIf(path, value) { return this.use('requiredIf', String(path?.path || path), value); }
  requiredUnless(path, value) { return this.use('requiredUnless', String(path?.path || path), value); }
  requiredWith(...paths) { return this.use('requiredWith', ...paths.flat().map((path) => String(path?.path || path))); }
  requiredWithAll(...paths) { return this.use('requiredWithAll', ...paths.flat().map((path) => String(path?.path || path))); }
  requiredWithout(...paths) { return this.use('requiredWithout', ...paths.flat().map((path) => String(path?.path || path))); }
  requiredWithoutAll(...paths) { return this.use('requiredWithoutAll', ...paths.flat().map((path) => String(path?.path || path))); }
  prohibitedIf(path, value) { return this.use('prohibitedIf', String(path?.path || path), value); }
  prohibitedUnless(path, value) { return this.use('prohibitedUnless', String(path?.path || path), value); }
  prohibitedWith(...paths) { return this.use('prohibitedWith', ...paths.flat().map((path) => String(path?.path || path))); }
  prohibitedWithout(...paths) { return this.use('prohibitedWithout', ...paths.flat().map((path) => String(path?.path || path))); }
  trim() { return this.use('trim'); }
  lower() { return this.use('lower'); }
  upper() { return this.use('upper'); }
  exists(collection, field = '_id', options = undefined) { return this.use('exists', collection, field, options); }
  unique(collection, field = undefined, ignore = undefined) { return this.use('unique', collection, field, ignore); }
  default(value) { return this.with({ options: { ...this.options, default: value } }); }
  coerce(value = true) { return this.with({ options: { ...this.options, coerce: value } }); }
  bail(value = true) { return this.with({ options: { ...this.options, bail: value } }); }
  sensitive(value = true) { return this.with({ options: { ...this.options, sensitive: value }, meta: { ...this.metaValue, sensitive: value } }); }
  items(rule) { return this.with({ options: { ...this.options, items: rule } }); }
  schema(schema) { return this.with({ options: { ...this.options, schema } }); }
  message(rule, message = undefined) { return message === undefined ? this.with({ messages: { ...this.messages, default: String(rule) } }) : this.with({ messages: { ...this.messages, [String(rule)]: String(message) } }); }
  describe(description) { return this.with({ meta: { ...this.metaValue, description: String(description) } }); }
  meta(values = {}) { return this.with({ meta: { ...this.metaValue, ...(values || {}) } }); }
  toSchemaRule() { return { type: this.type, _fluent: this.operations.map((entry) => ({ name: entry.name, args: [...entry.args] })), ...this.options, messages: { ...this.messages }, meta: { ...this.metaValue } }; }
  toJSON() { return this.toSchemaRule(); }
  with(changes = {}) { return new UniversalRuleBuilder(changes.type ?? this.type, { operations: changes.operations ?? this.operations, options: changes.options ?? this.options, messages: changes.messages ?? this.messages, meta: changes.meta ?? this.metaValue }); }
}

const factory = (type) => () => new UniversalRuleBuilder(type);
export const Rule = Object.freeze({
  literal: (value) => new UniversalRuleBuilder('any').literal(value), enum: (...values) => new UniversalRuleBuilder('any').in(...values.flat()), any: factory('any'), string: factory('string'), number: factory('number'), integer: factory('integer'), boolean: factory('boolean'), bigint: factory('bigint'), date: factory('date'), array: (items = undefined) => items === undefined ? new UniversalRuleBuilder('array') : new UniversalRuleBuilder('array').items(items), object: (schema = undefined) => schema === undefined ? new UniversalRuleBuilder('object') : new UniversalRuleBuilder('object').schema(schema), buffer: factory('buffer'), null: factory('null'), ref: (path) => new UniversalFieldReference(path), custom: (name, ...args) => new UniversalRuleBuilder('any').use(name, ...args),
});

export default Rule;
