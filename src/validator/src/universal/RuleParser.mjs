'use strict';

import { UniversalValidationConfigurationError } from './errors.mjs';
import { isPlainObject } from './support.mjs';

export function splitTopLevel(input, delimiter = '|') {
  const text = String(input ?? '');
  const output = [];
  let buffer = '';
  let quote = null;
  let escaped = false;
  let depth = 0;
  let regex = false;
  let regexClass = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (escaped) { buffer += char; escaped = false; continue; }
    if (char === '\\') { buffer += char; escaped = true; continue; }
    if (quote) { buffer += char; if (char === quote) quote = null; continue; }
    if (regex) {
      buffer += char;
      if (char === '[') regexClass = true;
      else if (char === ']') regexClass = false;
      else if (char === '/' && !regexClass) regex = false;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; buffer += char; continue; }
    if (char === '/' && buffer.trim().endsWith(':')) { regex = true; buffer += char; continue; }
    if ('[{('.includes(char)) depth++;
    else if (']})'.includes(char)) depth = Math.max(0, depth - 1);
    if (char === delimiter && depth === 0) { if (buffer.trim()) output.push(buffer.trim()); buffer = ''; continue; }
    buffer += char;
  }
  if (buffer.trim() || text.endsWith(delimiter)) output.push(buffer.trim());
  return output.filter(Boolean);
}

export function parseValue(input) {
  if (input === undefined) return true;
  const text = String(input).trim();
  if (!text) return '';
  if (text.startsWith('/') && text.lastIndexOf('/') > 0) {
    let escaped = false; let klass = false;
    for (let index = 1; index < text.length; index++) {
      const char = text[index];
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (char === '[') klass = true;
      else if (char === ']') klass = false;
      else if (char === '/' && !klass) {
        try { return new RegExp(text.slice(1, index), text.slice(index + 1)); } catch {}
      }
    }
  }
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) return text.slice(1, -1).replace(/\\([\\'"|,:])/g, '$1');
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

export function parseArguments(input) {
  if (input === undefined) return [];
  return splitTopLevel(input, ',').map(parseValue);
}

const TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object', 'date', 'bigint', 'buffer', 'function', 'symbol', 'null', 'any']);
const ALIASES = Object.freeze({ email: 'isEmail', url: 'isURL', uuid: 'isUUID', ulid: 'isULID', ip: 'isIP', minlength: 'minLength', minlen: 'minLength', maxlength: 'maxLength', maxlen: 'maxLength', lowercase: 'lower', uppercase: 'upper' });
const RESERVED = new Set(['type', 'schema', 'items', 'default', 'when', 'sanitize', 'coerce', 'messages', 'message', 'meta', 'bail', 'sensitive', 'unknownKeys', 'optional', 'nullable', 'plugins', '_fluent']);

export class UniversalRuleParser {
  parseSchema(input) {
    if (input && typeof input.toSchema === 'function') input = input.toSchema();
    if (input?.kind === 'rawnode.validator.manifest' || input?.schemaVersion) return { manifest: input };
    if (input?.fields && isPlainObject(input.fields) && isPlainObject(input.options || {})) return { fields: input.fields, options: input.options || {} };
    if (!isPlainObject(input)) throw new UniversalValidationConfigurationError('Schema must be a plain object, schema descriptor, or validator manifest.');
    return { fields: input, options: Object.create(null) };
  }

  parse(rule) {
    if (rule && typeof rule.toSchemaRule === 'function') rule = rule.toSchemaRule();
    if (typeof rule === 'string') return this.fromString(rule);
    if (typeof rule === 'function') return this.fromObject({ type: rule });
    if (Array.isArray(rule) && (typeof rule[0] === 'string' || typeof rule[0] === 'function')) return this.fromObject({ type: rule[0], ...(rule[1] || {}) });
    if (isPlainObject(rule)) {
      if (Array.isArray(rule._fluent)) return this.fromFluent(rule);
      if (Array.isArray(rule.operations) && ('field' in rule || 'path' in rule)) return this.fromManifestField(rule);
      return this.fromObject(rule);
    }
    throw new UniversalValidationConfigurationError('Unsupported schema rule.', { details: { ruleType: typeof rule } });
  }

  fromString(value) {
    if (!value.includes('|') && TYPES.has(value.toLowerCase())) return { type: value.toLowerCase(), operations: [], options: {}, messages: {}, meta: {}, source: value };
    let type;
    const operations = [];
    const options = {};
    for (const part of splitTopLevel(value, '|')) {
      const separator = part.indexOf(':');
      const rawName = separator === -1 ? part : part.slice(0, separator);
      const rawArgs = separator === -1 ? undefined : part.slice(separator + 1);
      const lower = rawName.trim().toLowerCase();
      if (TYPES.has(lower)) { type = lower; continue; }
      const name = ALIASES[lower] || rawName.trim();
      if (name === 'raw') { options.sanitize = false; continue; }
      operations.push({ name, args: parseArguments(rawArgs) });
    }
    return { type, operations, options, messages: {}, meta: {}, source: value };
  }

  fromFluent(rule) {
    const options = { ...rule };
    delete options.type; delete options._fluent; delete options.messages; delete options.meta;
    return { type: rule.type, operations: rule._fluent.map((entry) => ({ name: entry.name, args: Array.isArray(entry.args) ? [...entry.args] : [] })), options, messages: { ...(rule.messages || {}) }, meta: { ...(rule.meta || {}) }, source: rule };
  }

  fromObject(rule) {
    const input = { ...rule };
    const operations = [];
    const options = {};
    const messages = { ...(input.messages || input.message || {}) };
    const meta = { ...(input.meta || {}) };
    const type = input.type;
    for (const key of ['schema', 'items', 'default', 'when', 'sanitize', 'coerce', 'bail', 'sensitive', 'unknownKeys']) if (Object.prototype.hasOwnProperty.call(input, key)) options[key] = input[key];
    if (input.optional === true) operations.push({ name: 'optional', args: [] });
    if (input.nullable === true) operations.push({ name: 'nullable', args: [] });
    for (const [rawName, value] of Object.entries(input)) {
      if (RESERVED.has(rawName) || value === false || value == null) continue;
      const name = ALIASES[rawName.toLowerCase()] || rawName;
      if (name === 'regex') operations.push({ name, args: [value instanceof RegExp ? value : new RegExp(String(value))] });
      else if (value === true) operations.push({ name, args: [] });
      else if (Array.isArray(value) && ['in', 'notIn', 'requiredWith', 'requiredWithout', 'requiredWithoutAll'].includes(name)) operations.push({ name, args: [...value] });
      else operations.push({ name, args: [value] });
    }
    return { type, operations, options, messages, meta, source: rule };
  }

  fromManifestField(field) {
    return {
      type: field.type,
      operations: (field.operations || []).map((entry) => ({ name: entry.name, args: (entry.args || []).map(deserializeArgument), descriptor: entry })),
      options: { ...(field.options || {}) },
      messages: { ...(field.messages || {}) },
      meta: { ...(field.meta || {}) },
      source: field,
    };
  }
}

export function serializeArgument(value) {
  if (value instanceof RegExp) return { $type: 'regexp', source: value.source, flags: value.flags };
  if (value instanceof Date) return { $type: 'date', value: value.toISOString() };
  if (typeof value === 'bigint') return { $type: 'bigint', value: String(value) };
  if (typeof value === 'function') return { $type: 'server-function', name: value.name || 'anonymous' };
  if (value instanceof ArrayBuffer) return { $type: 'bytes', value: Array.from(new Uint8Array(value)) };
  if (ArrayBuffer.isView(value)) return { $type: 'bytes', value: Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  if (Array.isArray(value)) return value.map(serializeArgument);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serializeArgument(item)]));
  return value;
}

export function deserializeArgument(value) {
  if (Array.isArray(value)) return value.map(deserializeArgument);
  if (!isPlainObject(value) || !value.$type) return isPlainObject(value) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deserializeArgument(item)])) : value;
  if (value.$type === 'regexp') return new RegExp(value.source || '', value.flags || '');
  if (value.$type === 'date') return new Date(value.value);
  if (value.$type === 'bigint') return BigInt(value.value);
  if (value.$type === 'bytes') return new Uint8Array(value.value || []);
  return value;
}

export default UniversalRuleParser;
