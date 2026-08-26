'use strict';

import PaymentVariableContract from '../contracts/PaymentVariableContract.js';
import { PaymentVariableValidationError } from '../errors/PaymentStudioError.js';
import { clone, deepGet, deepSet, formatMoney, isPlainObject, normalizeCurrency, stableStringify, validateEmail, validateMinorAmount } from '../support/index.js';

export class PaymentVariableValidator {
  constructor(options = {}) { this.maxBytes = options.maxBytes || 2 * 1024 * 1024; this.maxErrors = options.maxErrors || 100; this.unknown = options.unknown || null; }
  async validate(data = {}, contractInput = {}, options = {}) {
    const contract = PaymentVariableContract.create(contractInput, options); const output = clone(data, { circular: 'throw' }); const errors = []; const warnings = [];
    let bytes = 0; try { bytes = Buffer.byteLength(stableStringify(output)); } catch (error) { errors.push(issue('PAYMENT_VARIABLES_NOT_SERIALIZABLE', '$', error.message)); }
    if (bytes > (options.maxBytes || this.maxBytes)) errors.push(issue('PAYMENT_VARIABLES_TOO_LARGE', '$', `Payment variables exceed ${options.maxBytes || this.maxBytes} bytes.`));
    for (const [path, definition] of contract.entries()) {
      const value = deepGet(output, path, MISSING);
      if (value === MISSING) { if (definition.default !== undefined) deepSet(output, path, clone(definition.default)); else if (definition.required) errors.push(issue('PAYMENT_VARIABLE_REQUIRED', path, 'Required variable is missing.')); continue; }
      if (value == null) { if (definition.required && !definition.nullable) errors.push(issue('PAYMENT_VARIABLE_REQUIRED', path, 'Required variable cannot be null.')); continue; }
      const results = await validateValue(value, definition, path, options); errors.push(...results.errors); warnings.push(...results.warnings);
      if (errors.length >= this.maxErrors) break;
    }
    const unknownPolicy = options.unknown || this.unknown || contract.unknown;
    if (unknownPolicy !== 'allow') for (const path of unknownPaths(output, contract.definitions).slice(0, this.maxErrors - errors.length)) (unknownPolicy === 'warning' || unknownPolicy === 'warn' ? warnings : errors).push(issue('PAYMENT_VARIABLE_UNKNOWN', path, 'Variable is not declared by the payment contract.'));
    const result = Object.freeze({ ok: errors.length === 0, data: Object.freeze(output), redactedData: Object.freeze(redactContract(output, contract)), errors: Object.freeze(errors.map(Object.freeze)), warnings: Object.freeze(warnings.map(Object.freeze)), contract, bytes });
    if (!result.ok && options.throw !== false) throw new PaymentVariableValidationError(result.errors, { details: { warnings: result.warnings } });
    return result;
  }
}
async function validateValue(value, definition, path, options) {
  const errors = []; const warnings = []; const type = String(definition.type || 'any').toLowerCase();
  if (!matchesType(value, type)) errors.push(issue('PAYMENT_VARIABLE_TYPE', path, `Expected ${type}; received ${describeType(value)}.`));
  if (definition.enum && !definition.enum.some((candidate) => Object.is(candidate, value))) errors.push(issue('PAYMENT_VARIABLE_ENUM', path, 'Value is not in the allowed set.'));
  const size = comparableSize(value); if (definition.min != null && size != null && size < Number(definition.min)) errors.push(issue('PAYMENT_VARIABLE_MIN', path, `Value is below minimum ${definition.min}.`)); if (definition.max != null && size != null && size > Number(definition.max)) errors.push(issue('PAYMENT_VARIABLE_MAX', path, `Value exceeds maximum ${definition.max}.`));
  if (typeof definition.validate === 'function') { const custom = await definition.validate(value, { path, options }); if (custom === false) errors.push(issue('PAYMENT_VARIABLE_CUSTOM', path, 'Custom validation failed.')); else if (typeof custom === 'string') errors.push(issue('PAYMENT_VARIABLE_CUSTOM', path, custom)); }
  return { errors, warnings };
}
function matchesType(value, type) { switch (type) { case 'any': return true; case 'string': return typeof value === 'string'; case 'number': return typeof value === 'number' && Number.isFinite(value); case 'integer': return Number.isSafeInteger(value); case 'boolean': return typeof value === 'boolean'; case 'array': return Array.isArray(value); case 'object': return isPlainObject(value); case 'date': return value instanceof Date || (typeof value === 'string' && Number.isFinite(Date.parse(value))); case 'email': return typeof value === 'string' && validateEmail(value); case 'url': return typeof value === 'string' && /^(?:https?:\/\/|\/|#)/i.test(value); case 'currency': try { normalizeCurrency(value); return true; } catch { return false; } case 'money': return isPlainObject(value) && validateMinorAmount(value.amount) && /^[A-Z]{3}$/.test(String(value.currency || '').toUpperCase()); case 'serializable': try { stableStringify(value); return true; } catch { return false; } default: return true; } }
function describeType(value) { if (value === null) return 'null'; if (Array.isArray(value)) return 'array'; return typeof value; }
function comparableSize(value) { if (typeof value === 'number') return value; if (typeof value === 'string' || Array.isArray(value)) return value.length; if (isPlainObject(value)) return Object.keys(value).length; return null; }
function issue(code, path, message, details = null) { return { code, path, message, details }; }
function flatten(value, prefix = '', output = []) { if (prefix) output.push({ path: prefix, value }); if (Array.isArray(value)) value.forEach((item, index) => flatten(item, prefix ? `${prefix}.${index}` : String(index), output)); else if (isPlainObject(value)) Object.entries(value).forEach(([key, item]) => flatten(item, prefix ? `${prefix}.${key}` : key, output)); return output; }
function patternRegex(pattern) {
  const escaped = String(pattern)
    .split('.')
    .map((part) => part === '*' ? '[^.]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\.');
  return new RegExp(`^${escaped}$`);
}
function unknownPaths(data, definitions) {
  const entries = Object.entries(definitions || {});
  const regexes = entries.map(([pattern]) => patternRegex(pattern));
  const declaredContainers = entries
    .filter(([, definition]) => ['object', 'array', 'any', 'serializable'].includes(String(definition?.type || '').toLowerCase()))
    .map(([pattern]) => String(pattern).replace(/\.\*$/, ''));
  return flatten(data)
    .filter((entry) => !entry.value || typeof entry.value !== 'object')
    .map((entry) => entry.path)
    .filter((path) => !regexes.some((regex) => regex.test(path)))
    .filter((path) => !declaredContainers.some((prefix) => path === prefix || path.startsWith(`${prefix}.`)));
}
function redactContract(data, contract) {
  const output = clone(data, { circular: 'throw' });
  for (const [path, definition] of contract.entries()) {
    if (definition.sensitive !== true) continue;
    if (deepGet(output, path, MISSING) !== MISSING) deepSet(output, path, '[redacted]');
  }
  return output;
}
const MISSING = Symbol('payment.variable.missing');
export default PaymentVariableValidator;
