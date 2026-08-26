'use strict';

import {
  assertSafeObject,
  deepFreeze,
  isPlainObject,
  valueBytes,
} from '../support/index.js';

const TYPES = new Set([
  'any',
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
]);

export class CacheVariableContract {
  constructor(definitions = {}, options = {}) {
    this.definitions = normalizeDefinitions(definitions);
    this.unknown = options.unknown || 'error';
    this.maxVariables = Math.max(1, Number(options.maxVariables) || 256);
    Object.freeze(this);
  }

  compile(input = {}) {
    const source = assertSafeObject(input || {}, 'Cache variables');
    const names = Object.keys(this.definitions);
    if (names.length > this.maxVariables) {
      throw new RangeError(
        `Cache variable contract exceeds ${this.maxVariables} variables.`,
      );
    }
    const output = Object.create(null);
    for (const [name, rule] of Object.entries(this.definitions)) {
      let value = source[name];
      if (value === undefined && Object.prototype.hasOwnProperty.call(rule, 'default')) {
        value = typeof rule.default === 'function'
          ? rule.default(source)
          : rule.default;
      }
      if (value === undefined) {
        if (rule.required) {
          throw new TypeError(`Cache variable [${name}] is required.`);
        }
        continue;
      }
      if (value === null) {
        if (!rule.nullable) {
          throw new TypeError(`Cache variable [${name}] cannot be null.`);
        }
        output[name] = null;
        continue;
      }
      validateType(value, rule.type, name);
      if (rule.enum && !rule.enum.includes(value)) {
        throw new TypeError(`Cache variable [${name}] is not an allowed value.`);
      }
      if (rule.pattern && typeof value === 'string' && !rule.pattern.test(value)) {
        throw new TypeError(`Cache variable [${name}] does not match its pattern.`);
      }
      if (rule.maxBytes && valueBytes(value) > rule.maxBytes) {
        throw new RangeError(`Cache variable [${name}] exceeds ${rule.maxBytes} bytes.`);
      }
      if (typeof rule.validate === 'function') {
        const result = rule.validate(value, source);
        if (result !== true && result !== undefined) {
          throw new TypeError(
            typeof result === 'string'
              ? result
              : `Cache variable [${name}] failed validation.`,
          );
        }
      }
      output[name] = value;
    }
    if (this.unknown === 'error') {
      const known = new Set(names);
      for (const name of Object.keys(source)) {
        if (!known.has(name)) {
          throw new TypeError(`Unknown cache variable [${name}].`);
        }
      }
    } else if (this.unknown === 'preserve') {
      for (const [name, value] of Object.entries(source)) {
        if (!(name in output)) output[name] = value;
      }
    }
    return deepFreeze(output);
  }

  sensitiveNames() {
    return Object.freeze(
      Object.entries(this.definitions)
        .filter(([, rule]) => rule.sensitive)
        .map(([name]) => name),
    );
  }

  redact(input = {}) {
    const output = {};
    for (const [name, value] of Object.entries(input || {})) {
      output[name] = this.definitions[name]?.sensitive
        ? '[REDACTED]'
        : value;
    }
    return deepFreeze(output);
  }

  describe() {
    return this.definitions;
  }
}

function normalizeDefinitions(definitions) {
  assertSafeObject(definitions || {}, 'Cache variable definitions');
  const output = {};
  for (const [name, value] of Object.entries(definitions || {})) {
    const rule = isPlainObject(value) ? { ...value } : { type: value };
    const type = String(rule.type || 'any');
    if (!TYPES.has(type)) {
      throw new TypeError(`Unsupported cache variable type [${type}].`);
    }
    output[name] = Object.freeze({
      ...rule,
      type,
      required: rule.required === true,
      nullable: rule.nullable === true,
      sensitive: rule.sensitive === true,
      enum: Array.isArray(rule.enum) ? Object.freeze([...rule.enum]) : null,
      pattern: rule.pattern instanceof RegExp ? rule.pattern : null,
      maxBytes: Number.isFinite(Number(rule.maxBytes))
        ? Math.max(1, Number(rule.maxBytes))
        : null,
    });
  }
  return deepFreeze(output);
}

function validateType(value, type, name) {
  if (type === 'any') return;
  if (type === 'array') {
    if (!Array.isArray(value)) {
      throw new TypeError(`Cache variable [${name}] must be an array.`);
    }
    return;
  }
  if (type === 'object') {
    if (!isPlainObject(value)) {
      throw new TypeError(`Cache variable [${name}] must be a plain object.`);
    }
    return;
  }
  if (type === 'integer') {
    if (!Number.isSafeInteger(value)) {
      throw new TypeError(`Cache variable [${name}] must be a safe integer.`);
    }
    return;
  }
  if (typeof value !== type) {
    throw new TypeError(`Cache variable [${name}] must be ${type}.`);
  }
}

export default CacheVariableContract;
