'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const HTTP_STUDIO_VERSION = '1.0.0';
export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
export const SECRET_KEY = /(?:secret|password|passwd|token|authorization|cookie|credential|private[_-]?key|api[_-]?key|pepper|signature|session|csrf|cluster[_-]?key|client[_-]?secret)/i;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}

export function parseInteger(value, fallback = 0, options = {}) {
  const minimum = options.min ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.max ?? Number.MAX_SAFE_INTEGER;
  if (value === null || value === undefined || value === '') {
    return Math.max(minimum, Math.min(maximum, fallback));
  }
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isSafeInteger(parsed)) return Math.max(minimum, Math.min(maximum, fallback));
  return Math.max(minimum, Math.min(maximum, parsed));
}

export function parseBytes(value, fallback = 0, options = {}) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(options.min ?? 0, Math.min(options.max ?? Number.MAX_SAFE_INTEGER, Math.trunc(value)));
  }
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i.exec(String(value ?? '').trim());
  if (!match) return fallback;
  const units = { b: 1, kb: 1024, kib: 1024, mb: 1024 ** 2, mib: 1024 ** 2, gb: 1024 ** 3, gib: 1024 ** 3 };
  const result = Math.trunc(Number(match[1]) * units[(match[2] || 'b').toLowerCase()]);
  return Math.max(options.min ?? 0, Math.min(options.max ?? Number.MAX_SAFE_INTEGER, result));
}

export function parseDuration(value, fallback = 0, options = {}) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(options.min ?? 0, Math.min(options.max ?? Number.MAX_SAFE_INTEGER, Math.trunc(value)));
  }
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i.exec(String(value ?? '').trim());
  if (!match) return fallback;
  const units = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  const result = Math.trunc(Number(match[1]) * units[(match[2] || 'ms').toLowerCase()]);
  return Math.max(options.min ?? 0, Math.min(options.max ?? Number.MAX_SAFE_INTEGER, result));
}

export function toArray(value) {
  if (value == null || value === '') return [];
  return (Array.isArray(value) ? value.flat(Infinity) : String(value).split(','))
    .map((entry) => String(entry).trim())
    .filter(Boolean);
}

export function uniqueStrings(value) {
  return Object.freeze([...new Set(toArray(value))]);
}

export function normalizeId(value, label = 'Identifier') {
  const normalized = String(value || '').trim();
  if (!/^[A-Za-z][A-Za-z0-9]*(?:[.:-][A-Za-z0-9]+)*$/u.test(normalized)) {
    throw new TypeError(`${label} [${normalized}] is invalid.`);
  }
  return normalized;
}

export function normalizeHttpMethod(value = 'GET') {
  const method = String(value || 'GET').trim().toUpperCase();
  if (!new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']).has(method)) {
    throw new TypeError(`Unsupported HTTP method [${method}].`);
  }
  return method;
}

export function normalizeHttpPath(value = '/') {
  let normalized = String(value || '/').trim();
  if (!normalized.startsWith('/') || normalized.startsWith('//') || normalized.includes('\0') || /[\r\n\t]/u.test(normalized)) {
    throw new TypeError(`HTTP route path [${normalized}] is invalid.`);
  }
  normalized = normalized.replace(/\/{2,}/gu, '/');
  if (normalized.length > 1) normalized = normalized.replace(/\/+$/u, '');
  return normalized || '/';
}

export function normalizeMediaType(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:\s*;.*)?$/u.test(normalized)) {
    throw new TypeError(`HTTP media type [${normalized}] is invalid.`);
  }
  return normalized;
}

export function estimateBytes(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(JSON.stringify(value)); }
  catch { return Number.MAX_SAFE_INTEGER; }
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === 'string' && BLOCKED_KEYS.has(key)) throw new TypeError(`Unsafe key [${key}] is not allowed.`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && 'value' in descriptor) deepFreeze(descriptor.value, seen);
  }
  return Object.freeze(value);
}

function stableValue(value, seen = new WeakSet()) {
  if (value === undefined) return { $undefined: true };
  if (typeof value === 'bigint') return { $bigint: String(value) };
  if (typeof value === 'function') return { $function: value.name || 'anonymous' };
  if (typeof value === 'symbol') return { $symbol: String(value.description || '') };
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Buffer.isBuffer(value)) return { $buffer: value.toString('base64') };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (value instanceof URL) return { $url: value.href };
  if (value instanceof RegExp) return { $regexp: value.source, flags: value.flags };
  if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (!BLOCKED_KEYS.has(key)) output[key] = stableValue(value[key], seen);
  }
  return output;
}

export function stableStringify(value, space = 0) {
  return JSON.stringify(stableValue(value), null, space);
}

export function sha256(value) {
  return crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(String(value))).digest('hex');
}

export function hmacSha256(key, value) {
  return crypto.createHmac('sha256', String(key)).update(String(value)).digest('hex');
}

export function safeEqualHex(left, right) {
  if (!/^[a-f0-9]+$/i.test(String(left)) || !/^[a-f0-9]+$/i.test(String(right))) return false;
  const a = Buffer.from(String(left), 'hex');
  const b = Buffer.from(String(right), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function projectDiagnostic(value, options = {}) {
  const limits = {
    maxDepth: parseInteger(options.maxDepth, 12, { min: 1, max: 64 }),
    maxEntries: parseInteger(options.maxEntries, 256, { min: 1, max: 10000 }),
    maxArrayItems: parseInteger(options.maxArrayItems, 256, { min: 1, max: 10000 }),
    maxStringBytes: parseInteger(options.maxStringBytes, 16384, { min: 64, max: 16 * 1024 * 1024 }),
    maxNodes: parseInteger(options.maxNodes, 10000, { min: 64, max: 1000000 }),
    includeStack: options.includeStack === true,
  };
  const seen = new WeakMap();
  const active = new WeakSet();
  let nodes = 0;
  const truncate = (text) => {
    const source = String(text);
    if (Buffer.byteLength(source) <= limits.maxStringBytes) return source;
    return `${Buffer.from(source).subarray(0, limits.maxStringBytes).toString()}…[truncated]`;
  };
  const visit = (node, location = '$', depth = 0) => {
    if (++nodes > limits.maxNodes) return '[DiagnosticNodeLimit]';
    if (node == null || typeof node === 'number' || typeof node === 'boolean') return node;
    if (typeof node === 'string') return truncate(node);
    if (typeof node === 'bigint') return String(node);
    if (typeof node === 'symbol') return `[Symbol:${String(node.description || '')}]`;
    if (typeof node === 'function') return `[Function:${node.name || 'anonymous'}]`;
    if (depth >= limits.maxDepth) return `[MaxDepth:${location}]`;
    if (active.has(node)) return `[Circular:${seen.get(node) || location}]`;
    if (seen.has(node)) return `[Reference:${seen.get(node)}]`;
    seen.set(node, location);
    active.add(node);
    try {
      if (node instanceof Error) return {
        name: node.name,
        code: node.code || null,
        message: truncate(node.message),
        ...(limits.includeStack && node.stack ? { stack: truncate(node.stack) } : {}),
      };
      if (node instanceof Date) return node.toISOString();
      if (node instanceof URL) return node.href;
      if (node instanceof RegExp) return String(node);
      if (Buffer.isBuffer(node)) return `[Buffer:${node.length}]`;
      if (ArrayBuffer.isView(node)) return `[${node.constructor?.name || 'TypedArray'}:${node.byteLength}]`;
      if (node instanceof Promise) return '[Promise]';
      if (node instanceof Map) {
        const values = [];
        let count = 0;
        for (const [key, item] of node) {
          if (count++ >= limits.maxEntries) break;
          values.push([
            visit(key, `${location}.mapKey${count}`, depth + 1),
            visit(item, `${location}.mapValue${count}`, depth + 1),
          ]);
        }
        return { $type: 'Map', size: node.size, entries: values };
      }
      if (node instanceof Set) {
        const values = [];
        let count = 0;
        for (const item of node) {
          if (count++ >= limits.maxEntries) break;
          values.push(visit(item, `${location}.set${count}`, depth + 1));
        }
        return { $type: 'Set', size: node.size, values };
      }
      if (Array.isArray(node)) {
        return node.slice(0, limits.maxArrayItems).map((item, index) => visit(item, `${location}[${index}]`, depth + 1));
      }
      const output = Object.create(null);
      let count = 0;
      for (const key of Reflect.ownKeys(node)) {
        if (typeof key !== 'string' || BLOCKED_KEYS.has(key) || count++ >= limits.maxEntries) continue;
        if (SECRET_KEY.test(key)) {
          output[key] = '[REDACTED]';
          continue;
        }
        const descriptor = Object.getOwnPropertyDescriptor(node, key);
        if (!descriptor || !('value' in descriptor)) {
          output[key] = '[Accessor]';
          continue;
        }
        output[key] = visit(descriptor.value, `${location}.${key}`, depth + 1);
      }
      if (node.constructor && node.constructor !== Object) output.$class = node.constructor.name || 'Object';
      return output;
    } finally {
      active.delete(node);
    }
  };
  return visit(value);
}

export function redact(value, options = {}) {
  return projectDiagnostic(value, options);
}

function applicationPath(app, key) {
  try {
    const value = app?.[key];
    return typeof value === 'function' ? value.call(app) : value;
  } catch {
    return null;
  }
}

export function rootOf(app = null, fallback = process.cwd()) {
  for (const candidate of [
    applicationPath(app, 'basePath'),
    applicationPath(app, 'rootPath'),
    applicationPath(app, 'path'),
    applicationPath(app, 'root'),
    fallback,
  ]) {
    if (typeof candidate === 'string' && candidate.trim()) return path.resolve(candidate);
  }
  return path.resolve(fallback);
}

export function resolveInside(root, candidate, label = 'Path') {
  const base = path.resolve(root);
  const absolute = path.resolve(base, String(candidate));
  const relative = path.relative(base, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`${label} escapes the application root.`);
  }
  return absolute;
}

export async function assertNoSymlinkEscape(root, target) {
  const base = path.resolve(root);
  const absolute = resolveInside(base, target, 'Target');
  let current = base;
  for (const segment of path.relative(base, absolute).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      if ((await fs.lstat(current)).isSymbolicLink()) throw new Error(`Symlinked target is not allowed: ${current}.`);
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      throw error;
    }
  }
}

export async function writeAtomic(file, value, options = {}) {
  const target = path.resolve(file);
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const temporary = `${target}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const handle = await fs.open(temporary, 'wx', options.mode || 0o600);
  try {
    await handle.writeFile(Buffer.isBuffer(value) || typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
    if (options.fsync !== false) await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temporary, target);
  await fs.chmod(target, options.mode || 0o600);
  return target;
}

export async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error?.code === 'ENOENT') return fallback; throw error; }
}

export async function walkFiles(root, options = {}) {
  const output = [];
  const extensions = new Set(options.extensions || []);
  const maxFiles = parseInteger(options.maxFiles, 100000, { min: 1 });
  async function visit(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (output.length >= maxFiles) throw new RangeError(`File scan exceeds ${maxFiles} entries.`);
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && (!extensions.size || extensions.has(path.extname(entry.name)))) output.push(file);
    }
  }
  try { await visit(root); }
  catch (error) { if (error?.code !== 'ENOENT') throw error; }
  return output.sort();
}

export async function importFresh(file) {
  const stat = await fs.stat(file);
  const url = pathToFileURL(file);
  url.searchParams.set('v', `${stat.mtimeMs}-${stat.size}`);
  return import(url.href);
}

export function bindingExists(app, name) {
  for (const target of [app, app?.container].filter(Boolean)) {
    for (const method of ['has', 'bound']) {
      try { if (target?.[method]?.(name)) return true; } catch {}
    }
    for (const mapName of ['instances', 'bindings', 'services']) {
      try { if (target?.[mapName] instanceof Map && target[mapName].has(name)) return true; } catch {}
    }
  }
  return false;
}

export function bindService(app, name, value) {
  const target = app?.container || app;
  if (!target) return false;
  if (bindingExists(app, name)) return true;
  for (const action of [
    () => target.instance?.(name, value),
    () => target.singleton?.(name, () => value),
    () => target.bind?.(name, () => value),
    () => target.set?.(name, value),
  ]) {
    try {
      const result = action();
      if (bindingExists(app, name) || result !== undefined) return true;
    } catch {}
  }
  return false;
}

export function tagService(app, binding, ...tags) {
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.tag !== 'function') continue;
    try { target.tag(binding, ...tags.flat().map(String)); return true; } catch {}
  }
  return false;
}

export function resolveService(app, name, fallback = null, options = {}) {
  if (options.passive === true && !bindingExists(app, name)) return fallback;
  for (const target of [app, app?.container].filter(Boolean)) {
    for (const method of ['resolve', 'make', 'get']) {
      try {
        if (typeof target?.[method] === 'function') {
          const value = target[method](name);
          if (value != null) return value;
        }
      } catch {}
    }
  }
  return fallback;
}

export function inspectBinding(app, name) {
  return {
    name,
    bound: bindingExists(app, name),
    owner: (() => {
      for (const target of [app, app?.container].filter(Boolean)) {
        try {
          const owner = target.bindingOwner?.(name);
          if (owner) return owner;
        } catch {}
      }
      return null;
    })(),
  };
}

export function commandArgument(input, name, fallback = undefined) {
  try {
    const value = input?.argument?.(name);
    if (value !== undefined) return value;
  } catch {}
  return input?.arguments?.[name] ?? input?.args?.[name] ?? input?.[name] ?? fallback;
}

export function commandOption(input, name, fallback = undefined) {
  try {
    const value = input?.option?.(name);
    if (value !== undefined) return value;
  } catch {}
  return input?.options?.[name] ?? input?.[name] ?? fallback;
}

export function parseJson(value, fallback = null) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'object') return value;
  return JSON.parse(String(value));
}

export function pascalCase(value) {
  const words = String(value || '').split(/[^A-Za-z0-9]+/u).filter(Boolean);
  const result = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
  if (!result || !/^[A-Za-z]/u.test(result)) throw new TypeError(`Name [${value}] cannot be converted to a class identifier.`);
  return result;
}

export function kebabCase(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/gu, '$1-$2')
    .replace(/[^A-Za-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .toLowerCase();
}

export function camelCase(value) {
  const name = pascalCase(value);
  return name.charAt(0).toLowerCase() + name.slice(1);
}
