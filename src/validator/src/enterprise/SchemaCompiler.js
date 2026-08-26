'use strict';

const { RuleParser } = require('./RuleParser');
const { schemaHash, deepFreeze, cloneSafe, normalizePath } = require('./support');
const { ValidationConfigurationError } = require('./errors');
const { PHASES } = require('./constants');

function isAsyncFunction(fn) {
  return typeof fn === 'function' && fn.constructor?.name === 'AsyncFunction';
}

function isSerializable(value, seen = new WeakSet()) {
  if (value == null) return true;
  const type = typeof value;
  if (['string', 'number', 'boolean', 'bigint', 'undefined'].includes(type)) return true;
  if (type === 'function' || type === 'symbol') return false;
  if (value instanceof RegExp || value instanceof Date || Buffer.isBuffer(value)) return true;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item) => isSerializable(item, seen));
  return Object.values(value).every((item) => isSerializable(item, seen));
}

class CompiledField {
  constructor(options = {}) {
    Object.assign(this, options);
    deepFreeze(this.operations);
    deepFreeze(this.options);
    deepFreeze(this.messages);
    deepFreeze(this.meta);
    Object.freeze(this.path);
    Object.freeze(this);
  }

  describe() {
    return {
      field: this.field,
      path: this.path.slice(),
      wildcard: this.wildcard,
      type: typeof this.type === 'function' ? this.type.name || 'constructor' : this.type,
      optional: this.optional,
      nullable: this.nullable,
      async: this.async,
      workerSafe: this.workerSafe,
      conditional: this.conditional ? {
        async: this.conditional.async,
        hasThen: Boolean(this.conditional.thenField),
        hasElse: Boolean(this.conditional.elseField),
      } : null,
      operations: this.operations.map((operation) => ({
        name: operation.name,
        phase: operation.phase,
        async: operation.async,
        args: operation.args.map((value) => typeof value === 'function' ? `[Function ${value.name || 'anonymous'}]` : value),
      })),
      options: cloneSafe(this.options),
      meta: cloneSafe(this.meta),
    };
  }
}

const COMPILED_FIELD_MAPS = new WeakMap();

class CompiledSchema {
  constructor(options = {}) {
    this.id = options.id;
    this.version = options.version || '1';
    this.description = options.description || null;
    this.fields = options.fields;
    COMPILED_FIELD_MAPS.set(this, new Map(options.fields.map((field) => [field.field, field])));
    this.options = deepFreeze(options.options || Object.create(null));
    this.registryGeneration = options.registryGeneration;
    this.async = options.async === true;
    this.workerSafe = options.workerSafe === true;
    this.diagnostics = deepFreeze(options.diagnostics || []);
    this.sourceHash = options.sourceHash;
    Object.freeze(this.fields);
    Object.freeze(this);
  }

  isAsync() { return this.async; }
  get(field) { return COMPILED_FIELD_MAPS.get(this)?.get(field) || null; }
  describe() {
    return {
      id: this.id,
      version: this.version,
      description: this.description,
      async: this.async,
      workerSafe: this.workerSafe,
      registryGeneration: this.registryGeneration,
      options: cloneSafe(this.options),
      diagnostics: cloneSafe(this.diagnostics),
      fields: this.fields.map((field) => field.describe()),
    };
  }
  toJSON() { return this.describe(); }
  toJSONSchema() {
    const properties = Object.create(null);
    const required = [];
    for (const field of this.fields) {
      if (field.wildcard || field.path.length !== 1) continue;
      const schema = Object.create(null);
      const type = typeof field.type === 'string' ? field.type : undefined;
      if (type) schema.type = type === 'integer' ? 'integer' : type === 'buffer' ? 'string' : type;
      for (const operation of field.operations) {
        if (operation.name === 'minLength') schema.minLength = Number(operation.args[0]);
        if (operation.name === 'maxLength') schema.maxLength = Number(operation.args[0]);
        if (operation.name === 'min') schema.minimum = Number(operation.args[0]);
        if (operation.name === 'max') schema.maximum = Number(operation.args[0]);
        if (operation.name === 'regex' && operation.args[0] instanceof RegExp) schema.pattern = operation.args[0].source;
        if (operation.name === 'in') schema.enum = cloneSafe(operation.args);
      }
      if (field.nested) {
        if (field.type === 'array') {
          const nestedSchema = field.nested.toJSONSchema();
          schema.items = field.nestedScalar
            ? (nestedSchema.properties?.$value || {})
            : nestedSchema;
        } else {
          Object.assign(schema, field.nested.toJSONSchema());
        }
      }
      if (field.meta.description) schema.description = field.meta.description;
      properties[field.field] = schema;
      if (field.operations.some((operation) => operation.name === 'required')) required.push(field.field);
    }
    const out = { type: 'object', properties };
    if (required.length) out.required = required;
    if (this.options.unknownKeys === 'error' || this.options.unknownKeys === 'strip') out.additionalProperties = false;
    return out;
  }
  toOpenApiSchema() { return this.toJSONSchema(); }
}

class SchemaCompiler {
  constructor(options = {}) {
    if (!options.registry) throw new TypeError('SchemaCompiler requires a RuleRegistry.');
    this.registry = options.registry;
    this.configuration = options.configuration;
    this.parser = new RuleParser(this.registry, { strict: this.configuration?.get?.('strictSchema', false) });
    this.bsonTypes = options.bsonTypes || Object.create(null);
  }

  compile(rawSchema, overrides = {}) {
    if (rawSchema instanceof CompiledSchema) return rawSchema;
    const parsedSchema = this.parser.parseSchema(rawSchema);
    const schemaOptions = {
      ...(parsedSchema.options || {}),
      ...(overrides.schema || {}),
    };
    if (schemaOptions.unknownKeys == null) schemaOptions.unknownKeys = overrides.unknownKeys || this.configuration?.get?.('unknownKeys', 'preserve');
    const diagnostics = [];
    const fields = [];

    for (const [field, rawRule] of Object.entries(parsedSchema.fields)) {
      fields.push(this._compileField(field, rawRule, diagnostics, overrides));
    }

    const sourceHash = schemaHash({ schema: parsedSchema.fields, options: schemaOptions, generation: this.registry.generation });
    const id = schemaOptions.id || `schema:${sourceHash.slice(0, 24)}`;
    const schemaCallbacks = [
      ...(schemaOptions.refinements || []).map((entry) => entry?.callback),
      ...(schemaOptions.transforms || []),
    ].filter((callback) => typeof callback === 'function');
    const async = fields.some((field) => field.async) || schemaCallbacks.some(isAsyncFunction);
    const workerSafe = fields.every((field) => field.workerSafe) && schemaCallbacks.length === 0;

    return new CompiledSchema({
      id,
      version: schemaOptions.version || '1',
      description: schemaOptions.description || null,
      fields,
      options: schemaOptions,
      registryGeneration: this.registry.generation,
      async,
      workerSafe,
      diagnostics,
      sourceHash,
    });
  }

  _compileField(field, rawRule, diagnostics, overrides) {
    const parsed = this.parser.parse(rawRule);
    const operations = [];
    let optional = false;
    let nullable = false;
    let workerSafe = typeof parsed.type !== 'function';
    let asynchronous = false;

    for (let index = 0; index < parsed.operations.length; index++) {
      const operation = parsed.operations[index];
      if (operation.name === 'optional') { optional = true; continue; }
      if (operation.name === 'nullable') { nullable = true; continue; }
      const definition = this.registry.get(operation.name);
      if (!definition) {
        const diagnostic = { level: this.configuration?.get?.('strictSchema', false) ? 'error' : 'warning', code: 'UNKNOWN_RULE', field, rule: operation.name };
        diagnostics.push(diagnostic);
        if (diagnostic.level === 'error') throw new ValidationConfigurationError(`Unknown validation rule [${operation.name}] on field [${field}].`, diagnostic);
        continue;
      }
      let args = operation.args || [];
      let compiled = null;
      if (definition.compile) {
        compiled = definition.compile(args, { field, schema: parsed.source });
        if (compiled && Array.isArray(compiled.args)) args = compiled.args;
      }
      const operationAsync = definition.async || args.some(isAsyncFunction);
      asynchronous ||= operationAsync;
      workerSafe &&= definition.workerSafe && isSerializable(args);
      operations.push(Object.freeze({
        index,
        name: definition.name,
        definition,
        args,
        phase: definition.phase,
        kind: definition.kind,
        async: operationAsync,
        workerSafe: definition.workerSafe,
        compiled,
      }));
    }

    if (parsed.options.when && typeof parsed.options.when.condition === 'function') workerSafe = false;
    if (typeof parsed.options.when === 'function') workerSafe = false;
    if (typeof parsed.options.default === 'function') workerSafe = false;
    if (typeof parsed.options.sanitize === 'function') workerSafe = false;

    operations.sort((left, right) => left.phase - right.phase || left.index - right.index);

    let nested = null;
    let nestedScalar = false;
    const nestedSource = parsed.options.schema || parsed.options.items;
    if (nestedSource) {
      const looksLikeFieldRule = nestedSource && (
        typeof nestedSource === 'string' ||
        typeof nestedSource === 'function' ||
        Array.isArray(nestedSource) ||
        nestedSource.constructor?.name === 'RuleBuilder' ||
        Array.isArray(nestedSource._fluent)
      );
      nestedScalar = parsed.type === 'array' && looksLikeFieldRule;
      nested = this.compile(nestedScalar ? { $value: nestedSource } : nestedSource, { ...overrides, schema: { unknownKeys: parsed.options.unknownKeys } });
      asynchronous ||= nested.async;
      workerSafe &&= nested.workerSafe;
    }

    let conditional = null;
    const when = parsed.options.when;
    if (when && typeof when === 'object' && (Object.prototype.hasOwnProperty.call(when, 'thenRule') || Object.prototype.hasOwnProperty.call(when, 'elseRule'))) {
      const conditionAsync = isAsyncFunction(when.condition);
      const thenField = when.thenRule == null ? null : this._compileField(field, when.thenRule, diagnostics, overrides);
      const elseField = when.elseRule == null ? null : this._compileField(field, when.elseRule, diagnostics, overrides);
      conditional = Object.freeze({
        condition: when.condition,
        thenField,
        elseField,
        async: conditionAsync || Boolean(thenField?.async) || Boolean(elseField?.async),
      });
      asynchronous ||= conditional.async;
      workerSafe &&= !conditionAsync && isSerializable(when.condition) && (!thenField || thenField.workerSafe) && (!elseField || elseField.workerSafe);
    }

    const path = normalizePath(field);
    const wildcard = path.includes('*');
    if (wildcard) workerSafe = false;

    return new CompiledField({
      field,
      path,
      wildcard,
      type: parsed.type,
      operations,
      options: conditional
        ? { ...parsed.options, when: null }
        : parsed.options,
      messages: parsed.messages,
      meta: parsed.meta,
      optional,
      nullable,
      nested,
      nestedScalar,
      conditional,
      async: asynchronous,
      workerSafe,
      source: parsed.source,
    });
  }
}

module.exports = {
  SchemaCompiler,
  CompiledSchema,
  CompiledField,
  isSerializable,
};


