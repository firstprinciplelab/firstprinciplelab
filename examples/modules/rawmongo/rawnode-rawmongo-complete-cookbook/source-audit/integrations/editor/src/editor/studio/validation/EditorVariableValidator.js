'use strict';

import EditorVariableContract from '../contracts/EditorVariableContract.js';
import EditorLintReport from './EditorLintReport.js';
import { clone, estimateBytes, isPlainObject, redact } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorVariableValidator {
  constructor(options = {}) { this.maxBytes = Number(options.maxBytes) || 1024 * 1024; this.unknown = options.unknown || 'error'; }

  validate(contractInput, data = {}, options = {}) {
    const contract = EditorVariableContract.create(contractInput || {}, { maxBytes: options.maxBytes || this.maxBytes, unknown: options.unknown || this.unknown });
    const report = new EditorLintReport({ definition: options.definition || null });
    const output = clone(data && typeof data === 'object' ? data : {});
    for (const [path, rule] of contract.entries()) {
      let value = get(output, path);
      if (value === undefined && rule.default !== undefined) { set(output, path, clone(rule.default)); value = get(output, path); }
      if (value === undefined || value === null) {
        if (rule.required && !(rule.nullable && value === null)) report.error('EDITOR_VARIABLE_REQUIRED', `Required editor variable [${path}] is missing.`, { path });
        continue;
      }
      const error = validateType(value, rule);
      if (error) report.error(error.code, error.message, { path, type: rule.type });
      if (rule.enum && !rule.enum.some((entry) => Object.is(entry, value))) report.error('EDITOR_VARIABLE_ENUM', `Editor variable [${path}] is not one of the permitted values.`, { path });
      if (rule.pattern && typeof value === 'string' && !(new RegExp(rule.pattern).test(value))) report.error('EDITOR_VARIABLE_PATTERN', `Editor variable [${path}] does not match its required pattern.`, { path });
    }
    const knownRoots = new Set(contract.entries().map(([path]) => path.split('.')[0]));
    for (const key of Object.keys(output)) {
      if (knownRoots.has(key)) continue;
      const policy = options.unknown || contract.unknown || this.unknown;
      if (policy === 'error') report.error('EDITOR_VARIABLE_UNKNOWN', `Unknown editor variable [${key}].`, { path: key });
      else if (policy === 'warn') report.warning('EDITOR_VARIABLE_UNKNOWN', `Unknown editor variable [${key}].`, { path: key });
    }
    const bytes = estimateBytes(output);
    report.metrics.variableBytes = bytes;
    if (bytes > (options.maxBytes || contract.maxBytes || this.maxBytes)) report.error('EDITOR_VARIABLE_BYTES_EXCEEDED', 'Editor variables exceed the configured serialized byte limit.', { bytes, maxBytes: options.maxBytes || contract.maxBytes || this.maxBytes });
    const result = Object.freeze({ ok: report.ok, data: output, redacted: redactByContract(output, contract), report: report.toJSON() });
    if (!result.ok && options.throw !== false) throw new EditorStudioValidationError('Editor variable validation failed.', { code: 'EDITOR_VARIABLE_VALIDATION_FAILED', details: result.report });
    return result;
  }
}

function get(object, path) { let value = object; for (const part of path.split('.')) { if (value == null) return undefined; value = value[part]; } return value; }
function set(object, path, value) { const parts = path.split('.'); let cursor = object; while (parts.length > 1) { const part = parts.shift(); if (!isPlainObject(cursor[part])) cursor[part] = {}; cursor = cursor[part]; } cursor[parts[0]] = value; }
function validateType(value, rule) {
  const type = rule.type;
  const fail = (code, message) => ({ code, message });
  if (type === 'any') return null;
  if (type === 'string' || type === 'email' || type === 'url' || type === 'date') {
    if (typeof value !== 'string' && !(type === 'date' && value instanceof Date)) return fail('EDITOR_VARIABLE_TYPE', `Editor variable [${rule.path}] must be ${type}.`);
    const text = value instanceof Date ? value.toISOString() : value;
    if (rule.min != null && text.length < rule.min) return fail('EDITOR_VARIABLE_MIN', `Editor variable [${rule.path}] is shorter than permitted.`);
    if (rule.max != null && text.length > rule.max) return fail('EDITOR_VARIABLE_MAX', `Editor variable [${rule.path}] is longer than permitted.`);
    if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return fail('EDITOR_VARIABLE_EMAIL', `Editor variable [${rule.path}] must be a valid email address.`);
    if (type === 'url') { try { const url = new URL(text); if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) throw new Error(); } catch { return fail('EDITOR_VARIABLE_URL', `Editor variable [${rule.path}] must be a safe URL.`); } }
    if (type === 'date' && Number.isNaN(new Date(text).getTime())) return fail('EDITOR_VARIABLE_DATE', `Editor variable [${rule.path}] must be a valid date.`);
    return null;
  }
  if (type === 'number' && typeof value !== 'number') return fail('EDITOR_VARIABLE_TYPE', `Editor variable [${rule.path}] must be a number.`);
  if (type === 'integer' && !Number.isSafeInteger(value)) return fail('EDITOR_VARIABLE_TYPE', `Editor variable [${rule.path}] must be an integer.`);
  if (type === 'boolean' && typeof value !== 'boolean') return fail('EDITOR_VARIABLE_TYPE', `Editor variable [${rule.path}] must be boolean.`);
  if (type === 'array' && !Array.isArray(value)) return fail('EDITOR_VARIABLE_TYPE', `Editor variable [${rule.path}] must be an array.`);
  if ((type === 'object' || type === 'json') && !isPlainObject(value)) return fail('EDITOR_VARIABLE_TYPE', `Editor variable [${rule.path}] must be an object.`);
  return null;
}
function redactByContract(data, contract) { const output = clone(data); for (const [path, rule] of contract.entries()) if (rule.sensitive && get(output, path) !== undefined) set(output, path, '[REDACTED]'); return redact(output); }
export default EditorVariableValidator;
