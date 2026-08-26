'use strict';

const { RuleBuilder } = require('./RuleBuilder');
const { SchemaDefinition } = require('./SchemaDefinition');
const { isPlainObject, cloneSafe } = require('./support');
const { ValidationConfigurationError } = require('./errors');

function splitTopLevel(input, delimiter) {
  const text = String(input || '');
  const output = [];
  let buffer = '';
  let quote = null;
  let escape = false;
  let depth = 0;
  let regex = false;
  let regexClass = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (escape) {
      buffer += character;
      escape = false;
      continue;
    }
    if (character === '\\') {
      buffer += character;
      escape = true;
      continue;
    }
    if (quote) {
      buffer += character;
      if (character === quote) quote = null;
      continue;
    }
    if (regex) {
      buffer += character;
      if (character === '[') regexClass = true;
      else if (character === ']' && regexClass) regexClass = false;
      else if (character === '/' && !regexClass) regex = false;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      buffer += character;
      continue;
    }
    if (character === '/' && buffer.trim().endsWith(':')) {
      regex = true;
      buffer += character;
      continue;
    }
    if (character === '[' || character === '{' || character === '(') depth++;
    else if (character === ']' || character === '}' || character === ')') depth = Math.max(0, depth - 1);
    if (character === delimiter && depth === 0) {
      output.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += character;
  }
  if (buffer.length || text.endsWith(delimiter)) output.push(buffer.trim());
  return output.filter((value) => value !== '');
}

function splitNameAndValue(part) {
  const chunks = splitTopLevel(part, ':');
  if (chunks.length <= 1) return [part.trim(), undefined];
  const name = chunks.shift();
  return [name.trim(), part.slice(part.indexOf(':') + 1).trim()];
}

function parseRegexLiteral(value) {
  if (typeof value !== 'string' || value[0] !== '/') return null;
  let escape = false;
  let klass = false;
  for (let index = 1; index < value.length; index++) {
    const character = value[index];
    if (escape) { escape = false; continue; }
    if (character === '\\') { escape = true; continue; }
    if (character === '[') klass = true;
    else if (character === ']') klass = false;
    else if (character === '/' && !klass) {
      const source = value.slice(1, index);
      const flags = value.slice(index + 1);
      return new RegExp(source, flags);
    }
  }
  return null;
}

function parseValue(value) {
  if (value === undefined) return true;
  const text = String(value).trim();
  if (!text.length) return '';
  const regex = parseRegexLiteral(text);
  if (regex) return regex;
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    const body = text.slice(1, -1);
    return body.replace(/\\([\\'"|,:])/g, '$1');
  }
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (text === 'null') return null;
  if (text === 'undefined') return undefined;
  if (/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) return Number(text);
  if ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) {
    try { return JSON.parse(text); } catch {}
  }
  return text;
}

function parseArguments(value) {
  if (value === undefined) return [];
  return splitTopLevel(value, ',').map(parseValue);
}

const TYPE_RULES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object', 'date', 'bigint', 'buffer', 'function', 'symbol']);
const KEY_ALIASES = Object.freeze({
  email: 'isEmail',
  url: 'isURL',
  uuid: 'isUUID',
  ulid: 'isULID',
  minlength: 'minLength',
  minlen: 'minLength',
  maxlength: 'maxLength',
  maxlen: 'maxLength',
  raw: 'raw',
});

class RuleParser {
  constructor(registry, options = {}) {
    this.registry = registry;
    this.strict = options.strict === true;
  }

  parseSchema(input) {
    if (input instanceof SchemaDefinition) return { fields: input.fields, options: input.options };
    if (!isPlainObject(input)) throw new ValidationConfigurationError('Schema must be a plain object or SchemaDefinition.');
    return { fields: input, options: Object.create(null) };
  }

  parse(rule) {
    if (rule instanceof RuleBuilder) return this._fromFluent(rule.toSchemaRule());
    if (typeof rule === 'string') return this._fromString(rule);
    if (typeof rule === 'function') return this._fromObject({ type: rule });
    if (Array.isArray(rule) && (typeof rule[0] === 'string' || typeof rule[0] === 'function')) {
      return this._fromObject({ type: rule[0], ...(rule[1] || {}) });
    }
    if (isPlainObject(rule)) {
      if (Array.isArray(rule._fluent)) return this._fromFluent(rule);
      return this._fromObject(rule);
    }
    throw new ValidationConfigurationError('Unsupported schema rule.', { ruleType: typeof rule });
  }

  _fromString(value) {
    if (!value.includes('|') && TYPE_RULES.has(value.toLowerCase())) {
      return { type: value.toLowerCase(), operations: [], options: Object.create(null), messages: Object.create(null), meta: Object.create(null), source: value };
    }
    const operations = [];
    let type;
    const options = Object.create(null);
    for (const part of splitTopLevel(value, '|')) {
      const [rawName, rawValue] = splitNameAndValue(part);
      const lower = rawName.toLowerCase();
      if (TYPE_RULES.has(lower)) { type = lower; continue; }
      const name = KEY_ALIASES[lower] || rawName;
      if (name === 'raw') { options.sanitize = false; continue; }
      if (name === 'optional' || name === 'nullable' || name === 'required' || name === 'present' || name === 'filled' || name === 'prohibited') {
        operations.push({ name, args: [] });
        continue;
      }
      operations.push({ name, args: parseArguments(rawValue) });
    }
    return { type, operations, options, messages: Object.create(null), meta: Object.create(null), source: value };
  }

  _fromFluent(rule) {
    const options = { ...rule };
    delete options.type;
    delete options._fluent;
    delete options.messages;
    delete options.meta;
    return {
      type: rule.type,
      operations: rule._fluent.map((operation) => ({ name: operation.name, args: Array.isArray(operation.args) ? operation.args.slice() : [] })),
      options,
      messages: cloneSafe(rule.messages || {}),
      meta: cloneSafe(rule.meta || {}),
      source: rule,
    };
  }

  _fromObject(rule) {
    const input = { ...rule };
    const operations = [];
    const options = Object.create(null);
    const messages = cloneSafe(input.messages || input.message || {});
    const meta = cloneSafe(input.meta || {});
    const type = input.type;
    const reserved = new Set([
      'type', 'schema', 'items', 'default', 'when', 'sanitize', 'coerce', 'messages', 'message', 'meta',
      'bail', 'sensitive', 'unknownKeys', 'optional', 'nullable', 'plugins', '_dynamicChecks',
    ]);

    for (const key of ['schema', 'items', 'default', 'when', 'sanitize', 'coerce', 'bail', 'sensitive', 'unknownKeys']) {
      if (Object.prototype.hasOwnProperty.call(input, key)) options[key] = input[key];
    }
    if (input.optional === true) operations.push({ name: 'optional', args: [] });
    if (input.nullable === true) operations.push({ name: 'nullable', args: [] });

    for (const [rawName, value] of Object.entries(input)) {
      if (reserved.has(rawName) || value === false || value == null) continue;
      const name = KEY_ALIASES[rawName.toLowerCase()] || rawName;
      if (name === 'raw') { options.sanitize = false; continue; }
      if (name === 'custom' || name === 'compliance') {
        const callbacks = Array.isArray(value) ? value : [value];
        for (const callback of callbacks) operations.push({ name, args: [callback] });
        continue;
      }
      if (name === 'regex') {
        const pattern = value instanceof RegExp ? value : new RegExp(String(value));
        operations.push({ name, args: [pattern] });
        continue;
      }
      if (name === 'plugins' && Array.isArray(value)) {
        for (const plugin of value) operations.push({ name: plugin.name, args: plugin.options === undefined ? [] : [plugin.options] });
        continue;
      }
      if (value === true) operations.push({ name, args: [] });
      else if (Array.isArray(value) && ['in', 'notIn', 'requiredWith', 'requiredWithout'].includes(name)) operations.push({ name, args: value.slice() });
      else operations.push({ name, args: [value] });
    }

    if (Array.isArray(input.plugins)) {
      for (const plugin of input.plugins) operations.push({ name: plugin.name, args: plugin.options === undefined ? [] : [plugin.options] });
    }

    return { type, operations, options, messages, meta, source: rule };
  }
}

module.exports = {
  RuleParser,
  splitTopLevel,
  splitNameAndValue,
  parseValue,
  parseArguments,
};


