'use strict';

import { estimateBytes, isPlainObject } from '../support/index.js';

export class HttpVariableContract {
  constructor(definition = {}) {
    this.type = String(definition.type || 'any');
    this.required = definition.required === true;
    this.default = definition.default;
    this.maxBytes = Math.max(0, Number(definition.maxBytes) || 0);
    this.enum = Array.isArray(definition.enum) ? Object.freeze([...definition.enum]) : null;
    this.description = definition.description == null ? null : String(definition.description);
    Object.freeze(this);
  }

  resolve(value, name = 'value') {
    let current = value;
    if (current === undefined) current = this.default;
    if (this.required && (current === undefined || current === null || current === '')) {
      throw new TypeError(`HTTP Studio variable [${name}] is required.`);
    }
    if (current == null) return current;
    if (!matchesType(current, this.type)) {
      throw new TypeError(`HTTP Studio variable [${name}] must be ${this.type}.`);
    }
    if (this.enum && !this.enum.includes(current)) {
      throw new TypeError(`HTTP Studio variable [${name}] is not in the allowed set.`);
    }
    if (this.maxBytes && estimateBytes(current) > this.maxBytes) {
      throw new RangeError(`HTTP Studio variable [${name}] exceeds ${this.maxBytes} bytes.`);
    }
    return current;
  }
}

function matchesType(value, type) {
  if (type === 'any') return true;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return isPlainObject(value);
  if (type === 'integer') return Number.isSafeInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'null') return value === null;
  return typeof value === type;
}

export function normalizeVariables(definitions = {}) {
  const output = Object.create(null);
  for (const [name, definition] of Object.entries(definitions || {})) {
    output[name] = definition instanceof HttpVariableContract ? definition : new HttpVariableContract(definition);
  }
  return Object.freeze(output);
}

export default HttpVariableContract;
