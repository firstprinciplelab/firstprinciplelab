'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const STUDIO_VERSION = '1.0.1';
export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function cloneSafe(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Circular values are not supported.');
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const entry of value) output.push(cloneSafe(entry, seen));
    return output;
  }
  if (!isPlainObject(value)) {
    if (typeof value.toJSON === 'function') return cloneSafe(value.toJSON(), seen);
    return String(value);
  }
  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, child] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) output[key] = cloneSafe(child, seen);
  }
  return output;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  if (seen.has(value)) throw new TypeError('Circular values are not supported.');
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function stableValue(value, seen = new WeakSet()) {
  if (value === undefined) return { $undefined: true };
  if (typeof value === 'bigint') return { $bigint: String(value) };
  if (typeof value === 'function') return { $function: value.name || 'anonymous' };
  if (typeof value === 'symbol') return { $symbol: String(value.description || '') };
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Circular values cannot be serialized.');
  seen.add(value);
  if (Buffer.isBuffer(value)) return { $buffer: value.toString('base64') };
  if (value instanceof Date) return { $date: value.toISOString() };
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
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

export function hmacSha256(key, value) {
  return crypto.createHmac('sha256', Buffer.from(String(key)))
    .update(Buffer.isBuffer(value) ? value : Buffer.from(String(value)))
    .digest('hex');
}

export function safeEqualHex(left, right) {
  if (!/^[a-f0-9]+$/i.test(String(left)) || !/^[a-f0-9]+$/i.test(String(right))) return false;
  const a = Buffer.from(String(left), 'hex');
  const b = Buffer.from(String(right), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function normalizeIdentifier(value, label = 'Identifier') {
  const normalized = String(value || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9]*(?:[.:-][a-z0-9]+)*$/.test(normalized)) {
    throw new TypeError(`${label} [${normalized}] is invalid.`);
  }
  return normalized;
}

export function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function parseInteger(value, fallback = 0, options = {}) {
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  const input = String(value ?? '').trim();
  if (!/^[+-]?\d+$/.test(input)) return fallback;
  const number = Number(input);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export function parseJson(value, fallback = null) {
  if (value == null || value === '') return fallback;
  if (isPlainObject(value) || Array.isArray(value)) return cloneSafe(value);
  return JSON.parse(String(value));
}

export function redact(value, extraPaths = []) {
  const sensitivePaths = new Set(extraPaths.map(String));
  const output = cloneSafe(value);
  function visit(node, prefix = '') {
    if (!node || typeof node !== 'object') return;
    for (const key of Object.keys(node)) {
      const current = prefix ? `${prefix}.${key}` : key;
      if (
        sensitivePaths.has(current)
        || /(?:secret|token|password|passwd|credential|private[_-]?key|api[_-]?key|hmac|authorization|cookie|evidence)/i.test(key)
      ) node[key] = '[REDACTED]';
      else visit(node[key], current);
    }
  }
  visit(output);
  return output;
}

function readPath(app, name) {
  try {
    let value = app?.[name];
    if (typeof value === 'function') value = value.call(app);
    return typeof value === 'string' && value.trim() ? value : null;
  } catch { return null; }
}

export function rootOf(app = null, fallback = process.cwd()) {
  return path.resolve(
    readPath(app, 'rootPath')
    || readPath(app, 'basePath')
    || readPath(app, 'path')
    || readPath(app, 'root')
    || fallback,
  );
}

export function resolveInside(root, candidate, label = 'Path') {
  const base = path.resolve(root);
  const target = path.resolve(base, candidate);
  const relative = path.relative(base, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`${label} escapes the application root.`);
  }
  return target;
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
      const stat = await fs.lstat(current);
      if (stat.isSymbolicLink()) throw new Error(`Symlinked target is not allowed: ${current}.`);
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
  const bytes = Buffer.isBuffer(value) || typeof value === 'string'
    ? value
    : `${JSON.stringify(value, null, 2)}\n`;
  const handle = await fs.open(temporary, 'wx', options.mode || 0o600);
  try {
    await handle.writeFile(bytes);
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

export async function walkFiles(directory, options = {}) {
  const output = [];
  const extensions = new Set(options.extensions || ['.js', '.mjs']);
  const maxFiles = Math.max(1, Number(options.maxFiles) || 50_000);
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      if (output.length >= maxFiles) throw new RangeError(`File scan exceeds ${maxFiles} files.`);
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
    }
  }
  try { await walk(directory); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
  return output.sort();
}

export async function importFresh(file) {
  const stat = await fs.stat(file);
  const url = pathToFileURL(file);
  url.searchParams.set('v', `${stat.mtimeMs}-${stat.size}`);
  return import(url.href);
}

export function resolveService(app, name, fallback = null) {
  for (const target of [app, app?.container].filter(Boolean)) {
    for (const method of ['resolve', 'make', 'get']) {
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

function bindingExists(target, name) {
  for (const method of ['has', 'bound']) {
    try { if (typeof target?.[method] === 'function' && target[method](name)) return true; } catch {}
  }
  for (const collection of ['instances', 'bindings', 'services']) {
    try { if (target?.[collection] instanceof Map && target[collection].has(name)) return true; } catch {}
  }
  return false;
}

export function bindService(app, name, value) {
  const target = app?.container || app;
  if (!target) return false;
  if (bindingExists(target, name)) return true;
  for (const attempt of [
    () => typeof target.instance === 'function' ? target.instance(name, value) : false,
    () => typeof target.singleton === 'function' ? target.singleton(name, () => value) : false,
    () => typeof target.bind === 'function' ? target.bind(name, () => value) : false,
    () => typeof target.set === 'function' ? target.set(name, value) : false,
  ]) {
    try {
      const result = attempt();
      if (bindingExists(target, name) || (result !== false && result !== undefined)) return true;
    } catch {}
  }
  return false;
}

export function tagService(app, binding, ...tags) {
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.tag !== 'function') continue;
    try {
      target.tag(binding, ...tags);
      return true;
    } catch {}
  }
  return false;
}

export function commandArgument(input, name, fallback = undefined) {
  try {
    if (typeof input?.argument === 'function') {
      const value = input.argument(name);
      if (value !== undefined) return value;
    }
  } catch {}
  return input?.arguments?.[name] ?? input?.args?.[name] ?? input?.[name] ?? fallback;
}

export function commandOption(input, name, fallback = undefined) {
  try {
    if (typeof input?.option === 'function') {
      const value = input.option(name);
      if (value !== undefined) return value;
    }
  } catch {}
  return input?.options?.[name] ?? input?.[name] ?? fallback;
}

export function actorId(actor) {
  return String(actor?.id || actor?.subject || actor?.name || actor || '').trim();
}

export async function callFirst(targets, methods, ...args) {
  for (const target of targets.filter(Boolean)) {
    for (const method of methods) {
      if (typeof target?.[method] !== 'function') continue;
      try { return await target[method](...args); }
      catch (error) {
        if (error?.code !== 'ERR_METHOD_NOT_IMPLEMENTED') throw error;
      }
    }
  }
  return undefined;
}
