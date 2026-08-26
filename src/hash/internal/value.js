'use strict';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function cloneValue(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);

  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return Buffer.from(value);

  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneValue(item, seen));
    return out;
  }

  if (!isPlainObject(value)) return value;

  const out = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) out[key] = cloneValue(item, seen);
  }
  return out;
}

export function deepMerge(...sources) {
  const out = Object.create(null);
  for (const source of sources) mergeInto(out, source);
  return out;
}

function mergeInto(target, source) {
  if (!isPlainObject(source)) return target;
  for (const [key, value] of Object.entries(source)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (isPlainObject(value)) {
      const current = isPlainObject(target[key]) ? target[key] : Object.create(null);
      target[key] = mergeInto(current, value);
    } else {
      target[key] = cloneValue(value);
    }
  }
  return target;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function asSafeInteger(value, name, options = {}) {
  const number = typeof value === 'number' ? value : Number(value);
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    const error = new RangeError(`${name} must be a safe integer between ${min} and ${max}`);
    error.code = options.code || 'HASH_INTEGER_OUT_OF_RANGE';
    throw error;
  }
  return number;
}

export function asPositiveInteger(value, name, options = {}) {
  return asSafeInteger(value, name, { ...options, min: options.min ?? 1 });
}

export function normalizeBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function normalizeString(value, fallback = '') {
  if (value == null) return fallback;
  return String(value).trim();
}

export function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  return Buffer.byteLength(String(value), 'utf8');
}

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : fallback;
  }
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  const factor = unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : unit === 's' ? 1_000 : 1;
  const result = Math.round(amount * factor);
  return Number.isSafeInteger(result) && result >= 0 ? result : fallback;
}

export function withTimeout(promise, timeoutMs, errorFactory, options = {}) {
  if (!timeoutMs || timeoutMs <= 0) return promise;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(errorFactory()), timeoutMs);
    if (options.unref !== false) timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function safeJsonClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export { BLOCKED_KEYS };
