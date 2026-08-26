'use strict';

export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function array(value) {
  if (value == null || value === false) return [];
  return Array.isArray(value) ? value : [value];
}

export function flatten(value, output = []) {
  for (const item of array(value)) {
    if (Array.isArray(item)) flatten(item, output);
    else if (item != null && item !== false) output.push(item);
  }
  return output;
}

export function safeClone(value, options = {}, seen = new WeakMap(), depth = 0) {
  const maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 16;
  const maxKeys = Number.isInteger(options.maxKeys) ? options.maxKeys : 2_048;
  if (depth > maxDepth) return '[MaxDepth]';
  if (value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { type: 'bytes', length: value.byteLength };
  if (value instanceof Date) return value.toISOString();
  if (value instanceof RegExp) return { type: 'regexp', source: value.source, flags: value.flags };
  if (value instanceof Error) return safeError(value, options.production !== false);
  if (seen.has(value)) return '[Circular]';
  seen.set(value, true);
  if (Array.isArray(value)) return value.slice(0, maxKeys).map((item) => safeClone(item, options, seen, depth + 1));
  if (!isPlainObject(value)) return `[${value.constructor?.name || 'Object'}]`;
  const output = Object.create(null);
  let count = 0;
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key) || count++ >= maxKeys || isSensitiveKey(key)) continue;
    const cloned = safeClone(item, options, seen, depth + 1);
    if (cloned !== undefined) output[key] = cloned;
  }
  return output;
}

export function safeError(error, production = true) {
  if (!error) return null;
  const output = {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.expose || !production ? String(error.message || error) : 'Internal Server Error',
  };
  if (!production && error.stack) output.stack = String(error.stack);
  return output;
}

export function isSensitiveKey(key) {
  return /(?:secret|password|passwd|token|authorization|cookie|credential|private[_-]?key|api[_-]?key|session)/i.test(String(key));
}

export function parseBytes(value, fallback = 0, options = {}) {
  const min = Number.isFinite(options.min) ? options.min : 0;
  const max = Number.isFinite(options.max) ? options.max : Number.MAX_SAFE_INTEGER;
  if (typeof value === 'number' && Number.isFinite(value)) return clamp(Math.trunc(value), min, max);
  if (value == null || value === '') return fallback;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const multiplier = unit.startsWith('g') ? 1024 ** 3 : unit.startsWith('m') ? 1024 ** 2 : unit.startsWith('k') ? 1024 : 1;
  return clamp(Math.trunc(amount * multiplier), min, max);
}

export function normalizeName(value, options = {}) {
  const maxLength = Number(options.maxLength || 256);
  const name = String(value || '').trim();
  if (!name || name.length > maxLength || /[\0\r\n]/.test(name)) throw new TypeError(`Invalid ${options.label || 'name'}.`);
  return name;
}

export function normalizePath(value) {
  const path = `/${String(value || '/').split('?')[0].replace(/^\/+|\/+$/g, '')}`;
  return path === '//' ? '/' : path;
}

export function joinPath(left, right) {
  const values = [left, right].map((item) => String(item || '').replace(/^\/+|\/+$/g, '')).filter(Boolean);
  return values.length ? `/${values.join('/')}` : '/';
}

export function joinToken(left, right, separator = '') {
  return `${String(left || '')}${separator}${String(right || '')}`;
}

export function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isPlainObject(value)) return value;
  const output = {};
  for (const key of Object.keys(value).sort()) output[key] = sortValue(value[key]);
  return output;
}
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }


