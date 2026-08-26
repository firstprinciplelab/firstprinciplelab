'use strict';

import { BLOCKED_KEYS, clone, deepFreeze, redact, stableJson } from '../support/index.js';
import { SdspaStudioValidationError } from '../errors/SdspaStudioError.js';

const TYPES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'array', 'object', 'url', 'email']);

export class SdspaVariableContract {
  constructor(definitions = {}, options = {}) {
    this.unknown = String(options.unknown || options.unknownVariables || 'error');
    this.maximumBytes = Number(options.maxBytes || 1_048_576);
    this.fields = new Map();
    for (const [path, input] of Object.entries(definitions || {})) this.fields.set(path, normalizeField(path, input));
    Object.freeze(this);
  }

  validate(values = {}, options = {}) {
    const input = values && typeof values === 'object' ? values : {};
    const issues = [];
    const output = {};
    for (const [path, field] of this.fields) {
      const present = hasPath(input, path);
      let value = present ? getPath(input, path) : field.default;
      if (!present && value === undefined && field.required) {
        issues.push(issue(path, 'required', `Variable [${path}] is required.`));
        continue;
      }
      if (value === undefined) continue;
      if (value === null && field.nullable) { setPath(output, path, null); continue; }
      const result = validateType(value, field);
      if (!result.ok) { issues.push(issue(path, result.code, result.message)); continue; }
      if (field.validate) {
        let valid = false;
        try { valid = field.validate(value, input) !== false; } catch {}
        if (!valid) { issues.push(issue(path, 'custom', `Variable [${path}] failed custom validation.`)); continue; }
      }
      setPath(output, path, value);
    }
    if (this.unknown === 'error' || options.unknown === 'error') {
      for (const path of leafPaths(input)) if (!isKnown(path, this.fields)) issues.push(issue(path, 'unknown', `Unknown variable [${path}].`));
    }
    const bytes = Buffer.byteLength(stableJson(output));
    if (bytes > this.maximumBytes) issues.push(issue('$', 'bytes', `Variables exceed ${this.maximumBytes} bytes.`));
    const result = deepFreeze({ ok: issues.length === 0, values: deepFreeze(output), redacted: this.redact(output), issues: deepFreeze(issues), bytes });
    if (!result.ok && options.throw === true) throw new SdspaStudioValidationError('SDSPA variables failed validation.', issues);
    return result;
  }

  redact(values = {}) {
    const output = clone(redact(values));
    for (const [path, field] of this.fields) if (field.sensitive && hasPath(output, path)) setPath(output, path, '[redacted]');
    return deepFreeze(output);
  }

  describe() { return deepFreeze(Object.fromEntries([...this.fields].map(([key, value]) => [key, { ...value, validate: value.validate ? '[function]' : null }]))); }
  toJSON() { return this.describe(); }
  static from(value, options = {}) { return value instanceof SdspaVariableContract ? value : new SdspaVariableContract(value, options); }
}

function normalizeField(path, input) {
  const source = typeof input === 'string' ? { type: input } : { ...(input || {}) };
  const type = TYPES.has(source.type) ? source.type : 'any';
  return deepFreeze({
    path,
    type,
    required: source.required === true,
    nullable: source.nullable === true,
    default: source.default,
    sensitive: source.sensitive === true,
    maxBytes: Number(source.maxBytes || 65_536),
    min: source.min,
    max: source.max,
    pattern: source.pattern instanceof RegExp ? source.pattern : (source.pattern ? new RegExp(source.pattern) : null),
    validate: typeof source.validate === 'function' ? source.validate : null,
  });
}
function validateType(value, field) {
  const fail = (code, message) => ({ ok: false, code, message });
  if (field.type === 'string' || field.type === 'url' || field.type === 'email') {
    if (typeof value !== 'string') return fail('type', `Variable [${field.path}] must be a string.`);
    if (Buffer.byteLength(value) > field.maxBytes) return fail('bytes', `Variable [${field.path}] exceeds ${field.maxBytes} bytes.`);
    if (field.pattern && !field.pattern.test(value)) return fail('pattern', `Variable [${field.path}] has an invalid format.`);
    if (field.type === 'url') { try { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); } catch { return fail('url', `Variable [${field.path}] must be an HTTP(S) URL.`); } }
    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return fail('email', `Variable [${field.path}] must be an email address.`);
  } else if (field.type === 'number' || field.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value) || (field.type === 'integer' && !Number.isInteger(value))) return fail('type', `Variable [${field.path}] must be a ${field.type}.`);
    if (field.min != null && value < field.min) return fail('min', `Variable [${field.path}] is below the minimum.`);
    if (field.max != null && value > field.max) return fail('max', `Variable [${field.path}] exceeds the maximum.`);
  } else if (field.type === 'boolean' && typeof value !== 'boolean') return fail('type', `Variable [${field.path}] must be a boolean.`);
  else if (field.type === 'array' && !Array.isArray(value)) return fail('type', `Variable [${field.path}] must be an array.`);
  else if (field.type === 'object' && (!value || typeof value !== 'object' || Array.isArray(value))) return fail('type', `Variable [${field.path}] must be an object.`);
  return { ok: true };
}
function segments(path) { return String(path).split('.').filter((entry) => entry && !BLOCKED_KEYS.has(entry)); }
function hasPath(object, path) { let cursor = object; for (const key of segments(path)) { if (!cursor || !Object.prototype.hasOwnProperty.call(cursor, key)) return false; cursor = cursor[key]; } return true; }
function getPath(object, path) { let cursor = object; for (const key of segments(path)) cursor = cursor?.[key]; return cursor; }
function setPath(object, path, value) { const parts = segments(path); let cursor = object; for (let index = 0; index < parts.length - 1; index++) cursor = cursor[parts[index]] ||= {}; if (parts.length) cursor[parts.at(-1)] = value; }
function leafPaths(value, prefix = '', output = []) { if (!value || typeof value !== 'object' || Array.isArray(value)) { if (prefix) output.push(prefix); return output; } for (const [key, child] of Object.entries(value)) { if (BLOCKED_KEYS.has(key)) continue; const path = prefix ? `${prefix}.${key}` : key; if (child && typeof child === 'object' && !Array.isArray(child)) leafPaths(child, path, output); else output.push(path); } return output; }
function isKnown(path, fields) { return fields.has(path) || [...fields.keys()].some((key) => key.startsWith(`${path}.`) || path.startsWith(`${key}.`)); }
function issue(path, code, message) { return deepFreeze({ level: 'error', path, code, message }); }
export default SdspaVariableContract;
