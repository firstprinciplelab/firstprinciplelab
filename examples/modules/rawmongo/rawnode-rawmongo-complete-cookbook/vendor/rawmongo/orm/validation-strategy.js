'use strict';

import { RawMongoConfigurationError, RawMongoValidationError } from '../errors.js';
import { Validator as RawMongoValidator } from './validator.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const RAWMONGO_RULE_KEYS = new Set([
  'type', 'of', 'schema', 'required', 'default', 'enum', 'min', 'max',
  'minlength', 'maxlength', 'match', 'validate', 'ref', 'cast', 'trim',
  'lowercase', 'uppercase', 'immutable', 'select', 'index', 'unique',
  'nullable',
]);

const TYPE_NAMES = new Map([
  [String, 'string'],
  [Number, 'number'],
  [Boolean, 'boolean'],
  [Date, 'date'],
  [Array, 'array'],
  [Object, 'object'],
  [BigInt, 'bigint'],
  [Buffer, 'buffer'],
]);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function asErrors(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap((entry) => asErrors(entry));
  if (value instanceof Map) return Array.from(value, ([path, message]) => normalizeError({ path, message }));
  if (typeof value === 'object') {
    if ('message' in value || 'path' in value || 'field' in value || 'attribute' in value) {
      return [normalizeError(value)];
    }
    return Object.entries(value).flatMap(([path, message]) => {
      const entries = Array.isArray(message) ? message : [message];
      return entries.map((entry) => normalizeError(
        entry && typeof entry === 'object' ? { path, ...entry } : { path, message: entry },
      ));
    });
  }
  return [normalizeError(value)];
}

function normalizeError(value) {
  if (typeof value === 'string') return { path: null, code: 'RAWMONGO_VALIDATION_ERROR', message: value };
  return {
    path: value?.path || value?.field || value?.attribute || null,
    code: value?.code || value?.rule || 'RAWMONGO_VALIDATION_ERROR',
    message: value?.message || String(value),
    details: value?.details,
  };
}

function validationError(errors, cause = null) {
  const normalized = asErrors(errors);
  const message = normalized[0]?.message || cause?.message || 'Document validation failed.';
  return new RawMongoValidationError(message, { errors: normalized, cause, phase: 'validation' });
}

/** Normalize common validator return contracts into a document or a typed error. */
export function normalizeValidationStrategyResult(result, original) {
  if (result == null || result === true) return original;
  if (result === false) throw validationError('Document validation failed.');

  if (typeof result === 'object') {
    const failed = result.ok === false
      || result.valid === false
      || result.isValid === false
      || result.passes === false
      || result.success === false
      || (typeof result.fails === 'function' && result.fails());
    const errors = typeof result.errors === 'function' ? result.errors() : result.errors;
    if (failed || (errors && asErrors(errors).length)) throw validationError(errors || result.error, result.error);

    if (typeof result.validated === 'function') return result.validated();
    if (result.validatedData && typeof result.validatedData === 'object') return result.validatedData;
    if (result.value && typeof result.value === 'object') return result.value;
    if (result.data && typeof result.data === 'object') return result.data;
    if (result.document && typeof result.document === 'object') return result.document;
  }

  return result && typeof result === 'object' ? result : original;
}

function normalizeType(type) {
  if (TYPE_NAMES.has(type)) return TYPE_NAMES.get(type);
  return type;
}

function isRuleObject(value) {
  return isPlainObject(value) && Object.keys(value).some((key) => RAWMONGO_RULE_KEYS.has(key));
}

function normalizeArrayItemRule(value) {
  if (typeof value === 'function' || typeof value === 'string') return normalizeType(value);
  if (Array.isArray(value) && value.length === 1) return normalizeArrayItemRule(value[0]);
  if (!isPlainObject(value)) return value;
  if (!isRuleObject(value)) return normalizeRawMongoSchema(value);

  const normalized = normalizeRawMongoRule(value);
  const keys = Object.keys(normalized);
  if (keys.length === 1 && keys[0] === 'type') return normalized.type;
  return normalized.type || 'any';
}

function normalizeRawMongoRule(rule) {
  if (typeof rule === 'function' || typeof rule === 'string') {
    return { type: normalizeType(rule) };
  }

  if (Array.isArray(rule)) {
    if (rule.length === 1) return { type: 'array', items: normalizeArrayItemRule(rule[0]) };
    return rule;
  }

  if (!isPlainObject(rule)) return rule;

  // RawMongo treats a plain object without rule keys as an embedded schema.
  if (!isRuleObject(rule)) {
    return { type: 'object', schema: normalizeRawMongoSchema(rule) };
  }

  const output = Object.create(null);
  const type = normalizeType(rule.type);
  if (type !== undefined) output.type = type;

  if (rule.required === true) output.required = true;
  if (rule.default !== undefined) output.default = rule.default;
  if (rule.nullable === true || (rule.default === null && rule.required !== true)) output.nullable = true;
  if (rule.min !== undefined) output.min = rule.min;
  if (rule.max !== undefined) output.max = rule.max;
  if (rule.minlength !== undefined) output.minLength = rule.minlength;
  if (rule.maxlength !== undefined) output.maxLength = rule.maxlength;
  if (rule.match !== undefined) output.regex = rule.match;
  if (Array.isArray(rule.enum)) output.in = rule.enum.slice();

  if (rule.schema && isPlainObject(rule.schema)) {
    output.schema = normalizeRawMongoSchema(rule.schema);
  }

  if (type === 'array' && rule.of !== undefined) {
    output.items = normalizeArrayItemRule(rule.of);
  }

  return output;
}

/**
 * Convert RawMongo/Mongoose-style rules into RawNode Validator's schema dialect.
 * RawMongo remains responsible for casts, defaults, transforms, strict stripping,
 * and custom validators; this schema is only the additive enterprise validation
 * pass, so metadata-only rules are intentionally omitted.
 */
export function normalizeRawMongoValidatorSchema(schema) {
  if (!isPlainObject(schema)) return schema;
  const output = Object.create(null);
  for (const [path, rule] of Object.entries(schema)) {
    if (BLOCKED_KEYS.has(path)) continue;
    output[path] = normalizeRawMongoRule(rule);
  }
  return output;
}

function looksLikeRawNodeValidatorManager(validator) {
  return Boolean(
    validator
      && typeof validator.make === 'function'
      && typeof validator.compile === 'function'
      && validator.registry
      && validator.engine
      && validator.configuration,
  );
}

function externalCompileOptions(options = {}) {
  const configured = isPlainObject(options.externalOptions) ? options.externalOptions : {};
  return {
    ...configured,
    unknownKeys: configured.unknownKeys || 'preserve',
    schema: {
      ...(isPlainObject(configured.schema) ? configured.schema : {}),
      unknownKeys: configured.schema?.unknownKeys || configured.unknownKeys || 'preserve',
    },
  };
}

function externalContext(options = {}) {
  return {
    signal: options.signal || null,
    requestId: options.requestId || options.correlationId || options.operationId || undefined,
    tenantId: options.tenantId,
    user: options.user,
    locale: options.locale,
    transport: 'rawmongo',
    deadlineMs: options.deadlineMs ?? options.timeoutMS ?? 0,
    meta: {
      source: 'rawmongo',
      model: options.modelName || options.model || null,
      operation: options.operation || null,
    },
  };
}

/**
 * Adapter for RawNode ValidatorManager and compatible application validators.
 *
 * The adapter preserves RawMongo's native schema semantics first, then runs the
 * external validator as an additive pass. This prevents an optional integration
 * from replacing casts/defaults/transforms or changing existing model behavior.
 */
export class RawNodeValidatorAdapter {
  constructor(validator, options = {}) {
    if (!validator) throw new RawMongoConfigurationError('RawNodeValidatorAdapter requires a validator instance.');
    this.validator = validator;
    this.options = Object.freeze({
      schemaDialect: 'rawmongo',
      preserveRawMongoSemantics: true,
      ...options,
    });
    this._schemaCache = new WeakMap();
  }

  _schema(schema) {
    if (this.options.schemaDialect !== 'rawmongo' || !isPlainObject(schema)) return schema;
    const cached = this._schemaCache.get(schema);
    if (cached) return cached;
    const normalized = normalizeRawMongoValidatorSchema(schema);
    this._schemaCache.set(schema, normalized);
    return normalized;
  }

  _prepareSync(document, schema, options) {
    if (this.options.preserveRawMongoSemantics === false) return document;
    return RawMongoValidator.validate(document, schema, {
      ...options,
      mutate: options.mutate !== false,
      strict: options.strict === true,
      cast: options.cast !== false,
    });
  }

  async _prepareAsync(document, schema, options) {
    if (this.options.preserveRawMongoSemantics === false) return document;
    return RawMongoValidator.validateAsync(document, schema, {
      ...options,
      mutate: options.mutate !== false,
      strict: options.strict === true,
      cast: options.cast !== false,
    });
  }

  _validateManagedSync(document, schema, runtimeOptions) {
    const managed = this.validator.make(schema, externalCompileOptions(runtimeOptions));
    const fn = managed?.validateSync || managed?.validate;
    if (typeof fn !== 'function') {
      throw new RawMongoConfigurationError('RawNode ValidatorManager.make() did not return a synchronous validator.');
    }
    const result = fn.call(managed, document, externalContext(runtimeOptions));
    if (result?.then) throw new RawMongoConfigurationError('Async RawNode validator used from validateSync().');
    return normalizeValidationStrategyResult(result, document);
  }

  async _validateManagedAsync(document, schema, runtimeOptions) {
    const managed = this.validator.make(schema, externalCompileOptions(runtimeOptions));
    const fn = managed?.validateAsync || managed?.validate;
    if (typeof fn !== 'function') {
      throw new RawMongoConfigurationError('RawNode ValidatorManager.make() did not return a validator.');
    }
    return normalizeValidationStrategyResult(
      await fn.call(managed, document, externalContext(runtimeOptions)),
      document,
    );
  }

  validateSync(document, schema, options = {}) {
    const runtimeOptions = { ...this.options, ...options };
    const prepared = this._prepareSync(document, schema, runtimeOptions);
    const externalSchema = this._schema(schema);
    const validator = this.validator;

    if (looksLikeRawNodeValidatorManager(validator)) {
      return this._validateManagedSync(prepared, externalSchema, runtimeOptions);
    }

    if (typeof validator.validateSync === 'function') {
      return normalizeValidationStrategyResult(
        validator.validateSync(prepared, externalSchema, runtimeOptions), prepared,
      );
    }

    if (typeof validator.compile === 'function') {
      const compiled = validator.compile(externalSchema, externalCompileOptions(runtimeOptions));
      const fn = compiled?.validateSync || compiled?.validate;
      if (typeof fn === 'function') {
        const result = fn.call(compiled, prepared, externalContext(runtimeOptions));
        if (result?.then) throw new RawMongoConfigurationError('Async RawNode validator used from validateSync().');
        return normalizeValidationStrategyResult(result, prepared);
      }
    }

    if (typeof validator.validate === 'function') {
      const result = validator.validate(prepared, externalSchema, runtimeOptions);
      if (result?.then) throw new RawMongoConfigurationError('Async RawNode validator used from validateSync().');
      return normalizeValidationStrategyResult(result, prepared);
    }

    if (typeof validator.make === 'function') {
      const result = validator.make(prepared, externalSchema, runtimeOptions);
      if (result?.then) throw new RawMongoConfigurationError('Async RawNode validator used from validateSync().');
      return normalizeValidationStrategyResult(result, prepared);
    }

    throw new RawMongoConfigurationError('Validator does not expose validateSync(), validate(), compile(), or make().');
  }

  async validateAsync(document, schema, options = {}) {
    const runtimeOptions = { ...this.options, ...options };
    const prepared = await this._prepareAsync(document, schema, runtimeOptions);
    const externalSchema = this._schema(schema);
    const validator = this.validator;

    if (looksLikeRawNodeValidatorManager(validator)) {
      return this._validateManagedAsync(prepared, externalSchema, runtimeOptions);
    }

    if (typeof validator.validateAsync === 'function' && typeof validator.compile !== 'function') {
      return normalizeValidationStrategyResult(
        await validator.validateAsync(prepared, externalSchema, runtimeOptions), prepared,
      );
    }

    if (typeof validator.compile === 'function') {
      const compiled = await validator.compile(externalSchema, externalCompileOptions(runtimeOptions));
      const fn = compiled?.validateAsync || compiled?.validate;
      if (typeof fn === 'function') {
        return normalizeValidationStrategyResult(
          await fn.call(compiled, prepared, externalContext(runtimeOptions)), prepared,
        );
      }
    }

    if (typeof validator.validateAsync === 'function') {
      return normalizeValidationStrategyResult(
        await validator.validateAsync(prepared, externalSchema, runtimeOptions), prepared,
      );
    }

    if (typeof validator.validate === 'function') {
      return normalizeValidationStrategyResult(
        await validator.validate(prepared, externalSchema, runtimeOptions), prepared,
      );
    }

    if (typeof validator.make === 'function') {
      return normalizeValidationStrategyResult(
        await validator.make(prepared, externalSchema, runtimeOptions), prepared,
      );
    }

    return this.validateSync(prepared, schema, { ...runtimeOptions, preserveRawMongoSemantics: false });
  }

  validate(document, schema, options = {}) {
    return this.validateSync(document, schema, options);
  }
}

export function createRawNodeValidatorAdapter(validator, options = {}) {
  return new RawNodeValidatorAdapter(validator, options);
}
