'use strict';

import { deepFreeze, isPlainObject } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

const TYPES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'array', 'object', 'url', 'email', 'date', 'json']);

function normalizeRule(path, input = {}) {
  const source = typeof input === 'string' ? { type: input } : (isPlainObject(input) ? input : {});
  const type = String(source.type || 'any').toLowerCase();
  if (!TYPES.has(type)) throw new EditorStudioValidationError(`Unsupported editor variable type [${type}] for [${path}].`, { code: 'EDITOR_VARIABLE_TYPE_INVALID' });
  return deepFreeze({
    path: String(path),
    type,
    required: source.required === true,
    nullable: source.nullable === true,
    sensitive: source.sensitive === true,
    default: source.default,
    min: Number.isFinite(Number(source.min)) ? Number(source.min) : null,
    max: Number.isFinite(Number(source.max)) ? Number(source.max) : null,
    enum: Array.isArray(source.enum) ? Object.freeze([...source.enum]) : null,
    description: source.description == null ? null : String(source.description),
    pattern: source.pattern instanceof RegExp ? source.pattern.source : (source.pattern ? String(source.pattern) : null),
  });
}

export class EditorVariableContract {
  constructor(rules = {}, options = {}) {
    if (!isPlainObject(rules)) throw new EditorStudioValidationError('Editor variable rules must be an object.');
    this.rules = new Map();
    for (const [path, rule] of Object.entries(rules)) {
      const name = String(path || '').trim();
      if (!name || name.split('.').some((part) => !part || ['__proto__', 'prototype', 'constructor'].includes(part))) {
        throw new EditorStudioValidationError(`Invalid editor variable path [${path}].`, { code: 'EDITOR_VARIABLE_PATH_INVALID' });
      }
      this.rules.set(name, normalizeRule(name, rule));
    }
    this.unknown = options.unknown || 'error';
    this.maxBytes = Number(options.maxBytes) || 1024 * 1024;
    Object.freeze(this);
  }

  static create(rules = {}, options = {}) { return rules instanceof EditorVariableContract ? rules : new EditorVariableContract(rules, options); }
  static required(type = 'any', options = {}) { return { ...options, type, required: true }; }
  static optional(type = 'any', options = {}) { return { ...options, type, required: false }; }
  static sensitive(type = 'string', options = {}) { return { ...options, type, sensitive: true, required: options.required !== false }; }

  get(path) { return this.rules.get(String(path)) || null; }
  has(path) { return this.rules.has(String(path)); }
  entries() { return Array.from(this.rules.entries()); }
  toJSON() { return { unknown: this.unknown, maxBytes: this.maxBytes, rules: Object.fromEntries(this.rules) }; }
}

export default EditorVariableContract;
