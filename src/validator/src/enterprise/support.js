'use strict';

const { createHash } = require('node:crypto');
const { BLOCKED_KEYS } = require('./constants');

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOwn(value, key) {
  return value != null && Object.prototype.hasOwnProperty.call(value, key);
}

function normalizePath(path) {
  if (Array.isArray(path)) return path.slice();
  if (path == null || path === '') return [];
  const out = [];
  String(path).replace(/\[(\d+)\]|[^.[\]]+/g, (token, index) => {
    out.push(index === undefined ? token : Number(index));
    return token;
  });
  return out;
}

function pathToString(path, style = 'dot') {
  const parts = normalizePath(path);
  if (style === 'bracket') {
    return parts.map((part, index) => {
      if (typeof part === 'number') return `[${part}]`;
      return index === 0 ? String(part) : `.${String(part)}`;
    }).join('');
  }
  return parts.map(String).join('.');
}

function getPath(object, path, fallback = undefined) {
  let cursor = object;
  for (const part of normalizePath(path)) {
    if (cursor == null || BLOCKED_KEYS.has(String(part))) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

function hasPath(object, path) {
  const parts = normalizePath(path);
  if (!parts.length) return true;
  let cursor = object;
  for (const part of parts) {
    if (cursor == null || BLOCKED_KEYS.has(String(part)) || !hasOwn(cursor, part)) return false;
    cursor = cursor[part];
  }
  return true;
}

function setPath(object, path, value) {
  const parts = normalizePath(path);
  if (!parts.length) return value;
  let cursor = object;
  for (let index = 0; index < parts.length - 1; index++) {
    const part = parts[index];
    const next = parts[index + 1];
    if (BLOCKED_KEYS.has(String(part))) return object;
    if (cursor[part] == null || typeof cursor[part] !== 'object') {
      cursor[part] = typeof next === 'number' ? [] : Object.create(null);
    }
    cursor = cursor[part];
  }
  const last = parts[parts.length - 1];
  if (!BLOCKED_KEYS.has(String(last))) cursor[last] = value;
  return object;
}

function deletePath(object, path) {
  const parts = normalizePath(path);
  if (!parts.length) return false;
  const parent = getPath(object, parts.slice(0, -1), null);
  if (!parent || typeof parent !== 'object') return false;
  const key = parts[parts.length - 1];
  if (BLOCKED_KEYS.has(String(key))) return false;
  return delete parent[key];
}

function cloneSafe(value, options = {}, state = null) {
  const rootState = state || {
    seen: new WeakMap(),
    depth: 0,
    maxDepth: options.maxDepth ?? 64,
    mode: options.mode || 'preserve',
  };

  if (value == null || typeof value !== 'object') return value;
  if (rootState.seen.has(value)) return rootState.seen.get(value);
  if (rootState.depth >= rootState.maxDepth) return value;

  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return value.slice ? value.slice() : value;
  if (value instanceof Map) {
    const out = new Map();
    rootState.seen.set(value, out);
    for (const [key, item] of value) out.set(cloneSafe(key, options, { ...rootState, depth: rootState.depth + 1 }), cloneSafe(item, options, { ...rootState, depth: rootState.depth + 1 }));
    return out;
  }
  if (value instanceof Set) {
    const out = new Set();
    rootState.seen.set(value, out);
    for (const item of value) out.add(cloneSafe(item, options, { ...rootState, depth: rootState.depth + 1 }));
    return out;
  }

  const out = Array.isArray(value) ? [] : Object.create(null);
  rootState.seen.set(value, out);
  for (const key of Object.keys(value)) {
    if (BLOCKED_KEYS.has(key)) {
      if (rootState.mode === 'error') throw new Error(`Blocked key: ${key}`);
      continue;
    }
    out[key] = cloneSafe(value[key], options, { ...rootState, depth: rootState.depth + 1 });
  }
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object' || seen.has(value)) return value;

  // Runtime capabilities and built-in value objects must remain operational.
  // Freezing a RegExp makes lastIndex non-writable, freezing an adapter can
  // disable its queues/metrics, and Object.freeze(Map/Set) does not provide
  // meaningful deep immutability anyway. Compiled/configuration records are
  // plain objects and arrays, so freeze only those structural containers.
  if (!Array.isArray(value) && !isPlainObject(value)) return value;

  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function deepMerge(...sources) {
  const out = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      // An optional environment/config key with value undefined must not erase
      // the selected profile's safe default.
      if (value === undefined) continue;
      if (isPlainObject(value)) out[key] = deepMerge(isPlainObject(out[key]) ? out[key] : {}, value);
      else if (Array.isArray(value)) out[key] = value.map((item) => cloneSafe(item));
      else out[key] = value;
    }
  }
  return out;
}

function stableSerialize(value, seen = new WeakSet()) {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'undefined') return 'undefined';
  if (type === 'number' || type === 'boolean' || type === 'bigint') return `${type}:${String(value)}`;
  if (type === 'string') return `string:${JSON.stringify(value)}`;
  if (type === 'function') return `function:${value.name || 'anonymous'}:${Function.prototype.toString.call(value)}`;
  if (value instanceof RegExp) return `regexp:${value.source}/${value.flags}`;
  if (value instanceof Date) return `date:${value.toISOString()}`;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableSerialize(item, seen)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key], seen)}`).join(',')}}`;
}

function schemaHash(value) {
  return createHash('sha256').update(stableSerialize(value)).digest('hex');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function byteLength(value) {
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  return 0;
}

function isPromiseLike(value) {
  return value != null && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  const scale = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit] || 1;
  return Math.max(0, amount * scale);
}

function nextImmediate() {
  return new Promise((resolve) => setImmediate(resolve));
}

function nowMs() {
  return Number(process.hrtime.bigint()) / 1e6;
}

module.exports = {
  isPlainObject,
  hasOwn,
  normalizePath,
  pathToString,
  getPath,
  hasPath,
  setPath,
  deletePath,
  cloneSafe,
  deepFreeze,
  deepMerge,
  stableSerialize,
  schemaHash,
  escapeHtml,
  byteLength,
  isPromiseLike,
  parseDurationMs,
  nextImmediate,
  nowMs,
};


