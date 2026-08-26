'use strict';

import StorageVariableContract from '../contracts/StorageVariableContract.js';
import StorageLintReport from './StorageLintReport.js';
import { assertBoundedObject, clone, deepGet, deepSet, isPlainObject, stableStringify } from '../support/index.js';
import { StorageStudioValidationError } from '../errors/StorageStudioError.js';

export class StorageVariableValidator {
  constructor(options = {}) {
    this.maxBytes = Number(options.maxBytes || 256 * 1024);
    this.maxDepth = Number(options.maxDepth || 32);
    this.maxKeys = Number(options.maxKeys || 4096);
  }

  validate(definition = {}, input = {}, options = {}) {
    const contract = StorageVariableContract.create(definition);
    const data = clone(isPlainObject(input) ? input : {}, { circular: 'throw' });
    assertBoundedObject(data, { maxBytes: options.maxBytes || this.maxBytes, maxDepth: this.maxDepth, maxKeys: this.maxKeys });
    const report = new StorageLintReport({ subject: 'variables' });
    const output = clone(data, { circular: 'throw' });
    const declaredRoots = new Set();

    for (const [name, rule] of Object.entries(contract.variables)) {
      declaredRoots.add(name.split('.')[0]);
      let value = deepGet(data, name);
      if (value === undefined && rule.default !== undefined) { value = clone(rule.default); deepSet(output, name, value); }
      if (value === undefined) {
        if (rule.required) report.error('STORAGE_VARIABLE_REQUIRED', `Required variable [${name}] is missing.`, { name });
        continue;
      }
      if (value === null && rule.nullable) continue;
      const error = validateType(value, rule);
      if (error) report.error('STORAGE_VARIABLE_INVALID', `Variable [${name}] ${error}.`, { name, type: rule.type });
    }

    const unknown = Object.keys(data).filter((key) => !declaredRoots.has(key));
    if (unknown.length && contract.unknown === 'error') report.error('STORAGE_VARIABLE_UNKNOWN', `Unknown top-level variables: ${unknown.join(', ')}.`, { unknown });
    else if (unknown.length && contract.unknown === 'warn') report.warn('STORAGE_VARIABLE_UNKNOWN', `Unknown top-level variables: ${unknown.join(', ')}.`, { unknown });
    else if (unknown.length && contract.unknown === 'strip') for (const key of unknown) delete output[key];

    report.metric('bytes', Buffer.byteLength(stableStringify(output)));
    report.metric('declared', Object.keys(contract.variables).length);
    report.metric('unknown', unknown.length);
    if (!report.ok && options.throw !== false) throw new StorageStudioValidationError('Storage variables failed validation.', { details: report.toJSON() });
    return { ok: report.ok, data: Object.freeze(output), report, contract };
  }
}

function validateType(value, rule) {
  if (value === null) return rule.nullable ? null : 'may not be null';
  const type = rule.type || 'any';
  if (type === 'string' && typeof value !== 'string') return 'must be a string';
  if (type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) return 'must be a finite number';
  if (type === 'integer' && !Number.isSafeInteger(value)) return 'must be a safe integer';
  if (type === 'boolean' && typeof value !== 'boolean') return 'must be a boolean';
  if (type === 'array' && !Array.isArray(value)) return 'must be an array';
  if (type === 'object' && !isPlainObject(value)) return 'must be an object';
  if (type === 'date' && Number.isNaN(Date.parse(value instanceof Date ? value.toISOString() : String(value)))) return 'must be a date';
  if (type === 'url') { try { new URL(String(value)); } catch { return 'must be a valid URL'; } }
  if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) return 'must be an email address';
  if (type === 'bytes' && !(Buffer.isBuffer(value) || value instanceof Uint8Array)) return 'must be bytes';
  const length = typeof value === 'string' || Array.isArray(value) ? value.length : (typeof value === 'number' ? value : null);
  if (length != null && rule.min != null && length < rule.min) return `must be at least ${rule.min}`;
  if (length != null && rule.max != null && length > rule.max) return `must be at most ${rule.max}`;
  if (rule.enum && !rule.enum.includes(value)) return `must be one of ${rule.enum.join(', ')}`;
  if (rule.pattern && typeof value === 'string' && !(new RegExp(rule.pattern).test(value))) return 'does not match the required pattern';
  return null;
}

export default StorageVariableValidator;
