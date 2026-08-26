'use strict';

import { createId, deepFreeze, isPlainObject, safeJson } from './core/support.js';
export * from './core/support.js';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);
const SENSITIVE = /password|passwd|secret|token|cookie|authorization|credential|private|pepper/i;

export const id = createId;
export const nowMs = () => (globalThis.performance?.now?.() ?? Date.now());
export const byteLength = (value) => Buffer.byteLength(String(value ?? ''));
export const uniqueStrings = (value) => [...new Set((Array.isArray(value) ? value : value == null ? [] : [value]).flat(Infinity).map((entry) => String(entry ?? '').trim()).filter(Boolean))];

export function configGet(config, path, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try { const value = config.get(path); return value === undefined ? fallback : value; }
    catch { return fallback; }
  }
  let cursor = config;
  for (const segment of String(path || '').split('.').filter(Boolean)) {
    if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, segment)) return fallback;
    cursor = cursor[segment];
  }
  return cursor === undefined ? fallback : cursor;
}

export function deepMerge(...values) {
  const output = Object.create(null);
  for (const value of values) {
    if (!isPlainObject(value)) continue;
    for (const [key, child] of Object.entries(value)) {
      if (BLOCKED.has(key)) continue;
      output[key] = isPlainObject(child)
        ? deepMerge(isPlainObject(output[key]) ? output[key] : {}, child)
        : Array.isArray(child) ? child.slice() : child;
    }
  }
  return output;
}

export function sanitizeObject(value, options = {}) {
  const maxDepth = Math.max(1, Number(options.maxDepth) || 16);
  const maxKeys = Math.max(1, Number(options.maxKeys) || 4_096);
  const maxArray = Math.max(1, Number(options.maxArray) || 2_048);
  let keys = 0;
  const seen = new WeakSet();
  const visit = (input, depth, key = '') => {
    if (SENSITIVE.test(key)) return '[redacted]';
    if (input == null || typeof input === 'string' || typeof input === 'number' || typeof input === 'boolean') return input;
    if (typeof input === 'bigint') return input.toString();
    if (typeof input === 'function' || typeof input === 'symbol' || typeof input === 'undefined') return undefined;
    if (depth > maxDepth) return '[truncated]';
    if (input instanceof Date) return input.toISOString();
    if (Buffer.isBuffer(input)) return `[buffer:${input.length}]`;
    if (seen.has(input)) return '[circular]';
    seen.add(input);
    if (Array.isArray(input)) return input.slice(0, maxArray).map((entry) => visit(entry, depth + 1));
    const output = Object.create(null);
    for (const [name, child] of Object.entries(input)) {
      if (BLOCKED.has(name) || ++keys > maxKeys) break;
      const normalized = visit(child, depth + 1, name);
      if (normalized !== undefined) output[name] = normalized;
    }
    return output;
  };
  return deepFreeze(visit(value, 0));
}

export function safeManifestJson(value, fallback = '{}') { return safeJson(sanitizeObject(value), fallback); }
