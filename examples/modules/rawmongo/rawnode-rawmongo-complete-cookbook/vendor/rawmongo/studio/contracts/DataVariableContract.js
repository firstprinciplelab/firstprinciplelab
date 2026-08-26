'use strict';

import { BLOCKED_KEYS, stableJson } from '../support/index.js';
import { DataDefinitionError } from '../errors/DataStudioError.js';

const TYPES = new Set(['any', 'string', 'number', 'integer', 'boolean', 'date', 'object', 'array', 'objectId', 'objectId[]', 'email', 'url']);

export class DataVariableContract {
  constructor(schema = {}, options = {}) {
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) throw new DataDefinitionError('Variable contract schema must be a plain object.');
    this.schema = Object.freeze(Object.fromEntries(Object.entries(schema).map(([key, rule]) => [assertPath(key), normalizeRule(rule)])));
    this.unknown = options.unknown || 'error';
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 1_048_576;
    this.sensitive = Object.freeze(new Set(Object.entries(this.schema).filter(([, rule]) => rule.sensitive).map(([key]) => key)));
    Object.freeze(this);
  }

  validate(input = {}, options = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new DataDefinitionError('Variable input must be a plain object.');
    rejectUnsafeKeys(input);
    const output = {};
    const issues = [];
    for (const [path, rule] of Object.entries(this.schema)) {
      let value = getPath(input, path);
      if (value === undefined && Object.prototype.hasOwnProperty.call(rule, 'default')) value = typeof rule.default === 'function' ? rule.default() : rule.default;
      if (value === undefined) {
        if (rule.required) issues.push(issue('required', path, 'Value is required.'));
        continue;
      }
      if (value === null) {
        if (!rule.nullable) issues.push(issue('nullable', path, 'Null is not allowed.'));
        else setPath(output, path, null);
        continue;
      }
      const normalized = normalizeValue(value, rule, path, issues);
      if (!issues.some((entry) => entry.path === path)) setPath(output, path, normalized);
    }
    if ((options.unknown || this.unknown) === 'error') {
      for (const path of flattenPaths(input)) {
        if (!knownPath(path, Object.keys(this.schema))) issues.push(issue('unknown', path, 'Unknown value.'));
      }
    }
    const bytes = Buffer.byteLength(stableJson(output));
    if (bytes > (options.maxBytes || this.maxBytes)) issues.push(issue('maxBytes', '$', `Serialized values exceed ${options.maxBytes || this.maxBytes} bytes.`, { bytes }));
    return Object.freeze({ ok: issues.length === 0, value: Object.freeze(output), issues: Object.freeze(issues), bytes });
  }

  assert(input, options = {}) {
    const result = this.validate(input, options);
    if (!result.ok) throw new DataDefinitionError('Variable contract validation failed.', { details: { issues: result.issues } });
    return result.value;
  }

  redact(input = {}) {
    const copy = structuredCloneSafe(input);
    for (const path of this.sensitive) if (getPath(copy, path) !== undefined) setPath(copy, path, '[REDACTED]');
    return copy;
  }

  describe() { return Object.freeze({ schema: this.schema, unknown: this.unknown, maxBytes: this.maxBytes, sensitive: [...this.sensitive] }); }
}

function normalizeRule(input) {
  const rule = typeof input === 'string' ? { type: input } : { ...(input || {}) };
  const type = String(rule.type || 'any');
  if (!TYPES.has(type)) throw new DataDefinitionError(`Unsupported variable type: ${type}`);
  return Object.freeze({
    type,
    required: rule.required === true,
    nullable: rule.nullable === true,
    sensitive: rule.sensitive === true,
    min: rule.min,
    max: rule.max,
    minBytes: rule.minBytes,
    maxBytes: rule.maxBytes,
    enum: Array.isArray(rule.enum) ? Object.freeze([...rule.enum]) : null,
    pattern: rule.pattern instanceof RegExp ? rule.pattern : rule.pattern ? new RegExp(String(rule.pattern)) : null,
    validate: typeof rule.validate === 'function' ? rule.validate : null,
    ...(Object.prototype.hasOwnProperty.call(rule, 'default') ? { default: rule.default } : {}),
  });
}
function normalizeValue(value, rule, path, issues) {
  let output = value;
  switch (rule.type) {
    case 'string': case 'email': case 'url': case 'objectId': output = String(value); break;
    case 'number': output = Number(value); if (!Number.isFinite(output)) issues.push(issue('type', path, 'Expected a finite number.')); break;
    case 'integer': output = Number(value); if (!Number.isSafeInteger(output)) issues.push(issue('type', path, 'Expected a safe integer.')); break;
    case 'boolean': if (typeof value !== 'boolean') issues.push(issue('type', path, 'Expected a boolean.')); break;
    case 'date': { const date = value instanceof Date ? value : new Date(value); if (Number.isNaN(date.getTime())) issues.push(issue('type', path, 'Expected a valid date.')); else output = date.toISOString(); break; }
    case 'object': if (!value || typeof value !== 'object' || Array.isArray(value)) issues.push(issue('type', path, 'Expected an object.')); else rejectUnsafeKeys(value); break;
    case 'array': if (!Array.isArray(value)) issues.push(issue('type', path, 'Expected an array.')); break;
    case 'objectId[]': if (!Array.isArray(value) || value.some((entry) => !/^[a-f0-9]{24}$/i.test(String(entry)))) issues.push(issue('type', path, 'Expected an array of ObjectId strings.')); else output = value.map(String); break;
    default: break;
  }
  if (rule.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(output)) issues.push(issue('email', path, 'Expected an email address.'));
  if (rule.type === 'url') { try { const url = new URL(output); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); } catch { issues.push(issue('url', path, 'Expected an HTTP(S) URL.')); } }
  if (rule.type === 'objectId' && !/^[a-f0-9]{24}$/i.test(output)) issues.push(issue('objectId', path, 'Expected a 24-character ObjectId string.'));
  if (typeof output === 'string') {
    const bytes = Buffer.byteLength(output);
    if (rule.minBytes != null && bytes < rule.minBytes) issues.push(issue('minBytes', path, `Expected at least ${rule.minBytes} bytes.`));
    if (rule.maxBytes != null && bytes > rule.maxBytes) issues.push(issue('maxBytes', path, `Expected at most ${rule.maxBytes} bytes.`));
    if (rule.pattern && !rule.pattern.test(output)) issues.push(issue('pattern', path, 'Value does not match the required pattern.'));
  }
  if (typeof output === 'number') {
    if (rule.min != null && output < rule.min) issues.push(issue('min', path, `Expected a value of at least ${rule.min}.`));
    if (rule.max != null && output > rule.max) issues.push(issue('max', path, `Expected a value no greater than ${rule.max}.`));
  }
  if (rule.enum && !rule.enum.some((entry) => Object.is(entry, output))) issues.push(issue('enum', path, 'Value is outside the allowed set.'));
  if (rule.validate) { const result = rule.validate(output); if (result !== true && result != null) issues.push(issue('custom', path, typeof result === 'string' ? result : 'Custom validation failed.')); }
  return output;
}
function issue(code, path, message, details = null) { return Object.freeze({ level: 'error', code, path, message, details }); }
function assertPath(value) { const path = String(value || '').trim(); if (!path || path.split('.').some((part) => !part || BLOCKED_KEYS.has(part))) throw new DataDefinitionError(`Unsafe variable path: ${value}`); return path; }
function rejectUnsafeKeys(value, seen = new WeakSet()) { if (!value || typeof value !== 'object' || seen.has(value)) return; seen.add(value); for (const [key, child] of Object.entries(value)) { if (BLOCKED_KEYS.has(key)) throw new DataDefinitionError(`Unsafe key: ${key}`); rejectUnsafeKeys(child, seen); } }
function getPath(source, path) { return path.split('.').reduce((value, segment) => value?.[segment], source); }
function setPath(target, path, value) { const parts = path.split('.'); let current = target; for (let i = 0; i < parts.length - 1; i++) current = current[parts[i]] ||= {}; current[parts.at(-1)] = value; }
function flattenPaths(value, prefix = '', output = []) { if (!value || typeof value !== 'object' || Array.isArray(value)) return output; for (const [key, child] of Object.entries(value)) { const path = prefix ? `${prefix}.${key}` : key; output.push(path); if (child && typeof child === 'object' && !Array.isArray(child)) flattenPaths(child, path, output); } return output; }
function knownPath(path, known) { return known.some((entry) => entry === path || entry.startsWith(`${path}.`) || path.startsWith(`${entry}.`)); }
function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); } }
export default DataVariableContract;
