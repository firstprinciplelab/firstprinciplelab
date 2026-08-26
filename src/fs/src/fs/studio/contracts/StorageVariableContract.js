'use strict';

import { deepFreeze, isPlainObject } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

const TYPES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'array', 'object', 'date', 'url', 'email', 'bytes']);

export class StorageVariableContract {
  constructor(definition = {}) {
    const source = isPlainObject(definition) && isPlainObject(definition.variables)
      ? definition
      : { variables: definition };
    this.unknown = ['allow', 'warn', 'error', 'strip'].includes(source.unknown) ? source.unknown : 'error';
    this.variables = Object.freeze(Object.fromEntries(
      Object.entries(source.variables || {}).map(([name, rule]) => [name, normalizeRule(rule)]),
    ));
    Object.freeze(this);
  }

  static create(definition = {}) { return definition instanceof this ? definition : new this(definition); }
  names() { return Object.keys(this.variables); }
  get(name) { return this.variables[String(name)] || null; }
  toJSON() { return { unknown: this.unknown, variables: this.variables }; }
}

function normalizeRule(input) {
  if (typeof input === 'string') {
    const parts = input.split('|').map((part) => part.trim()).filter(Boolean);
    const rule = { type: 'any', required: false, nullable: false, sensitive: false };
    for (const part of parts) {
      if (TYPES.has(part)) rule.type = part;
      else if (part === 'required') rule.required = true;
      else if (part === 'nullable') rule.nullable = true;
      else if (part === 'sensitive') rule.sensitive = true;
      else if (part.startsWith('max:')) rule.max = Number(part.slice(4));
      else if (part.startsWith('min:')) rule.min = Number(part.slice(4));
      else throw new StorageStudioConfigurationError(`Unsupported storage variable rule [${part}].`);
    }
    return deepFreeze(rule);
  }
  if (!isPlainObject(input)) return deepFreeze({ type: 'any', required: false, nullable: false, sensitive: false, default: input });
  const type = String(input.type || 'any').toLowerCase();
  if (!TYPES.has(type)) throw new StorageStudioConfigurationError(`Unsupported storage variable type [${type}].`);
  return deepFreeze({
    type,
    required: input.required === true,
    nullable: input.nullable === true,
    sensitive: input.sensitive === true,
    min: Number.isFinite(Number(input.min)) ? Number(input.min) : undefined,
    max: Number.isFinite(Number(input.max)) ? Number(input.max) : undefined,
    enum: Array.isArray(input.enum) ? Object.freeze([...input.enum]) : undefined,
    pattern: input.pattern instanceof RegExp ? input.pattern.source : (input.pattern ? String(input.pattern) : undefined),
    default: input.default,
  });
}

export default StorageVariableContract;
