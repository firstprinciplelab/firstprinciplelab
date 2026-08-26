'use strict';

import { clone, deepFreeze, isPlainObject } from '../support/index.js';

export class PhoneVariableContract {
  constructor(input = {}, options = {}) {
    if (isPlainObject(input) && !('variables' in input) && !('unknown' in input)) input = { variables: input };
    this.unknown = String(input.unknown || options.unknown || 'error').toLowerCase();
    this.variables = deepFreeze(normalizeVariables(input.variables || {}));
    this.maxBytes = optionalInteger(input.maxBytes) ?? optionalInteger(options.maxBytes);
    Object.freeze(this);
  }

  static create(value = {}) { return value instanceof PhoneVariableContract ? value : new PhoneVariableContract(value); }
  entries() { return Object.entries(this.variables); }
  toJSON() { return { unknown: this.unknown, variables: clone(this.variables), maxBytes: this.maxBytes }; }
}

function normalizeVariables(input) {
  const output = {};
  for (const [name, definition] of Object.entries(input || {})) output[String(name)] = normalizeDefinition(definition);
  return output;
}
function normalizeDefinition(value) {
  if (typeof value === 'string') {
    const tokens = value.split('|').map((item) => item.trim()).filter(Boolean);
    const type = tokens.find((token) => ['string','number','integer','boolean','array','object','date','email','url','phone','any'].includes(token)) || 'any';
    return {
      type,
      required: tokens.includes('required'),
      nullable: tokens.includes('nullable'),
      sensitive: tokens.includes('sensitive'),
    };
  }
  if (!isPlainObject(value)) return { type: 'any', required: false, nullable: true, sensitive: false };
  return {
    type: String(value.type || 'any').toLowerCase(),
    required: value.required === true,
    nullable: value.nullable === true,
    sensitive: value.sensitive === true,
    default: clone(value.default, { circular: 'throw' }),
    min: value.min == null ? null : Number(value.min),
    max: value.max == null ? null : Number(value.max),
    enum: Array.isArray(value.enum) ? [...value.enum] : null,
    pattern: value.pattern instanceof RegExp ? value.pattern : (value.pattern == null ? null : String(value.pattern)),
    validate: typeof value.validate === 'function' ? value.validate : null,
    description: value.description == null ? null : String(value.description),
  };
}

function optionalInteger(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

export default PhoneVariableContract;
