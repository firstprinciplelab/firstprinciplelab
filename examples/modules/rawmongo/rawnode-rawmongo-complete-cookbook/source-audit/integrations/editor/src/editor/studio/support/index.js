'use strict';

import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, rm, stat, lstat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function clone(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return new value.constructor(value);
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(clone(item, seen));
    return output;
  }
  if (!isPlainObject(value)) return value;
  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = clone(item, seen);
  }
  return output;
}

export function deepMerge(...sources) {
  const output = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge(value);
      else output[key] = clone(value);
    }
  }
  return output;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function canonical(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') {
    if (typeof value === 'bigint') return { $bigint: String(value) };
    if (typeof value === 'number' && !Number.isFinite(value)) return { $number: String(value) };
    return value;
  }
  if (seen.has(value)) throw new TypeError('Circular values are not serializable.');
  seen.add(value);
  try {
    if (value instanceof Date) return { $date: value.toISOString() };
    if (Buffer.isBuffer(value)) return { $buffer: value.toString('base64') };
    if (ArrayBuffer.isView(value)) return { $typed: value.constructor.name, data: Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64') };
    if (Array.isArray(value)) return value.map((entry) => canonical(entry, seen));
    if (!isPlainObject(value)) {
      if (typeof value.toJSON === 'function') return canonical(value.toJSON(), seen);
      throw new TypeError(`Unsupported serializable value: ${value.constructor?.name || typeof value}`);
    }
    const output = Object.create(null);
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key) || value[key] === undefined || typeof value[key] === 'function' || typeof value[key] === 'symbol') continue;
      output[key] = canonical(value[key], seen);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableStringify(value, space = 0) {
  return JSON.stringify(canonical(value), null, space);
}

export function sha256(value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : stableStringify(value));
  return createHash('sha256').update(bytes).digest('hex');
}

export function hmacSha256(value, key) {
  if (!key) throw new TypeError('HMAC key is required.');
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : stableStringify(value));
  return createHmac('sha256', key).update(bytes).digest('hex');
}

export function estimateBytes(value) {
  try { return Buffer.byteLength(typeof value === 'string' ? value : stableStringify(value)); }
  catch { return Number.POSITIVE_INFINITY; }
}

export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

export function parseInteger(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export function parseDuration(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/i);
  if (!match) return fallback;
  const units = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  return Math.max(0, Number(match[1]) * units[match[2].toLowerCase()]);
}

export function parseBytes(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(b|kb|kib|mb|mib|gb|gib)$/i);
  if (!match) return fallback;
  const units = { b: 1, kb: 1_000, kib: 1_024, mb: 1_000_000, mib: 1_048_576, gb: 1_000_000_000, gib: 1_073_741_824 };
  return Math.max(0, Math.floor(Number(match[1]) * units[match[2].toLowerCase()]));
}

export function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  const values = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(values.map((entry) => String(entry).trim()).filter(Boolean)));
}

export function normalizeRelative(value) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalized || normalized.includes('\0') || normalized.split('/').some((part) => part === '..' || part === '.')) {
    throw new TypeError(`Unsafe relative path: ${value}`);
  }
  return normalized;
}

export function kebab(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function pascal(value) {
  return String(value || '').split(/[^a-zA-Z0-9]+/).filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
}

export function title(value) {
  return String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase()).trim();
}

export function within(root, target) {
  const base = path.resolve(root);
  const absolute = path.resolve(target);
  return absolute === base || absolute.startsWith(`${base}${path.sep}`);
}

export function resolveInside(root, relative) {
  const target = path.resolve(root, normalizeRelative(relative));
  if (!within(root, target)) throw new TypeError(`Path escapes root: ${relative}`);
  return target;
}

export async function assertNoSymlinkTraversal(root, target) {
  const base = path.resolve(root);
  const absolute = path.resolve(target);
  if (!within(base, absolute)) throw new TypeError(`Path escapes root: ${target}`);
  let current = base;
  for (const part of path.relative(base, absolute).split(path.sep)) {
    if (!part) continue;
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) throw new TypeError(`Symlink traversal is not allowed: ${current}`);
    } catch (error) {
      if (error?.code === 'ENOENT') return true;
      throw error;
    }
  }
  return true;
}

export async function atomicWrite(file, content, options = {}) {
  const target = path.resolve(file);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o755 });
  const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(String(content));
  const handle = await open(temporary, 'wx', options.mode ?? 0o644);
  try { await handle.writeFile(bytes); await handle.sync(); }
  finally { await handle.close(); }
  await rename(temporary, target);
  return { path: target, bytes: bytes.length, sha256: sha256(bytes) };
}

export async function readJsonFile(file, fallback = undefined) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error?.code === 'ENOENT' && fallback !== undefined) return clone(fallback); throw error; }
}

export async function writeJsonFile(file, value, options = {}) {
  return atomicWrite(file, `${stableStringify(value, 2)}\n`, options);
}

export async function walkFiles(directory, options = {}, output = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return output; throw error; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    if (entry.name.startsWith('.') || (entry.name.startsWith('_') && options.includePrivate !== true)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) await walkFiles(absolute, options, output);
    else if (entry.isFile() && (!options.extensions || options.extensions.some((extension) => entry.name.endsWith(extension)))) output.push(absolute);
  }
  return output;
}

export async function importFresh(file, options = {}) {
  const info = await stat(file);
  const url = pathToFileURL(file);
  if (options.cache !== true) url.searchParams.set('mtime', String(Math.trunc(info.mtimeMs)));
  return import(url.href);
}

export function safeResolve(app, key, fallback = null) {
  for (const target of [app, app?.container]) {
    for (const method of ['resolve', 'make', 'get']) {
      try {
        if (typeof target?.[method] !== 'function') continue;
        const value = target[method](key);
        if (value !== undefined) return value;
      } catch {}
    }
  }
  return fallback;
}

export function configGet(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  if (!key) return config ?? fallback;
  let cursor = config;
  for (const part of String(key).split('.')) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

const SECRET_RE = /secret|password|token|private.?key|api.?key|credential|authorization|cookie|verification.?code/i;
export function redact(value, options = {}, seen = new WeakMap()) {
  const depth = options.depth ?? 0;
  if (depth > (options.maxDepth ?? 12)) return '[TRUNCATED]';
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.set(value, true);
  if (Array.isArray(value)) return value.slice(0, options.maxItems ?? 1_000).map((entry) => redact(entry, { ...options, depth: depth + 1 }, seen));
  const output = Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (SECRET_RE.test(key)) output[key] = '[REDACTED]';
    else output[key] = redact(item, { ...options, depth: depth + 1 }, seen);
  }
  return output;
}

export function safeError(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code || null,
    message: error?.message || String(error),
    statusCode: error?.statusCode || error?.status || null,
    retryable: error?.retryable === true,
    details: redact(error?.details || null),
  };
}

export async function removeIfExists(file) { await rm(file, { recursive: true, force: true }); }

export function nowIso(clock = Date) { return new clock().toISOString(); }
