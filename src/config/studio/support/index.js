'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONFIG_STUDIO_VERSION = '1.0.1';
export const UNSAFE_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function assertPlainObject(value, label = 'Value') {
  if (!isPlainObject(value)) throw new TypeError(`${label} must be a plain object.`);
  for (const key of Object.keys(value)) {
    if (UNSAFE_SEGMENTS.has(key)) throw new TypeError(`${label} contains unsafe key [${key}].`);
  }
  return value;
}

export function assertSafePath(value, label = 'Config path') {
  const input = String(value ?? '').trim();
  if (!input || !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(input)) {
    throw new TypeError(`${label} [${input}] is invalid.`);
  }
  for (const segment of input.split('.')) {
    if (UNSAFE_SEGMENTS.has(segment)) throw new TypeError(`${label} contains unsafe segment [${segment}].`);
  }
  return input;
}

export function cloneSafe(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Circular values are not supported.');
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const entry of value) out.push(cloneSafe(entry, seen));
    return out;
  }
  if (!isPlainObject(value)) {
    if (typeof value.toJSON === 'function') return cloneSafe(value.toJSON(), seen);
    throw new TypeError(`Unsupported object type [${value.constructor?.name || 'Object'}].`);
  }
  const out = Object.create(null);
  seen.set(value, out);
  for (const [key, child] of Object.entries(value)) {
    if (UNSAFE_SEGMENTS.has(key)) throw new TypeError(`Unsafe key [${key}] is not allowed.`);
    out[key] = cloneSafe(child, seen);
  }
  return out;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function stableNormalize(value, seen = new WeakSet()) {
  if (value === undefined) return { $undefined: true };
  if (typeof value === 'bigint') return { $bigint: String(value) };
  if (typeof value === 'function') return { $function: value.name || 'anonymous' };
  if (typeof value === 'symbol') return { $symbol: String(value.description || '') };
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Circular values cannot be serialized.');
  seen.add(value);
  if (Buffer.isBuffer(value)) return { $buffer: value.toString('base64') };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Array.isArray(value)) return value.map((entry) => stableNormalize(entry, seen));
  const out = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (UNSAFE_SEGMENTS.has(key)) continue;
    out[key] = stableNormalize(value[key], seen);
  }
  return out;
}

export function stableStringify(value, space = 0) {
  return JSON.stringify(stableNormalize(value), null, space);
}

export function sha256(value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

export function hmacSha256(key, value) {
  return crypto.createHmac('sha256', Buffer.from(String(key))).update(Buffer.from(String(value))).digest('hex');
}

export function safeEqualHex(left, right) {
  if (!/^[a-f0-9]+$/i.test(String(left)) || !/^[a-f0-9]+$/i.test(String(right))) return false;
  const a = Buffer.from(String(left), 'hex');
  const b = Buffer.from(String(right), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1','true','yes','on','enabled'].includes(normalized)) return true;
  if (['0','false','no','off','disabled'].includes(normalized)) return false;
  return fallback;
}

export function parseInteger(value, fallback = 0, { min = -Infinity, max = Infinity } = {}) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return Math.min(max, Math.max(min, value));
  const input = String(value ?? '').trim();
  if (!/^[+-]?\d+$/.test(input)) return fallback;
  const parsed = Number(input);
  return Number.isSafeInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export function parseDuration(value, fallback = null) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const factors = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return Math.round(Number(match[1]) * factors[(match[2] || 'ms').toLowerCase()]);
}

export function parseBytes(value, fallback = null) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value));
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|kib|mib|gib)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const factors = { b:1, kb:1000, mb:1000000, gb:1000000000, kib:1024, mib:1048576, gib:1073741824 };
  return Math.floor(Number(match[1]) * factors[(match[2] || 'b').toLowerCase()]);
}

export function getPath(source, dottedPath, fallback = undefined) {
  let current = source;
  for (const segment of assertSafePath(dottedPath).split('.')) {
    if (current == null || !Object.hasOwn(current, segment)) return fallback;
    current = current[segment];
  }
  return current;
}

export function setPath(source, dottedPath, value) {
  assertPlainObject(source, 'Config source');
  const parts = assertSafePath(dottedPath).split('.');
  let current = source;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const segment = parts[index];
    if (!isPlainObject(current[segment])) current[segment] = Object.create(null);
    current = current[segment];
  }
  current[parts.at(-1)] = cloneSafe(value);
  return source;
}

export function unsetPath(source, dottedPath) {
  assertPlainObject(source, 'Config source');
  const parts = assertSafePath(dottedPath).split('.');
  let current = source;
  for (let index = 0; index < parts.length - 1; index += 1) {
    current = current?.[parts[index]];
    if (!isPlainObject(current)) return false;
  }
  return delete current[parts.at(-1)];
}

export function flattenObject(source, prefix = '', output = Object.create(null)) {
  if (!isPlainObject(source)) return output;
  for (const [key, value] of Object.entries(source)) {
    if (UNSAFE_SEGMENTS.has(key)) continue;
    const current = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value)) flattenObject(value, current, output);
    else output[current] = value;
  }
  return output;
}

function applicationPath(app, name) {
  try {
    let value = app?.[name];
    if (typeof value === 'function') value = value.call(app);
    return typeof value === 'string' && value.trim() ? value : null;
  } catch { return null; }
}

export function rootOf(app = null, fallback = process.cwd()) {
  for (const candidate of [applicationPath(app,'rootPath'), applicationPath(app,'basePath'), applicationPath(app,'path'), fallback]) {
    if (candidate) return path.resolve(candidate);
  }
  return path.resolve(fallback);
}

export function resolveInside(root, candidate, label = 'Path') {
  const base = path.resolve(root);
  const absolute = path.resolve(base, String(candidate));
  const relative = path.relative(base, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`${label} escapes the application root.`);
  return absolute;
}

export async function assertNoSymlinkEscape(root, target) {
  const base = path.resolve(root);
  const absolute = path.resolve(target);
  const relative = path.relative(base, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Target escapes the application root.');
  let current = base;
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      const info = await fs.lstat(current);
      if (info.isSymbolicLink()) {
        const real = await fs.realpath(current);
        const check = path.relative(base, real);
        if (check.startsWith('..') || path.isAbsolute(check)) throw new Error(`Symlink [${current}] escapes the application root.`);
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      break;
    }
  }
}

export async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error?.code === 'ENOENT') return fallback; throw error; }
}

export async function writeAtomic(file, value, { mode = 0o600, fsync = true } = {}) {
  const target = path.resolve(file);
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const temp = `${target}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const data = typeof value === 'string' || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`;
  const handle = await fs.open(temp, 'wx', mode);
  try { await handle.writeFile(data); if (fsync) await handle.sync(); }
  finally { await handle.close(); }
  await fs.rename(temp, target);
  await fs.chmod(target, mode);
  return target;
}

export async function walkFiles(root, options = {}) {
  const output = [];
  const extensions = new Set(options.extensions || []);
  const maxFiles = Math.max(1, Number(options.maxFiles) || 100000);
  async function visit(directory) {
    let entries;
    try { entries = await fs.readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error?.code === 'ENOENT') return; throw error; }
    for (const entry of entries) {
      if (output.length >= maxFiles) throw new RangeError(`File scan exceeds ${maxFiles} entries.`);
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && (!extensions.size || extensions.has(path.extname(entry.name)))) output.push(absolute);
    }
  }
  await visit(root);
  return output.sort();
}

export async function importFresh(file) {
  const info = await fs.stat(file);
  const url = pathToFileURL(file);
  url.searchParams.set('v', `${info.mtimeMs}-${info.size}`);
  return import(url.href);
}

export function redact(value, sensitivePaths = [], replacement = '[REDACTED]') {
  let clone;
  try { clone = cloneSafe(value); } catch { return replacement; }
  const paths = new Set(sensitivePaths.map(String));
  function visit(node, prefix = '') {
    if (!node || typeof node !== 'object') return;
    for (const key of Object.keys(node)) {
      const current = prefix ? `${prefix}.${key}` : key;
      if (paths.has(current) || /(?:secret|token|password|credential|private[_-]?key|api[_-]?key|hmac|signature)/i.test(key)) node[key] = replacement;
      else visit(node[key], current);
    }
  }
  visit(clone);
  return clone;
}

export function resolveService(app, name, fallback = null) {
  for (const target of [app, app?.container].filter(Boolean)) {
    for (const method of ['resolve','make','get']) {
      try {
        if (typeof target?.[method] === 'function') {
          const value = target[method](name);
          if (value !== undefined && value !== null) return value;
        }
      } catch {}
    }
  }
  return fallback;
}

export function hasService(app, name) {
  for (const target of [app, app?.container].filter(Boolean)) {
    for (const method of ['has','bound']) {
      try { if (typeof target?.[method] === 'function' && target[method](name)) return true; } catch {}
    }
  }
  return false;
}

export function bindValue(app, name, value) {
  if (hasService(app, name)) return false;
  const target = app?.container || app;
  if (typeof app?.instance === 'function') app.instance(name, value);
  else if (typeof target?.instance === 'function') target.instance(name, value);
  else if (typeof app?.singleton === 'function') app.singleton(name, () => value);
  else if (typeof target?.singleton === 'function') target.singleton(name, () => value);
  else throw new Error(`Application container cannot bind [${name}].`);
  return true;
}

export function bindSingleton(app, name, factory) {
  if (hasService(app, name)) return false;
  const target = app?.container || app;
  if (typeof app?.singleton === 'function') app.singleton(name, factory);
  else if (typeof target?.singleton === 'function') target.singleton(name, factory);
  else if (typeof app?.bind === 'function') app.bind(name, factory);
  else if (typeof target?.bind === 'function') target.bind(name, factory);
  else throw new Error(`Application container cannot bind [${name}].`);
  return true;
}

export function tagBinding(app, name, ...tags) {
  const target = app?.container || app;
  for (const tag of tags.flat().filter(Boolean)) {
    try {
      if (typeof app?.tag === 'function') app.tag(name, tag);
      else target?.tag?.(name, tag);
    } catch {}
  }
}

export function commandArgument(input, name, fallback = undefined) {
  try { if (typeof input?.argument === 'function') { const value = input.argument(name); if (value !== undefined) return value; } } catch {}
  return input?.arguments?.[name] ?? input?.args?.[name] ?? input?.[name] ?? fallback;
}

export function commandOption(input, name, fallback = undefined) {
  try { if (typeof input?.option === 'function') { const value = input.option(name); if (value !== undefined) return value; } } catch {}
  return input?.options?.[name] ?? input?.options?.[name.replaceAll('-', '_')] ?? input?.[name] ?? fallback;
}

export function scalar(value) {
  if (value === undefined) return undefined;
  const input = String(value);
  if (input === 'true') return true;
  if (input === 'false') return false;
  if (input === 'null') return null;
  if (/^[+-]?\d+$/.test(input)) { const n = Number(input); if (Number.isSafeInteger(n)) return n; }
  if (/^[+-]?(?:\d+\.\d+|\d+e[+-]?\d+)$/i.test(input)) { const n = Number(input); if (Number.isFinite(n)) return n; }
  try { if (/^[\[{]/.test(input.trim())) return JSON.parse(input); } catch {}
  return input;
}
