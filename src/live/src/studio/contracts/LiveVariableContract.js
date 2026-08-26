'use strict';

import { freeze, stableJson } from '../support/index.js';
import { LiveStudioValidationError } from '../errors/LiveStudioError.js';

const TYPES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'array', 'object', 'date', 'email', 'url']);
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

function getPath(input, path) {
  let current = input;
  for (const part of String(path).split('.')) {
    if (FORBIDDEN.has(part) || current == null || typeof current !== 'object') return undefined;
    current = current[part];
  }
  return current;
}

function assignPath(output, path, value) {
  const parts = String(path).split('.');
  let current = output;
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (FORBIDDEN.has(part)) throw new LiveStudioValidationError(`Forbidden variable path [${path}].`);
    if (index === parts.length - 1) current[part] = value;
    else current = current[part] ||= {};
  }
}

function validType(value, type) {
  if (type === 'any') return true;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
  if (type === 'integer') return Number.isSafeInteger(value);
  if (type === 'date') return value instanceof Date || !Number.isNaN(Date.parse(String(value)));
  if (type === 'email') return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (type === 'url') {
    try { const url = new URL(String(value)); return ['http:', 'https:'].includes(url.protocol); } catch { return false; }
  }
  return typeof value === type;
}

export class LiveVariableContract {
  constructor(fields = {}, options = {}) {
    this.fields = freeze(Object.fromEntries(Object.entries(fields || {}).map(([name, field]) => {
      const normalized = typeof field === 'string' ? { type: field } : { ...(field || {}) };
      normalized.type = String(normalized.type || 'any').toLowerCase();
      if (!TYPES.has(normalized.type)) throw new TypeError(`Unsupported variable type [${normalized.type}] for [${name}].`);
      normalized.required = normalized.required === true;
      normalized.sensitive = normalized.sensitive === true;
      normalized.nullable = normalized.nullable === true;
      normalized.maxBytes = Number.isSafeInteger(normalized.maxBytes) ? normalized.maxBytes : 65536;
      return [name, freeze(normalized)];
    })));
    this.unknown = options.unknown || 'error';
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 1048576;
  }

  validate(input = {}, { redact = false } = {}) {
    const output = {};
    const errors = [];
    for (const [name, field] of Object.entries(this.fields)) {
      let value = getPath(input, name);
      if (value === undefined && Object.prototype.hasOwnProperty.call(field, 'default')) {
        value = typeof field.default === 'function' ? field.default() : field.default;
      }
      if (value === undefined) {
        if (field.required) errors.push({ path: name, code: 'required', message: `${name} is required.` });
        continue;
      }
      if (value === null && field.nullable) { assignPath(output, name, null); continue; }
      if (!validType(value, field.type)) {
        errors.push({ path: name, code: 'type', message: `${name} must be ${field.type}.` });
        continue;
      }
      let bytes;
      try { bytes = Buffer.byteLength(stableJson(value)); }
      catch (error) { errors.push({ path: name, code: 'serializable', message: error.message }); continue; }
      if (bytes > field.maxBytes) {
        errors.push({ path: name, code: 'max_bytes', message: `${name} exceeds ${field.maxBytes} bytes.` });
        continue;
      }
      if (typeof field.validate === 'function') {
        const result = field.validate(value, input);
        if (result !== true && result != null) {
          errors.push({ path: name, code: 'custom', message: typeof result === 'string' ? result : `${name} is invalid.` });
          continue;
        }
      }
      assignPath(output, name, redact && field.sensitive ? '[REDACTED]' : value);
    }
    if (this.unknown === 'error') {
      const top = new Set(Object.keys(this.fields).map((name) => name.split('.')[0]));
      for (const key of Object.keys(input || {})) {
        if (!top.has(key)) errors.push({ path: key, code: 'unknown', message: `${key} is not declared.` });
      }
    }
    const totalBytes = Buffer.byteLength(stableJson(output));
    if (totalBytes > this.maxBytes) errors.push({ path: '*', code: 'max_bytes', message: `Variables exceed ${this.maxBytes} bytes.` });
    return freeze({ ok: errors.length === 0, value: output, errors, bytes: totalBytes });
  }

  describe() {
    return freeze({ fields: this.fields, unknown: this.unknown, maxBytes: this.maxBytes });
  }
}

export default LiveVariableContract;
