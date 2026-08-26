'use strict';

const { PHASES } = require('./constants');
const { getPath, hasPath, isPromiseLike } = require('./support');

function empty(value) {
  return value === undefined || value === null || value === '';
}

function lengthOf(value) {
  if (typeof value === 'string' || Array.isArray(value) || Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return value.length ?? value.byteLength;
  if (value instanceof Map || value instanceof Set) return value.size;
  if (value && typeof value === 'object') return Object.keys(value).length;
  return null;
}

function fileInfo(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return { size: value.byteLength, mime: null, name: null, value };
  }
  if (!value || typeof value !== 'object') return null;
  const payload = value.buffer || value.data || value.contents || null;
  const size = Number.isFinite(Number(value.size))
    ? Number(value.size)
    : (Buffer.isBuffer(payload) || payload instanceof Uint8Array ? payload.byteLength : null);
  const mime = value.mimetype || value.mimeType || value.contentType || (typeof value.type === 'string' ? value.type : null);
  const name = value.originalname || value.filename || value.name || (typeof value.path === 'string' ? value.path.split(/[\\/]/).pop() : null);
  const fileLike = size != null || payload != null || value.stream || value.path || mime || name;
  return fileLike ? { size, mime: mime ? String(mime).toLowerCase() : null, name: name ? String(name) : null, value } : null;
}

function mimeMatches(actual, expected) {
  const value = String(actual || '').toLowerCase();
  const rule = String(expected || '').toLowerCase();
  if (!value || !rule) return false;
  if (rule === '*' || rule === '*/*') return true;
  if (rule.endsWith('/*')) return value.startsWith(rule.slice(0, -1));
  return value === rule;
}

function compare(value, expected, operator) {
  switch (operator) {
    case 'eq': return Object.is(value, expected);
    case 'ne': return !Object.is(value, expected);
    case 'gt': return value > expected;
    case 'gte': return value >= expected;
    case 'lt': return value < expected;
    case 'lte': return value <= expected;
    default: return false;
  }
}

function refPath(arg) {
  if (arg && typeof arg === 'object' && typeof arg.path === 'string') return arg.path;
  if (arg && typeof arg === 'object' && typeof arg.$ref === 'string') return arg.$ref;
  return String(arg || '');
}

function registerDefaultRules(registry, Validator) {
  const add = (name, definition) => {
    if (!registry.has(name)) {
      registry.register(name, { workerSafe: true, ...definition }, { owner: 'rawnode' });
    }
  };

  add('required', {
    phase: PHASES.PRESENCE,
    code: 'REQUIRED',
    message: 'The field {field} is required.',
    bail: true,
    validate(value, _args, runtime) { return runtime.present && !empty(value); },
  });
  add('present', {
    phase: PHASES.PRESENCE,
    code: 'PRESENT',
    message: 'The field {field} must be present.',
    validate(_value, _args, runtime) { return runtime.present; },
  });
  add('filled', {
    phase: PHASES.PRESENCE,
    code: 'FILLED',
    message: 'The field {field} must not be empty when present.',
    validate(value, _args, runtime) { return !runtime.present || !empty(value); },
  });
  add('prohibited', {
    phase: PHASES.PRESENCE,
    code: 'PROHIBITED',
    message: 'The field {field} is prohibited.',
    validate(value, _args, runtime) { return !runtime.present || empty(value); },
  });
  add('requiredIf', {
    phase: PHASES.PRESENCE,
    code: 'REQUIRED_IF',
    message: 'The field {field} is required when {other} has the configured value.',
    validate(value, args, runtime) {
      const [other, expected = true] = args;
      const path = refPath(other);
      return !Object.is(getPath(runtime.data, path), expected) || (runtime.present && !empty(value));
    },
  });
  add('requiredUnless', {
    phase: PHASES.PRESENCE,
    code: 'REQUIRED_UNLESS',
    message: 'The field {field} is required unless {other} has the configured value.',
    validate(value, args, runtime) {
      const [other, expected = true] = args;
      const path = refPath(other);
      return Object.is(getPath(runtime.data, path), expected) || (runtime.present && !empty(value));
    },
  });
  add('requiredWith', {
    phase: PHASES.PRESENCE,
    code: 'REQUIRED_WITH',
    message: 'The field {field} is required with {fields}.',
    validate(value, args, runtime) {
      const needed = args.some((field) => hasPath(runtime.data, refPath(field)) && !empty(getPath(runtime.data, refPath(field))));
      return !needed || (runtime.present && !empty(value));
    },
  });
  add('requiredWithout', {
    phase: PHASES.PRESENCE,
    code: 'REQUIRED_WITHOUT',
    message: 'The field {field} is required when {fields} are absent.',
    validate(value, args, runtime) {
      const needed = args.some((field) => !hasPath(runtime.data, refPath(field)) || empty(getPath(runtime.data, refPath(field))));
      return !needed || (runtime.present && !empty(value));
    },
  });
  add('prohibitedIf', {
    phase: PHASES.PRESENCE,
    code: 'PROHIBITED_IF',
    message: 'The field {field} is prohibited for the current input.',
    validate(value, args, runtime) {
      const [other, expected = true] = args;
      const prohibited = Object.is(getPath(runtime.data, refPath(other)), expected);
      return !prohibited || !runtime.present || empty(value);
    },
  });

  add('minLength', {
    phase: PHASES.CONSTRAINT,
    code: 'MIN_LENGTH',
    message: 'The field {field} must contain at least {min} items or characters.',
    validate(value, args) { const length = lengthOf(value); return length == null || length >= Number(args[0]); },
  });
  add('maxLength', {
    phase: PHASES.CONSTRAINT,
    code: 'MAX_LENGTH',
    message: 'The field {field} must contain at most {max} items or characters.',
    validate(value, args) { const length = lengthOf(value); return length == null || length <= Number(args[0]); },
  });
  add('length', {
    phase: PHASES.CONSTRAINT,
    code: 'LENGTH',
    message: 'The field {field} must contain exactly {size} items or characters.',
    validate(value, args) { const length = lengthOf(value); return length != null && length === Number(args[0]); },
  });
  add('size', {
    phase: PHASES.CONSTRAINT,
    code: 'SIZE',
    message: 'The field {field} must have size {size}.',
    validate(value, args) {
      const expected = Number(args[0]);
      const length = lengthOf(value);
      return length == null ? Number(value) === expected : length === expected;
    },
  });
  add('min', {
    phase: PHASES.CONSTRAINT,
    code: 'MIN_VALUE',
    message: 'The field {field} must be at least {min}.',
    validate(value, args) {
      const minimum = Number(args[0]);
      const length = lengthOf(value);
      return length == null ? typeof value === 'number' && value >= minimum : length >= minimum;
    },
  });
  add('max', {
    phase: PHASES.CONSTRAINT,
    code: 'MAX_VALUE',
    message: 'The field {field} must be at most {max}.',
    validate(value, args) {
      const maximum = Number(args[0]);
      const length = lengthOf(value);
      return length == null ? typeof value === 'number' && value <= maximum : length <= maximum;
    },
  });
  add('regex', {
    phase: PHASES.CONSTRAINT,
    code: 'PATTERN_MISMATCH',
    message: 'The field {field} does not match the required pattern.',
    validate(value, args) {
      const pattern = args[0] instanceof RegExp ? args[0] : new RegExp(String(args[0] || ''), args[1]);
      pattern.lastIndex = 0;
      const result = typeof value === 'string' && pattern.test(value);
      pattern.lastIndex = 0;
      return result;
    },
  });
  add('in', {
    phase: PHASES.CONSTRAINT,
    code: 'NOT_IN_ALLOWED_VALUES',
    message: 'The field {field} is not one of the allowed values.',
    validate(value, args) { return args.some((candidate) => Object.is(candidate, value)); },
  });
  add('notIn', {
    phase: PHASES.CONSTRAINT,
    code: 'IN_DISALLOWED_VALUES',
    message: 'The field {field} contains a disallowed value.',
    validate(value, args) { return !args.some((candidate) => Object.is(candidate, value)); },
  });
  add('distinct', {
    phase: PHASES.CONSTRAINT,
    code: 'NOT_DISTINCT',
    message: 'The field {field} contains duplicate values.',
    validate(value, args) {
      if (!Array.isArray(value)) return false;
      const key = args[0];
      const seen = new Set();
      for (const item of value) {
        const candidate = key == null ? item : getPath(item, key);
        const marker = candidate && typeof candidate === 'object' ? JSON.stringify(candidate) : `${typeof candidate}:${String(candidate)}`;
        if (seen.has(marker)) return false;
        seen.add(marker);
      }
      return true;
    },
  });

  add('startsWith', {
    phase: PHASES.CONSTRAINT, code: 'STARTS_WITH', message: 'The field {field} must start with {expected}.',
    validate(value, args) { return typeof value === 'string' && value.startsWith(String(args[0] ?? '')); },
  });
  add('endsWith', {
    phase: PHASES.CONSTRAINT, code: 'ENDS_WITH', message: 'The field {field} must end with {expected}.',
    validate(value, args) { return typeof value === 'string' && value.endsWith(String(args[0] ?? '')); },
  });
  add('contains', {
    phase: PHASES.CONSTRAINT, code: 'CONTAINS', message: 'The field {field} must contain {expected}.',
    validate(value, args) {
      if (typeof value === 'string') return value.includes(String(args[0] ?? ''));
      if (Array.isArray(value)) return value.some((item) => Object.is(item, args[0]));
      return false;
    },
  });
  add('file', {
    phase: PHASES.CONSTRAINT, code: 'INVALID_FILE', message: 'The field {field} must be a valid file.',
    validate(value) { return fileInfo(value) !== null; },
  });
  add('minBytes', {
    phase: PHASES.CONSTRAINT, code: 'FILE_TOO_SMALL', message: 'The field {field} must be at least {min} bytes.',
    validate(value, args) { const info = fileInfo(value); return Boolean(info && info.size != null && info.size >= Number(args[0])); },
  });
  add('maxBytes', {
    phase: PHASES.CONSTRAINT, code: 'FILE_TOO_LARGE', status: 413, message: 'The field {field} must not exceed {max} bytes.',
    validate(value, args) { const info = fileInfo(value); return Boolean(info && info.size != null && info.size <= Number(args[0])); },
  });
  add('mime', {
    phase: PHASES.CONSTRAINT, code: 'INVALID_MIME_TYPE', message: 'The field {field} has an unsupported MIME type.',
    validate(value, args) { const info = fileInfo(value); return Boolean(info?.mime && args.some((type) => mimeMatches(info.mime, type))); },
  });
  add('extension', {
    phase: PHASES.CONSTRAINT, code: 'INVALID_FILE_EXTENSION', message: 'The field {field} has an unsupported file extension.',
    validate(value, args) {
      const info = fileInfo(value);
      if (!info?.name) return false;
      const index = info.name.lastIndexOf('.');
      const extension = index === -1 ? '' : info.name.slice(index + 1).toLowerCase();
      return args.some((candidate) => String(candidate).replace(/^\./, '').toLowerCase() === extension);
    },
  });

  for (const [name, operator, code] of [
    ['same', 'eq', 'SAME'], ['different', 'ne', 'DIFFERENT'],
    ['gtField', 'gt', 'GT_FIELD'], ['gteField', 'gte', 'GTE_FIELD'],
    ['ltField', 'lt', 'LT_FIELD'], ['lteField', 'lte', 'LTE_FIELD'],
  ]) {
    add(name, {
      phase: PHASES.RELATIONAL,
      code,
      message: `The field {field} failed the ${name} comparison with {other}.`,
      validate(value, args, runtime) { return compare(value, getPath(runtime.data, refPath(args[0])), operator); },
    });
  }
  add('confirmed', {
    phase: PHASES.RELATIONAL,
    code: 'CONFIRMED',
    message: 'The field {field} confirmation does not match.',
    validate(value, args, runtime) {
      const other = args[0] || `${runtime.field}_confirmation`;
      return Object.is(value, getPath(runtime.data, other));
    },
  });

  add('custom', {
    phase: PHASES.CONSTRAINT,
    workerSafe: false,
    code: 'CUSTOM_ERROR',
    message: 'The field {field} is invalid.',
    validate(value, args, runtime) {
      const callback = args[0];
      if (typeof callback !== 'function') return false;
      return callback(value, runtime.data, runtime.context, runtime);
    },
  });
  add('compliance', {
    phase: PHASES.CONSTRAINT,
    workerSafe: false,
    code: 'COMPLIANCE_ERROR',
    message: 'The field {field} does not meet compliance requirements.',
    validate(value, args, runtime) {
      const callback = args[0];
      if (typeof callback !== 'function') return false;
      return callback(value, runtime.data, runtime.context, runtime);
    },
  });

  add('unique', {
    phase: PHASES.ASYNC,
    workerSafe: false,
    async: true,
    code: 'NOT_UNIQUE',
    message: 'The field {field} has already been taken.',
    async validate(value, args, runtime) {
      const [collection, column = runtime.field, options = {}] = args;
      const adapter = runtime.context.adapter('database') || runtime.context.adapter('db');
      if (!adapter || typeof adapter.unique !== 'function') throw new Error('The unique rule requires a database validation adapter.');
      return adapter.unique({ collection, column, value, options, context: runtime.context, data: runtime.data, field: runtime.field });
    },
  });
  add('exists', {
    phase: PHASES.ASYNC,
    workerSafe: false,
    async: true,
    code: 'DOES_NOT_EXIST',
    message: 'The selected {field} does not exist.',
    async validate(value, args, runtime) {
      const [collection, column = runtime.field, options = {}] = args;
      const adapter = runtime.context.adapter('database') || runtime.context.adapter('db');
      if (!adapter || typeof adapter.exists !== 'function') throw new Error('The exists rule requires a database validation adapter.');
      return adapter.exists({ collection, column, value, options, context: runtime.context, data: runtime.data, field: runtime.field });
    },
  });

  const transforms = {
    trim: (value) => typeof value === 'string' ? value.trim() : value,
    lowercase: (value) => typeof value === 'string' ? value.toLowerCase() : value,
    uppercase: (value) => typeof value === 'string' ? value.toUpperCase() : value,
    normalizeEmail: (value, args) => {
      if (typeof value !== 'string') return value;
      const at = value.lastIndexOf('@');
      if (at <= 0) return value;
      const options = args[0] && typeof args[0] === 'object' ? args[0] : {};
      const local = options.lowercaseLocal === false ? value.slice(0, at) : value.slice(0, at).toLowerCase();
      return `${local}@${value.slice(at + 1).toLowerCase()}`;
    },
    toInt: (value, args) => Number.parseInt(value, Number(args[0] || 10)),
    toFloat: (value) => Number.parseFloat(value),
    toBoolean: (value, args) => {
      if (typeof value === 'boolean') return value;
      const strict = args[0] === true || args[0]?.strict === true;
      const text = String(value).trim().toLowerCase();
      if (['1', 'true', 'yes', 'on'].includes(text)) return true;
      if (['0', 'false', 'no', 'off'].includes(text)) return false;
      return strict ? value : Boolean(value);
    },
    toDate: (value) => value instanceof Date ? value : new Date(value),
    transform: (value, args, runtime) => typeof args[0] === 'function' ? args[0](value, runtime.data, runtime.context, runtime) : value,
  };
  const normalizerNames = new Set([
    'trim', 'lowercase', 'uppercase', 'normalizeEmail', 'toBoolean', 'toDate', 'toFloat', 'toInt',
  ]);
  for (const [name, transform] of Object.entries(transforms)) {
    const normalizer = normalizerNames.has(name);
    add(name, {
      phase: normalizer ? PHASES.NORMALIZE : PHASES.TRANSFORM,
      kind: normalizer ? 'normalizer' : 'transformer',
      code: normalizer ? 'NORMALIZATION_FAILED' : 'TRANSFORM_FAILED',
      message: normalizer
        ? 'The field {field} could not be normalized.'
        : 'The field {field} could not be transformed.',
      transform,
      validate: () => true,
    });
  }

  const normalizeMethodNames = new Set(['trim', 'ltrim', 'rtrim', 'normalizeEmail', 'toBoolean', 'toDate', 'toFloat', 'toInt']);
  const transformMethodNames = new Set(['escape', 'unescape', 'stripLow', 'whitelist', 'blacklist']);
  const methodAliases = Object.freeze({
    isUrl: ['isURL'],
    isUuid: ['isUUID'],
  });
  for (const name of Object.getOwnPropertyNames(Validator)) {
    if ([
      'length', 'name', 'prototype',
      'isEmpty', 'required', 'type', 'minLength', 'maxLength', 'min', 'max', 'regex',
      // Framework helpers are static methods on Validator but are not validation rules.
      'manager', 'compile', 'create',
    ].includes(name)) continue;
    const fn = Validator[name];
    if (typeof fn !== 'function' || registry.has(name)) continue;
    if (normalizeMethodNames.has(name) || transformMethodNames.has(name)) {
      const normalizer = normalizeMethodNames.has(name);
      add(name, {
        phase: normalizer ? PHASES.NORMALIZE : PHASES.TRANSFORM,
        kind: normalizer ? 'normalizer' : 'transformer',
        workerSafe: true,
        code: normalizer ? 'NORMALIZATION_FAILED' : 'TRANSFORM_FAILED',
        message: normalizer
          ? 'The field {field} could not be normalized.'
          : 'The field {field} could not be transformed.',
        transform(value, args) { return fn(value, ...args); },
        validate: () => true,
      });
      continue;
    }
    add(name, {
      aliases: methodAliases[name] || [],
      phase: PHASES.CONSTRAINT,
      workerSafe: true,
      code: name === 'isEmail' ? 'INVALID_EMAIL' : `INVALID_${name.replace(/^is/, '').replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`,
      message: name === 'isEmail' ? 'The field {field} must be a valid email address.' : `The field {field} failed the ${name} rule.`,
      validate(value, args) {
        try {
          const result = fn(value, ...args);
          return isPromiseLike(result) ? result : result === true;
        } catch {
          return false;
        }
      },
    });
  }

  return registry;
}

module.exports = { registerDefaultRules, empty, lengthOf, refPath, fileInfo, mimeMatches };


