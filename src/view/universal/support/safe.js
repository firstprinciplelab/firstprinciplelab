'use strict';

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { UNIVERSAL_BLOCKED_KEYS } from '../constants.js';

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function byteLength(value) {
  return Buffer.byteLength(String(value ?? ''), 'utf8');
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

export function stableStringify(value, space = 0) {
  return JSON.stringify(stableValue(value), null, space);
}

export function uniqueStrings(value, options = {}) {
  const input = Array.isArray(value) ? value : value == null ? [] : [value];
  const max = Number.isSafeInteger(options.max) ? options.max : Number.MAX_SAFE_INTEGER;
  const output = [];
  const seen = new Set();
  for (const item of input) {
    const normalized = String(item ?? '').trim();
    if (!normalized || seen.has(normalized)) continue;
    if (Buffer.byteLength(normalized) > (options.maxBytes || 8_192)) continue;
    seen.add(normalized);
    output.push(normalized);
    if (output.length >= max) break;
  }
  return output;
}

export function assertSafeKey(key, label = 'key') {
  const value = String(key ?? '');
  if (!value || UNIVERSAL_BLOCKED_KEYS.has(value)) {
    throw Object.assign(new TypeError(`Unsafe ${label}: ${value || '(empty)'}`), { code: 'UNIVERSAL_VIEW_UNSAFE_KEY' });
  }
  return value;
}

export function cloneSafe(value, options = {}, state = null) {
  const limits = {
    maxDepth: options.maxDepth ?? 32,
    maxKeys: options.maxKeys ?? 10_000,
    maxArrayItems: options.maxArrayItems ?? 100_000,
    maxStringBytes: options.maxStringBytes ?? 1024 * 1024,
  };
  const runtime = state || { depth: 0, keys: 0, seen: new WeakSet() };

  if (value == null || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) return null;
    return value;
  }
  if (typeof value === 'string') {
    if (Buffer.byteLength(value) > limits.maxStringBytes) throw Object.assign(new RangeError('String exceeds universal view limit.'), { code: 'UNIVERSAL_VIEW_STRING_LIMIT' });
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') throw Object.assign(new TypeError(`Unsupported public value type: ${typeof value}.`), { code: 'UNIVERSAL_VIEW_VALUE_TYPE' });
  if (runtime.seen.has(value)) throw Object.assign(new TypeError('Cyclic public value is not supported.'), { code: 'UNIVERSAL_VIEW_CYCLE' });
  if (runtime.depth >= limits.maxDepth) throw Object.assign(new RangeError('Public value depth limit exceeded.'), { code: 'UNIVERSAL_VIEW_DEPTH_LIMIT' });

  runtime.seen.add(value);
  runtime.depth++;
  try {
    if (Array.isArray(value)) {
      if (value.length > limits.maxArrayItems) throw Object.assign(new RangeError('Public array item limit exceeded.'), { code: 'UNIVERSAL_VIEW_ARRAY_LIMIT' });
      return value.map((item) => cloneSafe(item, limits, runtime));
    }
    if (!isPlainObject(value)) throw Object.assign(new TypeError('Public values must use plain objects.'), { code: 'UNIVERSAL_VIEW_OBJECT_TYPE' });
    const output = Object.create(null);
    for (const [key, child] of Object.entries(value)) {
      assertSafeKey(key, 'public state key');
      runtime.keys++;
      if (runtime.keys > limits.maxKeys) throw Object.assign(new RangeError('Public object key limit exceeded.'), { code: 'UNIVERSAL_VIEW_KEY_LIMIT' });
      output[key] = cloneSafe(child, limits, runtime);
    }
    return output;
  } finally {
    runtime.depth--;
    runtime.seen.delete(value);
  }
}

export function insideRoot(root, target) {
  const absoluteRoot = path.resolve(root);
  const absoluteTarget = path.resolve(target);
  const relative = path.relative(absoluteRoot, absoluteTarget);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function relativePosix(root, target) {
  return path.relative(path.resolve(root), path.resolve(target)).split(path.sep).join('/');
}

export async function atomicWrite(file, contents) {
  const absolute = path.resolve(file);
  await mkdir(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, contents);
  try {
    await rename(temporary, absolute);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return absolute;
}

export async function readJson(file, options = {}) {
  const bytes = await readFile(file);
  if (bytes.length > (options.maxBytes || 64 * 1024 * 1024)) {
    throw Object.assign(new RangeError(`JSON file exceeds ${options.maxBytes || 64 * 1024 * 1024} bytes.`), { code: 'UNIVERSAL_VIEW_JSON_LIMIT' });
  }
  return JSON.parse(bytes.toString('utf8'));
}

export function escapeJsonForHtml(value) {
  return String(value)
    .replace(/&/g, '\\u0026')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function escapeAttribute(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}
