'use strict';

import { ConfigValidationError } from '../errors/ConfigError.js';
import { DANGEROUS_KEYS, isPlainObject, safeClone } from '../internal/primitives.js';

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE_VALUES = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (value instanceof RegExp) return 'regex';
  if (value instanceof URL) return 'url';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function normalizeType(type) {
  const raw = String(type || 'any').toLowerCase();
  const aliases = {
    int: 'integer', float: 'number', bool: 'boolean', regex: 'regexp', durationms: 'duration', byte: 'bytes',
  };
  return aliases[raw] || raw;
}

function parseDuration(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return value;
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)?$/i);
  if (!match) return value;
  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  const multiplier = unit === 'ms' ? 1
    : ['s', 'sec', 'secs', 'second', 'seconds'].includes(unit) ? 1000
      : ['m', 'min', 'mins', 'minute', 'minutes'].includes(unit) ? 60_000
        : ['h', 'hr', 'hrs', 'hour', 'hours'].includes(unit) ? 3_600_000
          : ['d', 'day', 'days'].includes(unit) ? 86_400_000
            : 604_800_000;
  return Math.trunc(amount * multiplier);
}

function parseBytes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return value;
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)?$/i);
  if (!match) return value;
  const amount = Number(match[1]);
  const unit = (match[2] || 'b').toLowerCase();
  const powers = { b: 0, kb: 1, kib: 1, mb: 2, mib: 2, gb: 3, gib: 3, tb: 4, tib: 4 };
  return Math.trunc(amount * (1024 ** powers[unit]));
}

function coerce(value, rule) {
  if (value === undefined || value === null || rule.coerce === false) return value;
  const type = normalizeType(rule.type);
  switch (type) {
    case 'string': return typeof value === 'string' ? value : String(value);
    case 'integer': {
      if (Number.isInteger(value)) return value;
      if (typeof value === 'string' && /^[-+]?\d+$/.test(value.trim())) return Number.parseInt(value, 10);
      return value;
    }
    case 'number': {
      if (typeof value === 'number') return value;
      if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
      return value;
    }
    case 'boolean': {
      if (typeof value === 'boolean') return value;
      const normalized = String(value).trim().toLowerCase();
      if (TRUE_VALUES.has(normalized)) return true;
      if (FALSE_VALUES.has(normalized)) return false;
      return value;
    }
    case 'array': {
      if (Array.isArray(value)) return value;
      if (typeof value === 'string' && rule.csv === true) return value.split(',').map((entry) => entry.trim()).filter(Boolean);
      return rule.wrap === true ? [value] : value;
    }
    case 'json': {
      if (typeof value !== 'string') return value;
      try { return JSON.parse(value); } catch { return value; }
    }
    case 'regexp': {
      if (value instanceof RegExp || typeof value !== 'string') return value;
      const matched = value.match(/^\/(.*)\/([dgimsuvy]*)$/);
      try { return matched ? new RegExp(matched[1], matched[2]) : new RegExp(value); } catch { return value; }
    }
    case 'url': {
      if (value instanceof URL || typeof value !== 'string') return value;
      try { return new URL(value); } catch { return value; }
    }
    case 'date': {
      if (value instanceof Date) return value;
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? value : parsed;
    }
    case 'duration': return parseDuration(value);
    case 'bytes': return parseBytes(value);
    case 'port': {
      const parsed = coerce(value, { type: 'integer', coerce: true });
      return Number.isInteger(parsed) ? parsed : value;
    }
    default: return value;
  }
}

function validType(value, rule) {
  const type = normalizeType(rule.type);
  if (!rule.type || type === 'any') return true;
  if (Array.isArray(rule.type)) return rule.type.some((entry) => validType(value, { ...rule, type: entry }));
  switch (type) {
    case 'null': return value === null;
    case 'string': return typeof value === 'string';
    case 'integer': return Number.isInteger(value);
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'array': return Array.isArray(value);
    case 'object': return isPlainObject(value);
    case 'regexp': return value instanceof RegExp;
    case 'url': return value instanceof URL;
    case 'date': return value instanceof Date && !Number.isNaN(value.getTime());
    case 'duration': case 'bytes': return typeof value === 'number' && Number.isFinite(value);
    case 'port': return Number.isInteger(value) && value >= 0 && value <= 65_535;
    case 'json': return true;
    default: return true;
  }
}

function normalizeRule(input = {}) {
  if (typeof input === 'string') return Object.freeze({ type: normalizeType(input) });
  if (Array.isArray(input)) return Object.freeze({ type: 'array', items: normalizeRule(input[0] || {}) });
  if (!isPlainObject(input)) return Object.freeze({ type: 'any' });
  const rule = { ...input };
  if (rule.type) rule.type = Array.isArray(rule.type) ? rule.type.map(normalizeType) : normalizeType(rule.type);
  if (rule.properties || rule.shape) {
    const properties = rule.properties || rule.shape;
    rule.properties = Object.fromEntries(Object.entries(properties).filter(([key]) => !DANGEROUS_KEYS.has(key)).map(([key, child]) => [key, normalizeRule(child)]));
  }
  if (rule.items) rule.items = normalizeRule(rule.items);
  if (rule.required === undefined && Array.isArray(input.required)) rule.requiredKeys = input.required.slice();
  if (Array.isArray(input.required)) rule.requiredKeys = input.required.slice();
  rule.unknownKeys = rule.unknownKeys || rule.additionalProperties === false ? (rule.unknownKeys || 'reject') : rule.unknownKeys;
  return Object.freeze(rule);
}

function addError(state, path, code, message, details = {}) {
  if (state.errors.length >= state.limits.maxErrors) return;
  state.errors.push({ path: path || '$', code, message, ...details });
}

function addWarning(state, path, code, message, details = {}) {
  if (state.warnings.length >= state.limits.maxWarnings) return;
  state.warnings.push({ path: path || '$', code, message, ...details });
}

function checkConstraints(value, rule, path, state) {
  if (Array.isArray(rule.enum) && !rule.enum.some((item) => Object.is(item, value))) addError(state, path, 'enum', `must be one of ${rule.enum.map(String).join(', ')}`);
  if (rule.const !== undefined && !Object.is(rule.const, value)) addError(state, path, 'const', `must equal ${String(rule.const)}`);
  if (typeof value === 'number') {
    const minimum = rule.minimum ?? rule.min;
    const maximum = rule.maximum ?? rule.max;
    if (minimum !== undefined && value < minimum) addError(state, path, 'minimum', `must be >= ${minimum}`);
    if (maximum !== undefined && value > maximum) addError(state, path, 'maximum', `must be <= ${maximum}`);
    if (rule.exclusiveMinimum !== undefined && value <= rule.exclusiveMinimum) addError(state, path, 'exclusiveMinimum', `must be > ${rule.exclusiveMinimum}`);
    if (rule.exclusiveMaximum !== undefined && value >= rule.exclusiveMaximum) addError(state, path, 'exclusiveMaximum', `must be < ${rule.exclusiveMaximum}`);
    if (rule.multipleOf !== undefined && value % rule.multipleOf !== 0) addError(state, path, 'multipleOf', `must be a multiple of ${rule.multipleOf}`);
  }
  if (typeof value === 'string') {
    const bytes = Buffer.byteLength(value);
    if (rule.minLength !== undefined && value.length < rule.minLength) addError(state, path, 'minLength', `must contain at least ${rule.minLength} characters`);
    if (rule.maxLength !== undefined && value.length > rule.maxLength) addError(state, path, 'maxLength', `must contain at most ${rule.maxLength} characters`);
    if (rule.maxBytes !== undefined && bytes > rule.maxBytes) addError(state, path, 'maxBytes', `must be at most ${rule.maxBytes} bytes`);
    if (rule.pattern !== undefined) {
      try {
        const pattern = rule.pattern instanceof RegExp ? rule.pattern : new RegExp(rule.pattern, rule.patternFlags || '');
        if (!pattern.test(value)) addError(state, path, 'pattern', 'does not match the required pattern');
      } catch (error) { addError(state, path, 'schemaPattern', `contains an invalid schema pattern: ${error.message}`); }
    }
  }
  if (Array.isArray(value)) {
    if (rule.minItems !== undefined && value.length < rule.minItems) addError(state, path, 'minItems', `must contain at least ${rule.minItems} items`);
    if (rule.maxItems !== undefined && value.length > rule.maxItems) addError(state, path, 'maxItems', `must contain at most ${rule.maxItems} items`);
    if (rule.uniqueItems === true) {
      const seen = new Set();
      for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.has(key)) { addError(state, path, 'uniqueItems', 'must contain unique items'); break; }
        seen.add(key);
      }
    }
  }
}

function visitSync(value, rule, path, state, depth) {
  state.work += 1;
  if (state.work > state.limits.maxWork) { addError(state, path, 'workLimit', 'schema work limit exceeded'); return value; }
  if (depth > state.limits.maxDepth) { addError(state, path, 'depth', 'maximum schema depth exceeded'); return value; }

  if (value === undefined && rule.default !== undefined) value = typeof rule.default === 'function' ? rule.default({ path, context: state.context }) : safeClone(rule.default);
  if (value === undefined) {
    if (rule.required === true) addError(state, path, 'required', 'is required');
    return value;
  }
  if (value === null && rule.nullable === true) return null;

  const normalized = coerce(value, rule);
  if (!validType(normalized, rule)) {
    addError(state, path, 'type', `expected ${Array.isArray(rule.type) ? rule.type.join('|') : normalizeType(rule.type)}, got ${typeName(normalized)}`);
    return normalized;
  }

  if (rule.sensitive === true || rule.secret === true) state.sensitivePaths.add(path);
  if (rule.mutable === true) state.mutablePaths.add(path);
  if (rule.deprecated) addWarning(state, path, 'deprecated', typeof rule.deprecated === 'string' ? rule.deprecated : 'configuration key is deprecated');

  let output = normalized;
  if (isPlainObject(normalized) && rule.properties) {
    output = Object.create(null);
    const required = new Set(rule.requiredKeys || []);
    for (const [key, childRule] of Object.entries(rule.properties)) {
      const childPath = path ? `${path}.${key}` : key;
      const effective = required.has(key) && childRule.required !== true ? { ...childRule, required: true } : childRule;
      const child = visitSync(normalized[key], effective, childPath, state, depth + 1);
      if (child !== undefined || childRule.preserveUndefined === true) output[key] = child;
    }
    const unknownMode = rule.unknownKeys || state.unknownKeys;
    for (const key of Object.keys(normalized)) {
      if (DANGEROUS_KEYS.has(key) || Object.prototype.hasOwnProperty.call(rule.properties, key)) continue;
      const childPath = path ? `${path}.${key}` : key;
      if (unknownMode === 'reject') addError(state, childPath, 'unknown', 'is not declared by the schema');
      else if (unknownMode === 'warn') { addWarning(state, childPath, 'unknown', 'is not declared by the schema'); output[key] = safeClone(normalized[key]); }
      else if (unknownMode === 'strip') addWarning(state, childPath, 'stripped', 'was removed because it is not declared by the schema');
      else output[key] = safeClone(normalized[key]);
    }
  } else if (Array.isArray(normalized) && rule.items) {
    output = normalized.map((entry, index) => visitSync(entry, rule.items, `${path}[${index}]`, state, depth + 1));
  }

  checkConstraints(output, rule, path, state);
  if (typeof rule.transform === 'function') {
    try { output = rule.transform(output, { path, root: state.root, context: state.context }); }
    catch (error) { addError(state, path, 'transform', error.message || 'transform failed'); }
  }
  if (typeof rule.validate === 'function') {
    try {
      const result = rule.validate(output, { path, root: state.root, context: state.context });
      if (result && typeof result.then === 'function') state.asyncRules.push({ rule, value: output, path });
      else if (result === false) addError(state, path, 'custom', rule.message || 'custom validation failed');
      else if (typeof result === 'string') addError(state, path, 'custom', result);
      else if (isPlainObject(result) && result.ok === false) addError(state, path, result.code || 'custom', result.message || 'custom validation failed', result.details || {});
    } catch (error) { addError(state, path, 'custom', error.message || 'custom validation failed'); }
  }
  if (typeof rule.validateAsync === 'function' || typeof rule.asyncValidate === 'function') state.asyncRules.push({ rule, value: output, path, explicit: true });
  return output;
}

async function runAsyncRules(state) {
  if (!state.asyncRules.length) return;
  const concurrency = Math.max(1, Math.min(state.limits.maxAsyncConcurrency, state.asyncRules.length));
  let cursor = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (cursor < state.asyncRules.length) {
      const entry = state.asyncRules[cursor++];
      const fn = entry.rule.validateAsync || entry.rule.asyncValidate || entry.rule.validate;
      if (typeof fn !== 'function') continue;
      try {
        const result = await fn(entry.value, { path: entry.path, root: state.root, context: state.context });
        if (result === false) addError(state, entry.path, 'customAsync', entry.rule.message || 'asynchronous validation failed');
        else if (typeof result === 'string') addError(state, entry.path, 'customAsync', result);
        else if (isPlainObject(result) && result.ok === false) addError(state, entry.path, result.code || 'customAsync', result.message || 'asynchronous validation failed', result.details || {});
      } catch (error) { addError(state, entry.path, 'customAsync', error.message || 'asynchronous validation failed'); }
    }
  }));
}

function stateFor(value, options = {}) {
  return {
    root: value,
    context: options.context || {},
    errors: [],
    warnings: [],
    asyncRules: [],
    sensitivePaths: new Set(),
    mutablePaths: new Set(),
    unknownKeys: options.unknownKeys || 'preserve',
    work: 0,
    limits: {
      maxDepth: Math.max(1, Number(options.maxDepth || 64)),
      maxWork: Math.max(1, Number(options.maxWork || 1_000_000)),
      maxErrors: Math.max(1, Number(options.maxErrors || 256)),
      maxWarnings: Math.max(1, Number(options.maxWarnings || 256)),
      maxAsyncConcurrency: Math.max(1, Number(options.maxAsyncConcurrency || 16)),
    },
  };
}

export class CompiledSchema {
  constructor(schema, options = {}) {
    this.schema = normalizeRule(schema);
    this.options = Object.freeze({ ...options });
    Object.freeze(this);
  }

  validateSync(value, options = {}) {
    const state = stateFor(value, { ...this.options, ...options });
    const normalized = visitSync(value, this.schema, options.path || '', state, 0);
    if (state.asyncRules.length && options.rejectAsync === true) addError(state, options.path || '', 'asyncRule', 'schema contains asynchronous validators; use validate()');
    const result = Object.freeze({
      ok: state.errors.length === 0,
      normalized,
      errors: Object.freeze(state.errors.map(Object.freeze)),
      warnings: Object.freeze(state.warnings.map(Object.freeze)),
      sensitivePaths: Object.freeze(Array.from(state.sensitivePaths)),
      mutablePaths: Object.freeze(Array.from(state.mutablePaths)),
      work: state.work,
      pendingAsyncRules: state.asyncRules.length,
    });
    if (!result.ok && options.throw === true) throw new ConfigValidationError(undefined, { errors: result.errors });
    return result;
  }

  async validate(value, options = {}) {
    const state = stateFor(value, { ...this.options, ...options });
    const normalized = visitSync(value, this.schema, options.path || '', state, 0);
    await runAsyncRules(state);
    const result = Object.freeze({
      ok: state.errors.length === 0,
      normalized,
      errors: Object.freeze(state.errors.map(Object.freeze)),
      warnings: Object.freeze(state.warnings.map(Object.freeze)),
      sensitivePaths: Object.freeze(Array.from(state.sensitivePaths)),
      mutablePaths: Object.freeze(Array.from(state.mutablePaths)),
      work: state.work,
      pendingAsyncRules: 0,
    });
    if (!result.ok && options.throw === true) throw new ConfigValidationError(undefined, { errors: result.errors });
    return result;
  }
}

export class SchemaCompiler {
  constructor(options = {}) { this.options = Object.freeze({ ...options }); }
  compile(schema, options = {}) { return new CompiledSchema(schema, { ...this.options, ...options }); }
}

export function compileSchema(schema, options = {}) { return new SchemaCompiler(options).compile(schema); }

/**
 * Returns true when a schema contains executable validators, transforms,
 * function defaults, or any other function value. Function-bearing schemas
 * stay on the main thread because structured cloning cannot preserve code.
 */
export function schemaContainsFunctions(value, seen = new WeakSet()) {
  if (typeof value === 'function') return true;
  if (value === null || typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.some((entry) => schemaContainsFunctions(entry, seen));
  for (const key of Object.keys(value)) {
    if (schemaContainsFunctions(value[key], seen)) return true;
  }
  return false;
}

/**
 * Compatibility-friendly one-shot validation entry point used by the classic
 * ConfigService and worker pool. The result shape intentionally matches the
 * historical schema validator while adding normalized values, warnings,
 * sensitive paths, and mutable paths.
 */
export function validateSchemaSnapshot(snapshot, schema, options = {}) {
  const compiled = schema instanceof CompiledSchema
    ? schema
    : compileSchema(schema, {
        unknownKeys: options.unknownKeys || 'preserve',
        maxDepth: options.maxDepth,
        maxWork: options.maxWork,
        maxErrors: options.maxErrors,
        maxWarnings: options.maxWarnings,
        maxAsyncConcurrency: options.maxAsyncConcurrency,
      });

  const result = compiled.validateSync(snapshot, {
    ...options,
    rejectAsync: options.rejectAsync !== false,
    throw: false,
  });

  return {
    ok: result.ok,
    normalized: result.normalized,
    errors: Array.from(result.errors || []),
    warnings: Array.from(result.warnings || []),
    sensitivePaths: Array.from(result.sensitivePaths || []),
    mutablePaths: Array.from(result.mutablePaths || []),
    work: result.work || 0,
    pendingAsyncRules: result.pendingAsyncRules || 0,
  };
}

export default SchemaCompiler;
