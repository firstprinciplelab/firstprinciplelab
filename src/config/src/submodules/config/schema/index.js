'use strict';

import { SchemaCompiler } from '../../../enterprise/schema/SchemaCompiler.js';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === 'object') {
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof RegExp) return new RegExp(value.source, value.flags);
    const output = {};
    for (const [key, child] of Object.entries(value)) {
      if (!['__proto__', 'prototype', 'constructor'].includes(key)) output[key] = clone(child);
    }
    return output;
  }
  return value;
}

function normalizeNamespaceSchema(spec, options = {}) {
  if (spec?.type || spec?.properties || spec?.items || spec?.oneOf || spec?.anyOf || spec?.allOf) {
    return { ...clone(spec), additionalProperties: spec.additionalProperties ?? (options.strict === true ? false : true) };
  }
  return {
    type: 'object',
    properties: clone(spec || {}),
    additionalProperties: options.strict === true ? false : true,
  };
}

function getAt(root, path) {
  if (!path) return root;
  let current = root;
  for (const token of String(path).split('.').filter(Boolean)) {
    if (current == null || typeof current !== 'object') return undefined;
    current = current[token];
  }
  return current;
}

function setAt(root, path, value) {
  const tokens = String(path || '').split('.').filter(Boolean);
  if (!tokens.length) return value;
  let current = root;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const token = tokens[index];
    if (!isPlainObject(current[token])) current[token] = {};
    current = current[token];
  }
  current[tokens.at(-1)] = value;
  return root;
}

export class SchemaManager {
  constructor(options = {}) {
    this._schemas = new Map();
    this.compiler = new SchemaCompiler({ cacheMax: options.cacheMax || 256, coerce: options.coerce !== false, unknownKeys: options.unknownKeys || 'preserve', maxErrors: options.maxErrors || 250 });
  }

  define(namespace, spec, opts = {}) {
    const key = String(namespace || '').trim();
    const options = { strict: false, coerce: true, unknownKeys: opts.strict === true ? 'reject' : 'preserve', ...opts };
    const schema = normalizeNamespaceSchema(spec || {}, options);
    this._schemas.set(key, { spec: clone(spec || {}), schema, opts: options, validator: this.compiler.compile(schema, options) });
    return this;
  }

  remove(namespace) { return this._schemas.delete(String(namespace || '').trim()); }
  clear() { this._schemas.clear(); this.compiler.clear(); return this; }
  has(namespace) { return this._schemas.has(String(namespace || '').trim()); }
  entries() { return Array.from(this._schemas.entries()).map(([namespace, record]) => ({ namespace, spec: clone(record.spec), opts: { ...record.opts } })); }

  validate(tree, runtimeOptions = {}) {
    const errors = [];
    const warnings = [];
    const normalized = clone(tree || {});

    for (const [namespace, record] of this._schemas) {
      const value = getAt(normalized, namespace);
      const result = record.validator.validate(value === undefined ? {} : value, { ...record.opts, ...runtimeOptions });
      for (const error of result.errors) errors.push({ ...error, path: namespace ? (error.path === '$' ? namespace : `${namespace}.${String(error.path).replace(/^\$\.?/, '')}`) : error.path });
      for (const warning of result.warnings) warnings.push({ ...warning, path: namespace ? (warning.path === '$' ? namespace : `${namespace}.${String(warning.path).replace(/^\$\.?/, '')}`) : warning.path });
      setAt(normalized, namespace, result.normalized);
    }

    return { ok: errors.length === 0, errors, warnings, normalized };
  }

  assert(tree, runtimeOptions = {}) {
    const result = this.validate(tree, runtimeOptions);
    if (!result.ok) {
      const error = new Error('Configuration schema validation failed');
      error.code = 'CONFIG_SCHEMA_VALIDATION_FAILED';
      error.errors = result.errors;
      throw error;
    }
    return result.normalized;
  }
}

export default { SchemaManager };
