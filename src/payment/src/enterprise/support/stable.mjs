'use strict';

import { createHash, randomUUID } from 'node:crypto';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function cloneValue(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof Error) {
    const output = new Error(value.message);
    output.name = value.name;
    output.stack = value.stack;
    seen.set(value, output);
    for (const [key, item] of Object.entries(value)) if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(item, seen);
    return output;
  }
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(cloneValue(item, seen));
    return output;
  }
  if (value instanceof Map) {
    const output = new Map();
    seen.set(value, output);
    for (const [key, item] of value) output.set(cloneValue(key, seen), cloneValue(item, seen));
    return output;
  }
  if (value instanceof Set) {
    const output = new Set();
    seen.set(value, output);
    for (const item of value) output.add(cloneValue(item, seen));
    return output;
  }
  const output = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(item, seen);
  return output;
}

export const clone = cloneValue;

export function deepMerge(base, override) {
  if (override === undefined) return cloneValue(base);
  if (!isPlainObject(base) || !isPlainObject(override)) return cloneValue(override);
  const output = Object.create(null);
  for (const [key, value] of Object.entries(base)) if (!BLOCKED_KEYS.has(key)) output[key] = cloneValue(value);
  for (const [key, value] of Object.entries(override)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = isPlainObject(value) && isPlainObject(output[key]) ? deepMerge(output[key], value) : cloneValue(value);
  }
  return output;
}

export function stableSerialize(value) {
  const stack = new WeakSet();
  const normalize = (input) => {
    if (typeof input === 'bigint') return { $bigint: input.toString() };
    if (input === undefined) return { $undefined: true };
    if (typeof input === 'number' && !Number.isFinite(input)) return { $number: String(input) };
    if (input == null || typeof input !== 'object') return input;
    if (stack.has(input)) throw new TypeError('Cannot stable-serialize circular data.');
    stack.add(input);
    try {
      if (input instanceof Date) return { $date: input.toISOString() };
      if (Buffer.isBuffer(input) || input instanceof Uint8Array) return { $bytes: Buffer.from(input).toString('base64') };
      if (input instanceof Error) return { $error: input.name, code: input.code || null, message: input.message, status: input.status || null };
      if (Array.isArray(input)) return input.map(normalize);
      if (input instanceof Map) return Array.from(input.entries()).map(([key, item]) => [normalize(key), normalize(item)]).sort(([a], [b]) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      if (input instanceof Set) return Array.from(input.values()).map(normalize).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      const output = Object.create(null);
      for (const key of Object.keys(input).sort()) if (!BLOCKED_KEYS.has(key) && input[key] !== undefined) output[key] = normalize(input[key]);
      return output;
    } finally { stack.delete(input); }
  };
  return JSON.stringify(normalize(value));
}

export function sha256(value) {
  const data = typeof value === 'string' || Buffer.isBuffer(value) ? value : stableSerialize(value);
  return createHash('sha256').update(data).digest('hex');
}
export function stableHash(value, algorithm = 'sha256') {
  return createHash(algorithm).update(stableSerialize(value)).digest('hex');
}

export function createId(prefix = 'pay') {
  const id = randomUUID().replaceAll('-', '');
  return prefix ? `${prefix}_${id}` : id;
}

export function nowIso(clock = Date) {
  const timestamp = typeof clock?.now === 'function' ? clock.now() : Date.now();
  return new Date(timestamp).toISOString();
}

export function parseBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function parseInteger(value, fallback, options = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  let result = Math.trunc(number);
  if (options.min != null && result < options.min) result = options.min;
  if (options.max != null && result > options.max) result = options.max;
  return result;
}

export function abortError(message = 'Operation aborted.') {
  const error = new Error(message);
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

export function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason || abortError());
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      if (error) reject(error); else resolve();
    };
    const onAbort = () => finish(signal.reason || abortError());
    const timer = setTimeout(() => finish(), Math.max(0, Number(ms) || 0));
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

export function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(stableSerialize(value)); } catch { return 0; }
}

export function pickDefined(input = {}) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
