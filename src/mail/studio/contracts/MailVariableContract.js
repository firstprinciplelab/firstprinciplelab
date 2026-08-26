'use strict';

const { clone, isPlainObject } = require('../support');

class MailVariableContract {
  constructor(definitions = {}, options = {}) {
    if (definitions instanceof MailVariableContract) return definitions;
    if (!isPlainObject(definitions)) throw new TypeError('MailVariableContract definitions must be an object.');
    this.strict = options.strict !== false;
    this.unknown = options.unknown || (this.strict ? 'error' : 'allow');
    this.definitions = Object.freeze(normalizeDefinitions(definitions));
    Object.freeze(this);
  }

  static create(definitions = {}, options = {}) {
    return definitions instanceof MailVariableContract ? definitions : new MailVariableContract(definitions, options);
  }

  static required(type = 'any', options = {}) { return { ...options, type, required: true }; }
  static optional(type = 'any', options = {}) { return { ...options, type, required: false }; }

  entries() { return Object.entries(this.definitions); }
  toJSON() { return { strict: this.strict, unknown: this.unknown, definitions: clone(this.definitions) }; }
}

function normalizeDefinitions(definitions) {
  const output = {};
  for (const [path, definition] of Object.entries(definitions)) {
    const key = String(path || '').trim();
    if (!key) continue;
    output[key] = Object.freeze(normalizeDefinition(definition));
  }
  return output;
}

function normalizeDefinition(value) {
  if (typeof value === 'string') {
    const parts = value.split('|').map((part) => part.trim()).filter(Boolean);
    const required = parts.includes('required');
    const optional = parts.includes('optional') || parts.includes('nullable');
    const type = parts.find((part) => !['required', 'optional', 'nullable'].includes(part)) || 'any';
    return { required: required && !optional, nullable: parts.includes('nullable'), type, rules: parts };
  }
  if (Array.isArray(value)) return normalizeDefinition(value.join('|'));
  if (isPlainObject(value)) {
    return {
      required: value.required === true,
      nullable: value.nullable === true,
      type: value.type || 'any',
      rules: Array.isArray(value.rules) ? value.rules.slice() : [],
      default: value.default,
      enum: Array.isArray(value.enum) ? value.enum.slice() : undefined,
      min: value.min,
      max: value.max,
      sensitive: value.sensitive === true,
      description: value.description || null,
      validate: typeof value.validate === 'function' ? value.validate : undefined,
    };
  }
  return { required: false, nullable: true, type: 'any', rules: [] };
}

module.exports = MailVariableContract;
module.exports.MailVariableContract = MailVariableContract;
