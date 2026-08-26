'use strict';

import PhoneVariableContract from '../contracts/PhoneVariableContract.js';
import { PhoneVariableValidationError } from '../errors/PhoneStudioError.js';
import {
  clone,
  deepGet,
  deepSet,
  isE164,
  isPlainObject,
  isUrl,
} from '../support/index.js';

export class PhoneVariableValidator {
  constructor(options = {}) {
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 256 * 1024;
    this.maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 32;
    this.unknown = options.unknown || 'error';
  }

  async validate(input = {}, contractInput = {}, options = {}) {
    const contract = contractInput instanceof PhoneVariableContract
      ? contractInput
      : new PhoneVariableContract(contractInput, {
          maxBytes: this.maxBytes,
          unknown: options.unknown || this.unknown,
        });
    const values = clone(input || {}, { circular: 'throw', maxDepth: this.maxDepth });
    const redactedData = clone(values, { circular: 'throw', maxDepth: this.maxDepth });
    const errors = [];
    const warnings = [];

    for (const [name, rule] of Object.entries(contract.variables)) {
      let value = deepGet(values, name);
      if (value === undefined && rule.default !== undefined) {
        value = clone(rule.default, { circular: 'throw', maxDepth: this.maxDepth });
        deepSet(values, name, value);
        deepSet(redactedData, name, rule.sensitive ? '[REDACTED]' : clone(value));
      }
      if (value === undefined) {
        if (rule.required) errors.push(problem(name, 'required', 'Variable is required.'));
        continue;
      }
      if (value === null) {
        if (!rule.nullable) errors.push(problem(name, 'nullable', 'Variable may not be null.'));
        if (rule.sensitive) deepSet(redactedData, name, '[REDACTED]');
        continue;
      }
      await validateType(name, value, rule, values, errors);
      if (rule.sensitive) deepSet(redactedData, name, '[REDACTED]');
    }

    const topLevelAllowed = new Set(Object.keys(contract.variables).map((name) => name.split('.')[0]));
    const unknownPolicy = String(options.unknown || contract.unknown || this.unknown).toLowerCase();
    for (const name of Object.keys(values)) {
      if (topLevelAllowed.has(name)) continue;
      if (unknownPolicy === 'error') errors.push(problem(name, 'unknown', 'Unknown variable.'));
      else if (unknownPolicy === 'warn') warnings.push(problem(name, 'unknown', 'Unknown variable.'));
    }

    let serialized;
    try { serialized = JSON.stringify(values); }
    catch (cause) {
      throw new PhoneVariableValidationError('Phone variables must be JSON-serializable.', {
        code: 'PHONE_VARIABLES_NOT_SERIALIZABLE',
        cause,
      });
    }
    const bytes = Buffer.byteLength(serialized);
    const maxBytes = Number(options.maxBytes || contract.maxBytes || this.maxBytes);
    if (bytes > maxBytes) {
      errors.push(problem('$', 'maxBytes', `Variables exceed ${maxBytes} bytes.`, { bytes, maxBytes }));
    }

    const result = Object.freeze({
      ok: errors.length === 0,
      values,
      data: values,
      redactedData,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
      bytes,
      contract: contract.toJSON(),
    });
    if (!result.ok && options.throw !== false) {
      throw new PhoneVariableValidationError('Phone message variables failed validation.', {
        details: result,
      });
    }
    return result;
  }
}

async function validateType(name, value, rule, data, errors) {
  let valid = true;
  switch (rule.type) {
    case 'string': valid = typeof value === 'string'; break;
    case 'number': valid = typeof value === 'number' && Number.isFinite(value); break;
    case 'integer': valid = Number.isSafeInteger(value); break;
    case 'boolean': valid = typeof value === 'boolean'; break;
    case 'array': valid = Array.isArray(value); break;
    case 'object': valid = isPlainObject(value); break;
    case 'date': valid = value instanceof Date || !Number.isNaN(Date.parse(String(value))); break;
    case 'email': valid = typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); break;
    case 'url': valid = typeof value === 'string' && isUrl(value); break;
    case 'phone': valid = typeof value === 'string' && isE164(value); break;
    case 'any': default: valid = true;
  }
  if (!valid) {
    errors.push(problem(name, 'type', `Expected ${rule.type}.`, {
      actual: Array.isArray(value) ? 'array' : typeof value,
    }));
    return;
  }

  const size = typeof value === 'string' || Array.isArray(value) ? value.length : null;
  if (rule.min != null && size != null && size < rule.min) {
    errors.push(problem(name, 'min', `Minimum length is ${rule.min}.`));
  }
  if (rule.max != null && size != null && size > rule.max) {
    errors.push(problem(name, 'max', `Maximum length is ${rule.max}.`));
  }
  if (rule.enum && !rule.enum.includes(value)) {
    errors.push(problem(name, 'enum', 'Value is not in the allowed set.'));
  }
  if (rule.pattern && typeof value === 'string') {
    let pattern;
    try { pattern = rule.pattern instanceof RegExp ? rule.pattern : new RegExp(rule.pattern); }
    catch {
      errors.push(problem(name, 'pattern', 'Variable contract contains an invalid pattern.'));
      pattern = null;
    }
    if (pattern && !pattern.test(value)) errors.push(problem(name, 'pattern', 'Value does not match the required pattern.'));
  }
  if (typeof rule.validate === 'function') {
    let custom;
    try { custom = await rule.validate(value, data); }
    catch (cause) {
      errors.push(problem(name, 'validate', cause?.message || 'Custom variable validation failed.'));
      return;
    }
    if (custom === false) errors.push(problem(name, 'validate', 'Custom variable validation failed.'));
    else if (typeof custom === 'string') errors.push(problem(name, 'validate', custom));
    else if (custom && custom.ok === false) errors.push(problem(name, 'validate', custom.message || 'Custom variable validation failed.', custom));
  }
}

function problem(path, rule, message, details = null) {
  return { path, rule, message, details };
}

export default PhoneVariableValidator;
