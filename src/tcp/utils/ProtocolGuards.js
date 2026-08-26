'use strict';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Allocation-light event-name validation. Event names are ASCII by default so
 * routing, metrics, ACL matching, and cross-process envelopes stay canonical.
 */
export function validateEventName(name, opts = {}) {
  if (typeof name !== 'string') return { ok: false, reason: 'EVENT_NOT_STRING' };
  const maxLen = Number.isFinite(opts.maxEventNameLength) ? Math.max(1, opts.maxEventNameLength) : 128;
  if (name.length === 0 || name.length > maxLen) return { ok: false, reason: 'EVENT_LENGTH' };
  const reservedPrefixes = Array.isArray(opts.reservedEventPrefixes) ? opts.reservedEventPrefixes : [];
  for (const prefix of reservedPrefixes) if (prefix && name.startsWith(prefix)) return { ok: false, reason: 'EVENT_RESERVED_PREFIX' };
  const reservedEvents = opts.reservedEvents;
  if (reservedEvents?.has?.(name) || Array.isArray(reservedEvents) && reservedEvents.includes(name)) return { ok: false, reason: 'EVENT_RESERVED_NAME' };

  for (let index = 0; index < name.length; index++) {
    const code = name.charCodeAt(index);
    if (code <= 0x20 || code >= 0x7f) return { ok: false, reason: 'EVENT_NON_ASCII_OR_SPACE' };
    const alphanumeric = code >= 0x41 && code <= 0x5a || code >= 0x61 && code <= 0x7a || code >= 0x30 && code <= 0x39;
    const punctuation = code === 0x5f || code === 0x2d || code === 0x2e || code === 0x3a || code === 0x2f || code === 0x40;
    if (!alphanumeric && !punctuation) return { ok: false, reason: 'EVENT_BAD_CHAR' };
  }
  if (typeof opts.allowEvent === 'function') {
    try { if (!opts.allowEvent(name)) return { ok: false, reason: 'EVENT_DENIED' }; }
    catch { return { ok: false, reason: 'EVENT_DENIED' }; }
  }
  return { ok: true, reason: null };
}

/**
 * Compile RawNode's compact schema syntax into a bounded validator.
 * Existing shape/function/string/array schemas remain fully compatible.
 */
export function compileSchema(schema, options = {}) {
  if (!schema) return null;
  const limits = {
    maxDepth: Math.max(1, Number(options.maxDepth) || 32),
    maxSchemaKeys: Math.max(1, Number(options.maxSchemaKeys) || 10_000),
    maxArrayItems: Math.max(1, Number(options.maxArrayItems) || 100_000),
    allowUnknownKeys: options.allowUnknownKeys !== false,
  };
  const budget = { keys: 0 };
  return compileNode(schema, limits, budget, 0);
}

function compileNode(schema, limits, budget, depth) {
  if (depth > limits.maxDepth) throw new RangeError(`TCP schema depth exceeds ${limits.maxDepth}`);
  if (typeof schema === 'function') return schema;
  if (Array.isArray(schema)) {
    const item = compileNode(schema[0] ?? 'any', limits, budget, depth + 1) || (() => true);
    return (value) => {
      if (!Array.isArray(value) || value.length > limits.maxArrayItems) return false;
      for (let index = 0; index < value.length; index++) if (!item(value[index])) return false;
      return true;
    };
  }
  if (typeof schema === 'string') {
    const optional = schema.endsWith('?');
    const type = optional ? schema.slice(0, -1) : schema;
    return (value) => {
      if (value == null) return optional;
      if (type === 'any') return true;
      if (type === 'array') return Array.isArray(value) && value.length <= limits.maxArrayItems;
      if (type === 'object') return isPlainObject(value);
      if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
      if (type === 'integer') return Number.isInteger(value);
      if (type === 'buffer') return Buffer.isBuffer(value) || value instanceof Uint8Array;
      if (type === 'null') return value === null;
      return typeof value === type;
    };
  }
  if (isPlainObject(schema)) {
    const keys = Object.keys(schema);
    budget.keys += keys.length;
    if (budget.keys > limits.maxSchemaKeys) throw new RangeError(`TCP schema key count exceeds ${limits.maxSchemaKeys}`);
    for (const key of keys) if (BLOCKED_KEYS.has(key)) throw new TypeError(`Blocked TCP schema key: ${key}`);
    const compiled = Object.create(null);
    for (const key of keys) compiled[key] = compileNode(schema[key], limits, budget, depth + 1) || (() => true);
    return (value) => {
      if (!isPlainObject(value)) return false;
      if (!limits.allowUnknownKeys) {
        const valueKeys = Object.keys(value);
        if (valueKeys.length !== keys.length) return false;
        for (const key of valueKeys) if (!Object.hasOwn(compiled, key)) return false;
      }
      for (const key of keys) if (!compiled[key](value[key])) return false;
      return true;
    };
  }
  return null;
}
