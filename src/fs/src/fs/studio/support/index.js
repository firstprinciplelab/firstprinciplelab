'use strict';

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  access,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Transform } from 'node:stream';
import {
  StorageLimitExceededError,
  StoragePathSecurityError,
  StorageStudioConfigurationError,
} from '../errors/StorageStudioError.js';

export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SECRET_KEY = /(?:secret|password|passwd|passphrase|private.?key|api.?key|access.?key|account.?key|session.?token|refresh.?token|credential|authorization|cookie|signature|sas|connection.?string|encryption.?key)/i;
const SIGNED_QUERY_KEY = /(?:x-amz-signature|x-goog-signature|sig|signature|token|key-pair-id|policy)/i;
const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const BYTES_RE = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)?\s*$/i;
const DURATION_RE = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?\s*$/i;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function object(value) { return isPlainObject(value) ? value : {}; }
export function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }

export function clone(value, options = {}, seen = new WeakMap(), depth = 0) {
  const maxDepth = Number.isSafeInteger(options.maxDepth) ? options.maxDepth : 48;
  if (depth > maxDepth) throw new TypeError(`Maximum object depth ${maxDepth} exceeded.`);
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol' || value === undefined) return undefined;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return options.includeBuffers === true ? Buffer.from(value).toString('base64') : `[Bytes:${value.byteLength}]`;
  }
  if (value instanceof Error) return safeError(value);
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) {
    if (options.circular === 'throw') throw new TypeError('Circular value is not serializable.');
    return options.circularValue || '[Circular]';
  }
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((item) => clone(item, options, seen, depth + 1));
  if (value instanceof Map) return Object.fromEntries(Array.from(value, ([key, item]) => [String(key), clone(item, options, seen, depth + 1)]));
  if (value instanceof Set) return Array.from(value, (item) => clone(item, options, seen, depth + 1));
  const output = {};
  for (const key of Object.keys(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    const item = clone(value[key], options, seen, depth + 1);
    if (item !== undefined) output[key] = item;
  }
  return output;
}

export function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const item of Object.values(value)) deepFreeze(item);
  return value;
}

export function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge({}, value);
      else if (Array.isArray(value)) output[key] = value.map((item) => isPlainObject(item) ? deepMerge({}, item) : item);
      else output[key] = value;
    }
  }
  return output;
}

export function deepGet(target, key, fallback = undefined) {
  if (!target || !key) return fallback;
  let current = target;
  for (const part of String(key).split('.').filter(Boolean)) {
    if (!current || typeof current !== 'object' || !(part in current)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

export function deepSet(target, key, value) {
  const parts = String(key || '').split('.').filter(Boolean);
  if (!parts.length) return target;
  let current = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    if (BLOCKED_KEYS.has(part)) throw new TypeError(`Blocked object key: ${part}`);
    if (!isPlainObject(current[part])) current[part] = {};
    current = current[part];
  }
  const final = parts.at(-1);
  if (BLOCKED_KEYS.has(final)) throw new TypeError(`Blocked object key: ${final}`);
  current[final] = value;
  return target;
}

export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}

export function integer(value, fallback = 0, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

export function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  return array(value).flatMap((item) => String(item).split(',')).map((item) => item.trim()).filter(Boolean);
}

export function parseBytes(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const match = BYTES_RE.exec(String(value ?? ''));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const scale = unit === 'tb' || unit === 'tib' ? 1024 ** 4
    : unit === 'gb' || unit === 'gib' ? 1024 ** 3
      : unit === 'mb' || unit === 'mib' ? 1024 ** 2
        : unit === 'kb' || unit === 'kib' ? 1024
          : 1;
  return Number.isFinite(amount) ? Math.max(0, Math.trunc(amount * scale)) : fallback;
}

export function formatBytes(value) {
  let bytes = Math.max(0, Number(value) || 0);
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index += 1; }
  return `${index === 0 ? Math.trunc(bytes) : bytes.toFixed(bytes >= 10 ? 1 : 2)} ${units[index]}`;
}

export function parseDuration(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const match = DURATION_RE.exec(String(value ?? ''));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multipliers = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  return Math.max(0, Math.trunc(amount * (multipliers[match[2] || 'ms'] || 1)));
}

export function words(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9/]+/g, ' ')
    .split(/[\s/]+/)
    .filter(Boolean);
}
export function pascal(value) { return words(value).map((part) => part[0].toUpperCase() + part.slice(1)).join(''); }
export function camel(value) { const result = pascal(value); return result ? result[0].toLowerCase() + result.slice(1) : ''; }
export function kebab(value) { return words(value).map((part) => part.toLowerCase()).join('-'); }
export function snake(value) { return words(value).map((part) => part.toLowerCase()).join('_'); }
export function title(value) { return words(value).map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase()).join(' '); }

export function normalizeRelative(value, options = {}) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if ((!segments.length && options.allowEmpty !== true) || segments.some((segment) => segment === '.' || segment === '..' || BLOCKED_KEYS.has(segment))) {
    throw new StoragePathSecurityError(`Unsafe relative path: ${value}`);
  }
  return segments.join('/');
}

export function normalizeObjectPath(value, options = {}) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  if (normalized.includes('\0')) throw new StoragePathSecurityError('Object path contains a NUL byte.');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((segment) => segment === '.' || segment === '..' || BLOCKED_KEYS.has(segment))) {
    throw new StoragePathSecurityError(`Unsafe object path: ${value}`);
  }
  if (!segments.length && options.allowEmpty !== true) throw new StoragePathSecurityError('Object path is required.');
  return segments.join('/');
}

export function isStorageUri(value) { return URI_RE.test(String(value || '').trim()); }

export function ensureInside(root, candidate, label = 'path') {
  const resolvedRoot = path.resolve(String(root || process.cwd()));
  const resolved = path.resolve(String(candidate));
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new StoragePathSecurityError(`Refusing to resolve ${label} outside configured root.`, { details: { root: resolvedRoot, resolved } });
  }
  return resolved;
}

export async function exists(target) { try { await access(target, fsConstants.F_OK); return true; } catch { return false; } }
export async function fileExists(target) { try { return (await stat(target)).isFile(); } catch { return false; } }
export async function directoryExists(target) { try { return (await stat(target)).isDirectory(); } catch { return false; } }

export async function assertNoSymlinkEscape(root, candidate) {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(candidate);
  const relative = path.relative(resolvedRoot, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new StoragePathSecurityError('Path escapes the configured root.');
  let current = resolvedRoot;
  for (const part of relative.split(path.sep).slice(0, -1)) {
    current = path.join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new StoragePathSecurityError(`Refusing to traverse symlinked directory: ${current}`);
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
  }
  try {
    if ((await lstat(resolved)).isSymbolicLink()) throw new StoragePathSecurityError(`Refusing to use symlink target: ${resolved}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export async function walk(root, options = {}, output = []) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return output; throw error; }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || options.ignore?.includes?.(entry.name)) continue;
    const absolute = path.join(root, entry.name);
    if (entry.isSymbolicLink?.()) continue;
    if (entry.isDirectory()) await walk(absolute, options, output);
    else if (entry.isFile() && (!options.extensions || options.extensions.some((extension) => entry.name.endsWith(extension)))) output.push(absolute);
  }
  return output;
}

export async function readJsonFile(file, fallback = undefined) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw error; }
}

export async function atomicWrite(file, data, options = {}) {
  const root = options.root ? path.resolve(options.root) : null;
  if (root) {
    ensureInside(root, file, 'atomic write target');
    await assertNoSymlinkEscape(root, file);
  }
  await mkdir(path.dirname(file), { recursive: true, mode: options.directoryMode || 0o755 });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  const handle = await open(temporary, 'wx', options.mode || 0o644);
  try { await handle.writeFile(data); await handle.sync(); }
  finally { await handle.close(); }
  await rename(temporary, file);
  return file;
}

export async function removeIfExists(file) { await rm(file, { force: true, recursive: false }); }

export function stableNormalize(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value instanceof Date ? value.toISOString() : value;
  if (seen.has(value)) throw new TypeError('Circular value is not stable-serializable.');
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => stableNormalize(item, seen));
  const output = {};
  for (const key of Object.keys(value).sort()) {
    if (BLOCKED_KEYS.has(key) || value[key] === undefined || typeof value[key] === 'function') continue;
    output[key] = stableNormalize(value[key], seen);
  }
  return output;
}

export function stableStringify(value, spacing = 0) { return JSON.stringify(stableNormalize(value), null, spacing); }
export function sha256(value) { return createHash('sha256').update(Buffer.isBuffer(value) ? value : String(value)).digest('hex'); }
export function hmacSha256(value, secret) { return createHmac('sha256', secret).update(Buffer.isBuffer(value) ? value : String(value)).digest('hex'); }
export function randomId(prefix = 'rn_storage') { return `${prefix}_${Date.now().toString(36)}_${randomBytes(12).toString('hex')}`; }
export function secureEqual(a, b) { const left = Buffer.from(String(a ?? '')); const right = Buffer.from(String(b ?? '')); return left.length === right.length && timingSafeEqual(left, right); }

export function safeFilename(value, fallback = 'file') {
  const raw = path.basename(String(value || fallback).replace(/\0/g, ''));
  const cleaned = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '-').replace(/\s+/g, ' ').trim();
  const output = cleaned.replace(/^\.+/, '').slice(0, 255);
  return output || fallback;
}

export function sanitizeContentType(value, fallback = 'application/octet-stream') {
  const text = String(value || '').trim().toLowerCase().split(';', 1)[0];
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(text) ? text : fallback;
}

export function extensionOf(value) { return path.extname(safeFilename(value, '')).toLowerCase(); }

export function redactUrl(value) {
  try {
    const url = new URL(String(value));
    for (const key of [...url.searchParams.keys()]) if (SIGNED_QUERY_KEY.test(key)) url.searchParams.set(key, '[redacted]');
    if (url.username) url.username = '[redacted]';
    if (url.password) url.password = '[redacted]';
    return url.toString();
  } catch { return String(value || ''); }
}

export function redact(value, options = {}, seen = new WeakSet()) {
  if (Array.isArray(value)) return value.map((item) => redact(item, options, seen));
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return redactUrl(value);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (SECRET_KEY.test(key)) output[key] = item ? '[redacted]' : item;
    else if (/(?:localPath|absolutePath|filesystemPath|privatePath)/i.test(key) && options.includePaths !== true) output[key] = item ? '[internal-path]' : item;
    else output[key] = redact(item, options, seen);
  }
  return output;
}

export function safeError(error) {
  return error ? {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    status: error.status || null,
    retryable: error.retryable === true,
    committed: error.committed === true,
    delivery: error.delivery || null,
    details: error.details ? redact(clone(error.details)) : null,
  } : null;
}

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export function configGet(config, key, fallback = undefined) {
  try {
    const value = config?.get?.(key);
    return value === undefined ? fallback : value;
  } catch { return deepGet(config, key, fallback); }
}

export function importFile(file) { return import(`${pathToFileURL(file).href}?rn=${Date.now()}_${Math.random()}`); }

export function callFirst(targets, methods, args = [], fallback = undefined) {
  for (const target of array(targets)) {
    for (const method of array(methods)) {
      if (typeof target?.[method] === 'function') return target[method](...args);
    }
  }
  return fallback;
}

export async function onceAbort(signal) {
  if (!signal) return new Promise(() => {});
  if (signal.aborted) return signal.reason;
  await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
  return signal.reason;
}

export async function streamToBuffer(stream, options = {}) {
  const maxBytes = parseBytes(options.maxBytes, 8 * 1024 * 1024);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (maxBytes > 0 && bytes > maxBytes) {
      stream.destroy?.();
      throw new StorageLimitExceededError(`Stream exceeded the ${formatBytes(maxBytes)} inspection limit.`, { details: { maxBytes, bytes } });
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, bytes);
}

export function createCountingHashTransform(options = {}) {
  const algorithm = options.algorithm || 'sha256';
  const hash = createHash(algorithm);
  const maxBytes = parseBytes(options.maxBytes, 0);
  const sampleLimit = parseBytes(options.sampleBytes, 64 * 1024);
  const samples = [];
  let sampled = 0;
  let bytes = 0;
  const transform = new Transform({
    transform(chunk, _encoding, callback) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (maxBytes > 0 && bytes > maxBytes) return callback(new StorageLimitExceededError(`Upload exceeded ${formatBytes(maxBytes)}.`, { details: { maxBytes, bytes } }));
      hash.update(buffer);
      if (sampled < sampleLimit) {
        const slice = buffer.subarray(0, Math.min(buffer.length, sampleLimit - sampled));
        samples.push(slice);
        sampled += slice.length;
      }
      callback(null, buffer);
    },
  });
  transform.summary = () => ({ bytes, algorithm, digest: hash.copy().digest('hex'), sample: Buffer.concat(samples, sampled) });
  transform.finalSummary = () => ({ bytes, algorithm, digest: hash.digest('hex'), sample: Buffer.concat(samples, sampled) });
  return transform;
}

export function assertBoundedObject(value, options = {}) {
  const maxDepth = integer(options.maxDepth, 32, 1, 256);
  const maxKeys = integer(options.maxKeys, 4096, 1, 1_000_000);
  const maxBytes = parseBytes(options.maxBytes, 256 * 1024);
  let keys = 0;
  const seen = new WeakSet();
  const visit = (item, depth) => {
    if (depth > maxDepth) throw new StorageStudioConfigurationError(`Object depth exceeds ${maxDepth}.`, { code: 'STORAGE_OBJECT_DEPTH_EXCEEDED' });
    if (!item || typeof item !== 'object') return;
    if (seen.has(item)) throw new StorageStudioConfigurationError('Circular values are not allowed.', { code: 'STORAGE_OBJECT_CIRCULAR' });
    seen.add(item);
    for (const [key, child] of Object.entries(item)) {
      if (BLOCKED_KEYS.has(key)) throw new StorageStudioConfigurationError(`Blocked object key: ${key}`, { code: 'STORAGE_OBJECT_BLOCKED_KEY' });
      keys += 1;
      if (keys > maxKeys) throw new StorageStudioConfigurationError(`Object key count exceeds ${maxKeys}.`, { code: 'STORAGE_OBJECT_KEYS_EXCEEDED' });
      visit(child, depth + 1);
    }
  };
  visit(value, 0);
  const bytes = Buffer.byteLength(stableStringify(value));
  if (maxBytes > 0 && bytes > maxBytes) throw new StorageLimitExceededError(`Object exceeds ${formatBytes(maxBytes)}.`, { details: { maxBytes, bytes } });
  return { keys, bytes, depthLimit: maxDepth };
}

export default {
  BLOCKED_KEYS,
  isPlainObject,
  object,
  array,
  clone,
  deepFreeze,
  deepMerge,
  deepGet,
  deepSet,
  parseBool,
  integer,
  csv,
  parseBytes,
  formatBytes,
  parseDuration,
  words,
  pascal,
  camel,
  kebab,
  snake,
  title,
  normalizeRelative,
  normalizeObjectPath,
  isStorageUri,
  ensureInside,
  exists,
  fileExists,
  directoryExists,
  assertNoSymlinkEscape,
  walk,
  readJsonFile,
  atomicWrite,
  removeIfExists,
  stableNormalize,
  stableStringify,
  sha256,
  hmacSha256,
  randomId,
  secureEqual,
  safeFilename,
  sanitizeContentType,
  extensionOf,
  redactUrl,
  redact,
  safeError,
  safeResolve,
  configGet,
  importFile,
  callFirst,
  onceAbort,
  streamToBuffer,
  createCountingHashTransform,
  assertBoundedObject,
};
