'use strict';

const { cloneSafe, deepFreeze, isPlainObject } = require('./support');


function copyState(state = {}) {
  return {
    type: state.type,
    operations: (state.operations || []).map((operation) => ({ name: operation.name, args: Array.isArray(operation.args) ? operation.args.slice() : [] })),
    options: { ...(state.options || {}) },
    messages: { ...(state.messages || {}) },
    metadata: cloneSafe(state.metadata || {}),
  };
}

class FieldReference {
  constructor(path) { this.path = String(path || ''); }
  toJSON() { return { $ref: this.path }; }
  toString() { return this.path; }
}

class RuleBuilder {
  constructor(type = undefined, state = null) {
    this._state = state ? copyState(state) : {
      type,
      operations: [],
      options: Object.create(null),
      messages: Object.create(null),
      metadata: Object.create(null),
    };
  }

  _clone(mutator) {
    const next = new RuleBuilder(undefined, this._state);
    mutator(next._state);
    return next;
  }

  type(type) { return this._clone((state) => { state.type = type; }); }
  use(name, ...args) {
    return this._clone((state) => {
      state.operations.push({ name: String(name), args });
    });
  }

  required(value = true) {
    if (!value) return this;
    return this._clone((state) => {
      state.operations = state.operations.filter((operation) => !['required', 'optional'].includes(operation.name));
      state.operations.push({ name: 'required', args: [] });
    });
  }
  optional(value = true) {
    if (!value) return this;
    return this._clone((state) => {
      state.operations = state.operations.filter((operation) => !['required', 'optional'].includes(operation.name));
      state.operations.push({ name: 'optional', args: [] });
    });
  }
  nullable(value = true) { return value ? this.use('nullable') : this; }
  present(value = true) { return value ? this.use('present') : this; }
  filled(value = true) { return value ? this.use('filled') : this; }
  prohibited(value = true) { return value ? this.use('prohibited') : this; }
  requiredIf(field, value = true) { return this.use('requiredIf', field instanceof FieldReference ? field : new FieldReference(field), value); }
  requiredUnless(field, value = true) { return this.use('requiredUnless', field instanceof FieldReference ? field : new FieldReference(field), value); }
  requiredWith(...fields) { return this.use('requiredWith', ...fields.flat()); }
  requiredWithout(...fields) { return this.use('requiredWithout', ...fields.flat()); }
  prohibitedIf(field, value = true) { return this.use('prohibitedIf', field instanceof FieldReference ? field : new FieldReference(field), value); }

  min(value) { return this.use('min', value); }
  max(value) { return this.use('max', value); }
  between(minimum, maximum) { return this.min(minimum).max(maximum); }
  minLength(value) { return this.use('minLength', value); }
  maxLength(value) { return this.use('maxLength', value); }
  length(value) { return this.use('length', value); }
  size(value) { return this.use('size', value); }
  regex(pattern, flags = undefined) { return this.use('regex', pattern, flags); }
  in(values) { return this.use('in', ...(Array.isArray(values) ? values : [values])); }
  notIn(values) { return this.use('notIn', ...(Array.isArray(values) ? values : [values])); }
  distinct(key = undefined) { return this.use('distinct', key); }
  startsWith(value) { return this.use('startsWith', value); }
  endsWith(value) { return this.use('endsWith', value); }
  contains(value) { return this.use('contains', value); }
  minBytes(value) { return this.use('minBytes', value); }
  maxBytes(value) { return this.use('maxBytes', value); }
  mime(types) { return this.use('mime', ...(Array.isArray(types) ? types : [types])); }
  extension(extensions) { return this.use('extension', ...(Array.isArray(extensions) ? extensions : [extensions])); }

  email(options = true) { return options === true ? this.use('isEmail') : this.use('isEmail', options); }
  url(options = true) { return options === true ? this.use('isURL') : this.use('isURL', options); }
  uuid(version = undefined) { return version === undefined ? this.use('isUUID') : this.use('isUUID', version); }
  ulid() { return this.use('isULID'); }
  ip(version = undefined) { return version === undefined ? this.use('isIP') : this.use('isIP', version); }
  json() { return this.use('isJSON'); }
  date(options = true) { return options === true ? this.use('isDate') : this.use('isDate', options); }

  same(field) { return this.use('same', field instanceof FieldReference ? field : new FieldReference(field)); }
  different(field) { return this.use('different', field instanceof FieldReference ? field : new FieldReference(field)); }
  confirmed(field = undefined) { return this.use('confirmed', field); }
  gtField(field) { return this.use('gtField', field instanceof FieldReference ? field : new FieldReference(field)); }
  gteField(field) { return this.use('gteField', field instanceof FieldReference ? field : new FieldReference(field)); }
  ltField(field) { return this.use('ltField', field instanceof FieldReference ? field : new FieldReference(field)); }
  lteField(field) { return this.use('lteField', field instanceof FieldReference ? field : new FieldReference(field)); }

  unique(collection, column = undefined, options = {}) { return this.use('unique', collection, column, options); }
  exists(collection, column = undefined, options = {}) { return this.use('exists', collection, column, options); }

  custom(callback, options = {}) { return this.use('custom', callback, options); }
  refine(callback, message = undefined, code = undefined) { return this.use('custom', callback, { message, code }); }
  compliance(callback, options = {}) { return this.use('compliance', callback, options); }

  default(value) { return this._clone((state) => { state.options.default = value; }); }
  when(condition, thenRule = undefined, elseRule = undefined) {
    return this._clone((state) => { state.options.when = { condition, thenRule, elseRule }; });
  }
  schema(schema) { return this._clone((state) => { state.options.schema = schema; }); }
  items(rule) { return this._clone((state) => { state.options.items = rule; }); }
  strict(enabled = true) { return this._clone((state) => { state.options.unknownKeys = enabled ? 'error' : 'preserve'; }); }
  stripUnknown(enabled = true) { return this._clone((state) => { state.options.unknownKeys = enabled ? 'strip' : 'preserve'; }); }

  trim(enabled = true) { return enabled ? this.use('trim') : this; }
  lowercase(enabled = true) { return enabled ? this.use('lowercase') : this; }
  uppercase(enabled = true) { return enabled ? this.use('uppercase') : this; }
  normalizeEmail(options = true) { return this.use('normalizeEmail', options); }
  coerce(options = true) { return this._clone((state) => { state.options.coerce = options; }); }
  transform(callback) { return this.use('transform', callback); }
  sanitize(callback = true) { return this._clone((state) => { state.options.sanitize = callback; }); }
  raw() { return this._clone((state) => { state.options.sanitize = false; }); }

  bail(enabled = true) { return this._clone((state) => { state.options.bail = enabled; }); }
  sensitive(classification = 'sensitive') { return this._clone((state) => { state.options.sensitive = classification || true; }); }
  message(rule, message = undefined) {
    return this._clone((state) => {
      if (message === undefined) state.messages['*'] = String(rule);
      else state.messages[String(rule)] = String(message);
    });
  }
  code(rule, code = undefined) {
    return this._clone((state) => {
      if (code === undefined) state.metadata.code = String(rule);
      else {
        state.metadata.codes ||= Object.create(null);
        state.metadata.codes[String(rule)] = String(code);
      }
    });
  }
  label(value) { return this._clone((state) => { state.metadata.label = String(value); }); }
  describe(value) { return this._clone((state) => { state.metadata.description = String(value); }); }
  meta(values) { return this._clone((state) => { Object.assign(state.metadata, cloneSafe(values || {})); }); }

  toSchemaRule() {
    const descriptor = {
      type: this._state.type,
      ...this._state.options,
      _fluent: this._state.operations.map((operation) => ({ name: operation.name, args: operation.args.slice() })),
      messages: { ...this._state.messages },
      meta: cloneSafe(this._state.metadata),
    };
    if (descriptor.type === undefined) delete descriptor.type;
    return descriptor;
  }

  compile(manager, options = {}) {
    if (!manager || typeof manager.compile !== 'function') throw new TypeError('RuleBuilder.compile() requires a ValidatorManager.');
    return manager.compile({ value: this }, options);
  }

  toJSON() { return this.toSchemaRule(); }
  freeze() { deepFreeze(this._state); return this; }
}

function typed(type, options = undefined) {
  let builder = new RuleBuilder(type);
  if (type === 'array' && options !== undefined) builder = builder.items(options);
  if (type === 'object' && options !== undefined) builder = builder.schema(options);
  return builder;
}

const Rule = Object.freeze({
  any: () => typed(undefined),
  string: () => typed('string'),
  number: () => typed('number'),
  integer: () => typed('integer'),
  boolean: () => typed('boolean'),
  bigint: () => typed('bigint'),
  date: () => typed('date'),
  array: (items = undefined) => typed('array', items),
  object: (schema = undefined) => typed('object', schema),
  buffer: () => typed('buffer'),
  file: () => typed(undefined).use('file'),
  email: (options = true) => typed('string').email(options),
  uuid: (version = undefined) => typed('string').uuid(version),
  ulid: () => typed('string').ulid(),
  url: (options = true) => typed('string').url(options),
  ip: (version = undefined) => typed('string').ip(version),
  json: () => typed('string').json(),
  ref: (path) => new FieldReference(path),
  custom: (callback, options = {}) => typed(undefined).custom(callback, options),
  from(value) {
    if (value instanceof RuleBuilder) return value;
    if (isPlainObject(value) && value._fluent) return new RuleBuilder(value.type, {
      type: value.type,
      operations: value._fluent,
      options: value,
      messages: value.messages || {},
      metadata: value.meta || {},
    });
    return typed(value);
  },
});

module.exports = { RuleBuilder, FieldReference, Rule };


