'use strict';

import { clone, isPlainObject } from '../support/index.js';

export class PaymentVariableContract {
  constructor(definitions = {}, options = {}) {
    this.unknown = options.unknown || definitions.unknown || 'error';
    const source = definitions.variables && isPlainObject(definitions.variables) ? definitions.variables : definitions;
    this.definitions = Object.freeze(normalizeDefinitions(source));
    Object.freeze(this);
  }
  static create(value = {}, options = {}) { return value instanceof PaymentVariableContract ? value : new PaymentVariableContract(value, options); }
  entries() { return Object.entries(this.definitions); }
  has(path) { return Object.prototype.hasOwnProperty.call(this.definitions, path); }
  get(path) { return this.definitions[path] || null; }
  toJSON() { return { unknown: this.unknown, variables: clone(this.definitions) }; }
}
function normalizeDefinitions(source) {
  const output = {};
  for (const [path, value] of Object.entries(source || {})) {
    if (path === 'unknown') continue;
    if (typeof value === 'string') output[path] = normalizeRuleString(value);
    else if (value === true) output[path] = Object.freeze({ required: true, type: 'any', nullable: false, sensitive: false, rules: [] });
    else if (isPlainObject(value)) output[path] = Object.freeze({ required: value.required === true, type: value.type || 'any', nullable: value.nullable === true, sensitive: value.sensitive === true, default: value.default, enum: Array.isArray(value.enum) ? Object.freeze(value.enum.slice()) : null, min: value.min, max: value.max, rules: Object.freeze(Array.isArray(value.rules) ? value.rules.slice() : []), validate: typeof value.validate === 'function' ? value.validate : null });
  }
  return output;
}
function normalizeRuleString(value) {
  const parts = String(value).split('|').map((part) => part.trim()).filter(Boolean);
  const definition = { required: false, type: 'any', nullable: false, sensitive: false, rules: [] };
  for (const part of parts) {
    if (part === 'required') definition.required = true;
    else if (part === 'nullable') definition.nullable = true;
    else if (part === 'sensitive') definition.sensitive = true;
    else if (part.startsWith('min:')) definition.min = Number(part.slice(4));
    else if (part.startsWith('max:')) definition.max = Number(part.slice(4));
    else if (['string','number','integer','boolean','array','object','date','email','url','currency','money','serializable','any'].includes(part)) definition.type = part;
    else definition.rules.push(part);
  }
  definition.rules = Object.freeze(definition.rules); return Object.freeze(definition);
}
export default PaymentVariableContract;
