'use strict';

import { BLOCKED_KEYS, deepFreeze, frontendError, isPlainObject, stableStringify } from '../support/index.js';

const TYPES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'array', 'object', 'url']);

export class FrontendVariableContract {
  constructor(definitions = {}, options = {}) {
    this.definitions = new Map();
    this.unknown = String(options.unknown || 'error');
    this.maxBytes = Number(options.maxBytes) || 1024 * 1024;
    for (const [path, rule] of Object.entries(definitions || {})) this.define(path, rule);
  }

  define(path, rule = {}) {
    const name = String(path || '').trim();
    if (!name || name.split('.').some((part) => !part || BLOCKED_KEYS.has(part))) throw frontendError(`Unsafe frontend variable path: ${path}`, 'FRONTEND_VARIABLE_PATH_INVALID');
    const source = typeof rule === 'string' ? parseRule(rule) : { ...rule };
    const type = String(source.type || 'any').toLowerCase();
    if (!TYPES.has(type)) throw frontendError(`Unknown frontend variable type: ${type}`, 'FRONTEND_VARIABLE_TYPE_INVALID');
    this.definitions.set(name, Object.freeze({
      type, required: source.required === true, nullable: source.nullable === true,
      sensitive: source.sensitive === true, default: source.default,
      min: source.min == null ? null : Number(source.min), max: source.max == null ? null : Number(source.max),
    }));
    return this;
  }

  validate(input = {}) {
    if (!isPlainObject(input)) return { ok: false, errors: [{ path: '$', code: 'type', message: 'Frontend variables must be an object.' }], value: {} };
    let bytes;
    try { bytes = Buffer.byteLength(stableStringify(input)); }
    catch (error) { return { ok: false, errors: [{ path: '$', code: error.code || 'serialization', message: error.message }], value: {} }; }
    const errors = [];
    if (bytes > this.maxBytes) errors.push({ path: '$', code: 'size', message: `Frontend variables exceed ${this.maxBytes} bytes.` });
    const output = structuredCloneSafe(input);
    for (const [name, rule] of this.definitions) {
      let value = get(output, name);
      if (value === undefined && rule.default !== undefined) { set(output, name, rule.default); value = rule.default; }
      if (value === undefined) { if (rule.required) errors.push({ path: name, code: 'required', message: 'Value is required.' }); continue; }
      if (value === null && rule.nullable) continue;
      const issue = validateType(value, rule);
      if (issue) errors.push({ path: name, ...issue });
    }
    if (this.unknown === 'error') {
      for (const leaf of leaves(input)) if (![...this.definitions].some(([name]) => leaf === name || name.startsWith(`${leaf}.`) || leaf.startsWith(`${name}.`))) errors.push({ path: leaf, code: 'unknown', message: 'Unknown frontend variable.' });
    }
    return deepFreeze({ ok: errors.length === 0, bytes, errors, value: output });
  }

  toJSON() { return { unknown: this.unknown, maxBytes: this.maxBytes, definitions: Object.fromEntries(this.definitions) }; }
}

function parseRule(value) {
  const pieces = String(value).split('|').map((part) => part.trim()).filter(Boolean);
  const output = {};
  for (const piece of pieces) {
    if (piece === 'required' || piece === 'nullable' || piece === 'sensitive') output[piece] = true;
    else if (TYPES.has(piece)) output.type = piece;
  }
  return output;
}
function validateType(value, rule) {
  const type = rule.type;
  const valid = type === 'any'
    || (type === 'string' && typeof value === 'string')
    || (type === 'number' && typeof value === 'number' && Number.isFinite(value))
    || (type === 'integer' && Number.isSafeInteger(value))
    || (type === 'boolean' && typeof value === 'boolean')
    || (type === 'array' && Array.isArray(value))
    || (type === 'object' && isPlainObject(value))
    || (type === 'url' && validUrl(value));
  if (!valid) return { code: 'type', message: `Expected ${type}.` };
  const size = typeof value === 'string' || Array.isArray(value) ? value.length : null;
  if (size != null && rule.min != null && size < rule.min) return { code: 'min', message: `Minimum length is ${rule.min}.` };
  if (size != null && rule.max != null && size > rule.max) return { code: 'max', message: `Maximum length is ${rule.max}.` };
  return null;
}
function validUrl(value) { try { const url = new URL(String(value)); return ['http:', 'https:', '/'].includes(url.protocol) || String(value).startsWith('/'); } catch { return String(value).startsWith('/'); } }
function get(object, key) { return key.split('.').reduce((value, part) => value == null ? undefined : value[part], object); }
function set(object, key, value) { const parts = key.split('.'); let cursor = object; for (const part of parts.slice(0, -1)) cursor = cursor[part] ||= {}; cursor[parts.at(-1)] = value; }
function leaves(value, prefix = '', output = []) { if (!isPlainObject(value)) { if (prefix) output.push(prefix); return output; } for (const [key, child] of Object.entries(value)) { if (BLOCKED_KEYS.has(key)) continue; const next = prefix ? `${prefix}.${key}` : key; if (isPlainObject(child)) leaves(child, next, output); else output.push(next); } return output; }
function structuredCloneSafe(value) { return JSON.parse(stableStringify(value)); }
export default FrontendVariableContract;
