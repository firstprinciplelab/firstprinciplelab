'use strict';

const MailVariableContract = require('../contracts/MailVariableContract');
const { MailVariableValidationError } = require('../errors/MailStudioError');
const {
  clone,
  deepGet,
  deepSet,
  isPlainObject,
  stableStringify,
  validateEmail,
  validateUrl,
} = require('../support');

class MailVariableValidator {
  constructor(options = {}) {
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 4 * 1024 * 1024;
    this.maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 32;
    this.maxErrors = Number.isSafeInteger(options.maxErrors) ? options.maxErrors : 100;
    this.unknown = options.unknown || null;
  }

  async validate(data = {}, contractInput = {}, options = {}) {
    const contract = MailVariableContract.create(contractInput, options);
    const output = clone(data, { maxDepth: this.maxDepth, includeBuffers: false });
    const errors = [];
    const warnings = [];

    let serialized = '';
    try { serialized = stableStringify(output, 0); }
    catch (error) {
      errors.push(issue('MAIL_VARIABLES_NOT_SERIALIZABLE', '$', error.message));
    }
    if (Buffer.byteLength(serialized || '') > (options.maxBytes || this.maxBytes)) {
      errors.push(issue('MAIL_VARIABLES_TOO_LARGE', '$', `Mail variables exceed ${options.maxBytes || this.maxBytes} bytes.`));
    }

    for (const [path, definition] of contract.entries()) {
      if (errors.length >= this.maxErrors) break;
      const matches = matchValues(output, path);
      if (!matches.length) {
        if (definition.default !== undefined) deepSet(output, path, clone(definition.default));
        else if (definition.required) errors.push(issue('MAIL_VARIABLE_REQUIRED', path, 'Required variable is missing.'));
        continue;
      }

      for (const match of matches) {
        if (errors.length >= this.maxErrors) break;
        const value = match.value;
        if (value == null) {
          if (definition.required && !definition.nullable) errors.push(issue('MAIL_VARIABLE_REQUIRED', match.path, 'Required variable cannot be null.'));
          continue;
        }
        const validation = await validateValue(value, definition, match.path, options);
        errors.push(...validation.errors);
        warnings.push(...validation.warnings);
      }
    }

    const unknownPolicy = options.unknown || this.unknown || contract.unknown;
    if (unknownPolicy !== 'allow') {
      const unknown = unknownPaths(output, contract.definitions);
      for (const path of unknown.slice(0, this.maxErrors - errors.length)) {
        const target = unknownPolicy === 'warning' || unknownPolicy === 'warn' ? warnings : errors;
        target.push(issue('MAIL_VARIABLE_UNKNOWN', path, 'Variable is not declared by the mail contract.'));
      }
    }

    const result = Object.freeze({
      ok: errors.length === 0,
      data: Object.freeze(output),
      errors: Object.freeze(errors.map(Object.freeze)),
      warnings: Object.freeze(warnings.map(Object.freeze)),
      contract,
      bytes: Buffer.byteLength(stableStringify(output, 0)),
    });

    if (!result.ok && options.throw !== false) throw new MailVariableValidationError(result.errors, { details: { warnings: result.warnings } });
    return result;
  }
}

async function validateValue(value, definition, path, options) {
  const errors = [];
  const warnings = [];
  const type = String(definition.type || 'any').toLowerCase();
  if (!matchesType(value, type)) errors.push(issue('MAIL_VARIABLE_TYPE', path, `Expected ${type}; received ${describeType(value)}.`));

  if (definition.enum && !definition.enum.some((candidate) => Object.is(candidate, value))) {
    errors.push(issue('MAIL_VARIABLE_ENUM', path, 'Value is not in the allowed set.', { allowed: clone(definition.enum) }));
  }
  if (definition.min != null) {
    const size = comparableSize(value);
    if (size != null && size < Number(definition.min)) errors.push(issue('MAIL_VARIABLE_MIN', path, `Value is below minimum ${definition.min}.`));
  }
  if (definition.max != null) {
    const size = comparableSize(value);
    if (size != null && size > Number(definition.max)) errors.push(issue('MAIL_VARIABLE_MAX', path, `Value exceeds maximum ${definition.max}.`));
  }
  for (const rule of definition.rules || []) {
    if (rule === 'https' && typeof value === 'string' && !validateUrl(value, { httpsOnly: true })) {
      errors.push(issue('MAIL_VARIABLE_HTTPS', path, 'Expected a secure HTTPS URL.'));
    }
  }
  if (typeof definition.validate === 'function') {
    const custom = await definition.validate(value, { path, options });
    if (custom === false) errors.push(issue('MAIL_VARIABLE_CUSTOM', path, 'Custom variable validation failed.'));
    else if (typeof custom === 'string') errors.push(issue('MAIL_VARIABLE_CUSTOM', path, custom));
    else if (custom && typeof custom === 'object' && custom.ok === false) {
      errors.push(issue(custom.code || 'MAIL_VARIABLE_CUSTOM', path, custom.message || 'Custom variable validation failed.', custom.details));
    }
  }
  return { errors, warnings };
}

function matchesType(value, type) {
  switch (type) {
    case 'any': return true;
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': case 'int': return Number.isSafeInteger(value);
    case 'boolean': case 'bool': return typeof value === 'boolean';
    case 'array': case 'list': return Array.isArray(value);
    case 'object': case 'map': return isPlainObject(value);
    case 'date': case 'datetime': return value instanceof Date || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
    case 'email': return typeof value === 'string' && validateEmail(value);
    case 'url': case 'uri': return typeof value === 'string' && validateUrl(value);
    case 'uuid': return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    case 'scalar': return value == null || ['string', 'number', 'boolean', 'bigint'].includes(typeof value);
    case 'json': case 'serializable': try { stableStringify(value, 0); return true; } catch { return false; }
    default: return true;
  }
}

function describeType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  return typeof value;
}

function comparableSize(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' || Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') return Object.keys(value).length;
  return null;
}

function issue(code, path, message, details = null) { return { code, path, message, details }; }

function patternRegex(pattern) {
  const escaped = String(pattern).split('.').map((part) => part === '*' ? '[^.]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\.');
  return new RegExp(`^${escaped}$`);
}

function matchValues(data, pattern) {
  if (!String(pattern).includes('*')) {
    const value = deepGet(data, pattern, MISSING);
    return value === MISSING ? [] : [{ path: String(pattern), value }];
  }
  const regex = patternRegex(pattern);
  return flatten(data).filter((entry) => regex.test(entry.path));
}

function flatten(value, prefix = '', output = [], depth = 0) {
  if (depth > 64) return output;
  if (prefix) output.push({ path: prefix, value });
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) flatten(value[index], prefix ? `${prefix}.${index}` : String(index), output, depth + 1);
  } else if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) flatten(item, prefix ? `${prefix}.${key}` : key, output, depth + 1);
  }
  return output;
}

function unknownPaths(data, definitions) {
  const patterns = Object.keys(definitions || {});
  const regexes = patterns.map(patternRegex);
  const objectPrefixes = patterns.filter((pattern) => definitions[pattern]?.type === 'object' || pattern.endsWith('.*'));
  return flatten(data)
    .filter((entry) => !entry.value || typeof entry.value !== 'object')
    .map((entry) => entry.path)
    .filter((path) => !regexes.some((regex) => regex.test(path)))
    .filter((path) => !objectPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix.replace(/\.\*$/, '')}.`)));
}

const MISSING = Symbol('mail.variable.missing');

module.exports = MailVariableValidator;
module.exports.MailVariableValidator = MailVariableValidator;
