'use strict';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const BLOCKED_KEYS = Object.freeze(new Set(['__proto__', 'prototype', 'constructor']));
export const TRUE_VALUES = Object.freeze(new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']));
export const FALSE_VALUES = Object.freeze(new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']));

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
export function asArray(value) { return value == null ? [] : Array.isArray(value) ? value : [value]; }
export function uniqueStrings(value) { return Object.freeze([...new Set(asArray(value).map((entry) => String(entry).trim()).filter(Boolean))]); }
export function parseBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  return fallback;
}
export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}
export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}
export function cloneSafe(value, options = {}, state = null) {
  const settings = state?.settings || {
    maxDepth: boundedInteger(options.maxDepth, 32, 1, 256),
    maxKeys: boundedInteger(options.maxKeys, 100_000, 1, 10_000_000),
    blocked: new Set(options.blockedKeys || BLOCKED_KEYS),
    cycle: options.cycle || 'throw',
  };
  const current = state || {
    settings,
    depth: 0,
    budget: { keys: 0 },
    seen: new WeakMap(),
  };
  if (value == null || typeof value !== 'object') return value;
  if (current.depth >= settings.maxDepth) throw Object.assign(new RangeError(`Clone depth exceeds ${settings.maxDepth}.`), { code: 'HELPER_DEPTH_LIMIT' });
  if (current.seen.has(value)) {
    if (settings.cycle === 'preserve') return current.seen.get(value);
    if (settings.cycle === 'null') return null;
    throw Object.assign(new TypeError('Cyclic value is not allowed.'), { code: 'HELPER_CYCLE_DETECTED' });
  }
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof URL) return new URL(value.href);
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (ArrayBuffer.isView(value)) return new value.constructor(value);
  const output = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  current.seen.set(value, output);
  const next = { ...current, depth: current.depth + 1 };
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === 'string' && settings.blocked.has(key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !('value' in descriptor)) continue;
    current.budget.keys++;
    if (current.budget.keys > settings.maxKeys) throw Object.assign(new RangeError(`Clone keys exceed ${settings.maxKeys}.`), { code: 'HELPER_KEY_LIMIT' });
    output[key] = cloneSafe(descriptor.value, options, next);
  }
  return output;
}
export function stableValue(value, options = {}, state = null) {
  const current = state || {
    seen: new WeakSet(),
    depth: 0,
    budget: { keys: 0 },
  };
  const maxDepth = boundedInteger(options.maxDepth, 32, 1, 256);
  const maxKeys = boundedInteger(options.maxKeys, 100_000, 1, 10_000_000);
  if (value == null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.description ? `Symbol(${value.description})` : 'Symbol()';
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString('base64url') };
  if (value instanceof Date) return value.toISOString();
  if (value instanceof URL) return value.href;
  if (typeof value !== 'object') return String(value);
  if (current.depth >= maxDepth) return '[depth-limit]';
  if (current.seen.has(value)) return '[circular]';
  current.seen.add(value);
  const next = { ...current, depth: current.depth + 1 };
  if (Array.isArray(value)) {
    const output = value.map((entry) => stableValue(entry, options, next));
    current.seen.delete(value);
    return output;
  }
  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (BLOCKED_KEYS.has(key)) continue;
    current.budget.keys++;
    if (current.budget.keys > maxKeys) throw Object.assign(new RangeError(`Stable serialization keys exceed ${maxKeys}.`), { code: 'HELPER_KEY_LIMIT' });
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    const child = descriptor && 'value' in descriptor ? descriptor.value : '[accessor]';
    output[key] = stableValue(child, options, next);
  }
  current.seen.delete(value);
  return output;
}
export function stableStringify(value, space = 0, options = {}) { return JSON.stringify(stableValue(value, options), null, space); }
export function digest(value, algorithm = 'sha256') { return createHash(algorithm).update(typeof value === 'string' ? value : stableStringify(value)).digest('hex'); }
export function randomId(prefix = 'helper') { return `${prefix}-${randomBytes(12).toString('base64url')}`; }
export function safeEqual(left, right) {
  const a = Buffer.isBuffer(left) ? left : Buffer.from(String(left ?? ''));
  const b = Buffer.isBuffer(right) ? right : Buffer.from(String(right ?? ''));
  return a.length === b.length && timingSafeEqual(a, b);
}
export function safeResolve(app, key, fallback = null) {
  try { const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key); return value === undefined ? fallback : value; }
  catch { return fallback; }
}
export function safeBound(app, key) {
  try { return app?.bound?.(key) === true || app?.has?.(key) === true || app?.container?.bound?.(key) === true || app?.container?.has?.(key) === true; }
  catch { return false; }
}
export function estimateBytes(value) {
  if (value == null) return 4;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(stableStringify(value)); } catch { return Number.MAX_SAFE_INTEGER; }
}
export function toErrorRecord(error) { return Object.freeze({ name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), retryable: error?.retryable === true }); }
