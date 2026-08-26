'use strict';

export const BLOCKED_KEYS = Object.freeze(new Set(['__proto__', 'prototype', 'constructor']));
const encoder = typeof TextEncoder === 'function' ? new TextEncoder() : null;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function byteLength(value) {
  const text = String(value ?? '');
  if (encoder) return encoder.encode(text).byteLength;
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xD800 && code <= 0xDBFF && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) { bytes += 4; index++; }
      else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

export function cloneSafe(value, options = {}, seen = new WeakMap(), depth = 0) {
  const maxDepth = Number.isFinite(Number(options.maxDepth)) ? Number(options.maxDepth) : 128;
  if (depth > maxDepth) throw new RangeError(`Clone depth exceeds ${maxDepth}.`);
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) {
    if (options.cycles === 'allow') return seen.get(value);
    throw new TypeError('Circular values are not serializable.');
  }
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (ArrayBuffer.isView(value)) {
    if (value instanceof DataView) return new DataView(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
    return new value.constructor(value);
  }
  const output = Array.isArray(value) ? [] : Object.create(null);
  seen.set(value, output);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const key of Object.keys(descriptors)) {
    if (BLOCKED_KEYS.has(key)) {
      if (options.blocked === 'error') throw new TypeError(`Blocked key [${key}].`);
      continue;
    }
    const descriptor = descriptors[key];
    if (typeof descriptor.get === 'function' || typeof descriptor.set === 'function') {
      if (options.getters === 'reject') throw new TypeError(`Accessor property [${key}] is not allowed.`);
      if (options.getters === 'skip') continue;
    }
    const child = 'value' in descriptor ? descriptor.value : value[key];
    output[key] = cloneSafe(child, options, seen, depth + 1);
  }
  return output;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  try { Object.freeze(value); } catch {}
  return value;
}

export function normalizePath(input) {
  if (Array.isArray(input)) return input.map((segment) => typeof segment === 'number' ? segment : String(segment));
  const text = String(input ?? '').trim();
  if (!text) return [];
  const output = [];
  let buffer = '';
  let escaped = false;
  const push = () => {
    if (!buffer.length) return;
    output.push(/^\d+$/.test(buffer) ? Number(buffer) : buffer);
    buffer = '';
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (escaped) { buffer += char; escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (char === '.') { push(); continue; }
    if (char === '[') {
      push();
      const end = text.indexOf(']', index + 1);
      if (end === -1) { buffer += char; continue; }
      let body = text.slice(index + 1, end).trim();
      if ((body.startsWith('"') && body.endsWith('"')) || (body.startsWith("'") && body.endsWith("'"))) body = body.slice(1, -1);
      if (body.length) output.push(/^\d+$/.test(body) ? Number(body) : body);
      index = end;
      continue;
    }
    buffer += char;
  }
  push();
  return output;
}

export function pathToString(path) {
  const parts = normalizePath(path);
  return parts.map((part, index) => {
    if (typeof part === 'number') return `[${part}]`;
    if (/^[A-Za-z_$][A-Za-z0-9_$-]*$/.test(part)) return `${index ? '.' : ''}${part}`;
    return `[${JSON.stringify(part)}]`;
  }).join('');
}

export function getPath(object, path, fallback = undefined) {
  let current = object;
  for (const segment of normalizePath(path)) {
    if (current == null || BLOCKED_KEYS.has(String(segment))) return fallback;
    current = current[segment];
  }
  return current === undefined ? fallback : current;
}

export function hasPath(object, path) {
  let current = object;
  for (const segment of normalizePath(path)) {
    if (current == null || BLOCKED_KEYS.has(String(segment)) || !Object.prototype.hasOwnProperty.call(current, segment)) return false;
    current = current[segment];
  }
  return true;
}

export function setPath(object, path, value) {
  const parts = normalizePath(path);
  if (!parts.length) return value;
  let current = object;
  for (let index = 0; index < parts.length - 1; index++) {
    const segment = parts[index];
    if (BLOCKED_KEYS.has(String(segment))) throw new TypeError(`Blocked path segment [${segment}].`);
    const next = parts[index + 1];
    if (!current[segment] || typeof current[segment] !== 'object') current[segment] = typeof next === 'number' ? [] : Object.create(null);
    current = current[segment];
  }
  const last = parts.at(-1);
  if (BLOCKED_KEYS.has(String(last))) throw new TypeError(`Blocked path segment [${last}].`);
  current[last] = value;
  return object;
}

export function stableValue(value, seen = new WeakSet()) {
  if (value === undefined) return { $type: 'undefined' };
  if (typeof value === 'bigint') return { $type: 'bigint', value: String(value) };
  if (typeof value === 'number' && !Number.isFinite(value)) return { $type: 'number', value: String(value) };
  if (typeof value === 'function') return { $type: 'function', name: value.name || 'anonymous' };
  if (typeof value === 'symbol') return { $type: 'symbol', value: value.description || '' };
  if (value == null || typeof value !== 'object') return value;
  if (value instanceof Date) return { $type: 'date', value: value.toISOString() };
  if (value instanceof RegExp) return { $type: 'regexp', source: value.source, flags: value.flags };
  if (value instanceof ArrayBuffer) return { $type: 'bytes', values: Array.from(new Uint8Array(value)) };
  if (ArrayBuffer.isView(value)) return { $type: 'bytes', values: Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  if (seen.has(value)) throw new TypeError('Circular values cannot be canonicalized.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => stableValue(item, seen));
    const output = Object.create(null);
    for (const key of Object.keys(value).filter((entry) => !BLOCKED_KEYS.has(entry)).sort()) output[key] = stableValue(value[key], seen);
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableStringify(value, spacing = 0) {
  return JSON.stringify(stableValue(value), null, spacing);
}

export function fnv1a64(value) {
  const text = String(value ?? '');
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const bytes = encoder ? encoder.encode(text) : Array.from(text, (char) => char.charCodeAt(0) & 0xff);
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

export function stableId(value, prefix = 'validator') {
  return `${prefix}:${fnv1a64(stableStringify(value))}`;
}

export function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

export function yieldControl() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function createOperationId(prefix = 'validation') {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}:${id}`;
}

export function assertNotAborted(signal, message = 'Validation was aborted.') {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  const error = new Error(message);
  error.name = 'AbortError';
  error.code = 'VALIDATION_ABORTED';
  error.reason = signal.reason;
  throw error;
}

export function deadlineAt(input, fallbackMs = 0) {
  if (Number.isFinite(Number(input?.deadlineAt))) return Number(input.deadlineAt);
  const duration = Number(input?.deadlineMs ?? fallbackMs);
  return duration > 0 ? Date.now() + duration : 0;
}

export function assertDeadline(deadline, message = 'Validation deadline exceeded.') {
  if (!deadline || Date.now() <= deadline) return;
  const error = new Error(message);
  error.name = 'ValidationDeadlineError';
  error.code = 'VALIDATION_DEADLINE_EXCEEDED';
  error.status = 504;
  throw error;
}

export function estimateBytes(value, options = {}, seen = new WeakSet(), depth = 0) {
  const maxDepth = Number(options.maxDepth || 32);
  if (depth > maxDepth) return Number(options.maxBytes || Number.MAX_SAFE_INTEGER);
  if (value == null) return 4;
  if (typeof value === 'string') return byteLength(value);
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') return 8;
  if (typeof value === 'function' || typeof value === 'symbol') return 32;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof Date || value instanceof RegExp) return 32;
  if (seen.has(value)) return 0;
  seen.add(value);
  let total = 16;
  if (Array.isArray(value)) {
    for (const item of value) total += estimateBytes(item, options, seen, depth + 1);
  } else {
    for (const [key, item] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key)) continue;
      total += byteLength(key) + estimateBytes(item, options, seen, depth + 1);
    }
  }
  seen.delete(value);
  return total;
}

export function safeError(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    code: error.code || null,
    status: Number.isInteger(error.status) ? error.status : null,
    message: error.message || String(error),
  });
}
