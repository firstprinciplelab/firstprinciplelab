'use strict';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  access,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SDSPA_STUDIO_VERSION = '1.0.0';
export const SDSPA_STUDIO_SCHEMA_VERSION = 1;
export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SENSITIVE_KEY = /password|passwd|secret|token|cookie|authorization|credential|private.?key|signature/i;

export function bool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function integer(value, fallback, options = {}) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isSafeInteger(parsed)) return fallback;
  const minimum = options.min ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.max ?? Number.MAX_SAFE_INTEGER;
  return Math.min(maximum, Math.max(minimum, parsed));
}

export function parseDuration(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
  const match = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/);
  if (!match) return fallback;
  return Math.max(0, Number(match[1]) * ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 })[match[2]]);
}

export function array(value) {
  return value == null ? [] : (Array.isArray(value) ? value : [value]);
}

export function strings(value, options = {}) {
  const output = [];
  const seen = new Set();
  const maximum = integer(options.max, 10_000, { min: 1, max: 100_000 });
  for (const entry of array(value).flat(Infinity)) {
    const normalized = String(entry ?? '').trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    output.push(normalized);
    if (output.length >= maximum) break;
  }
  return output;
}

export function kebab(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function pascal(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
}

export function camel(value = '') {
  const output = pascal(value);
  return output ? output[0].toLowerCase() + output.slice(1) : '';
}

export function stableValue(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') {
    if (typeof value === 'bigint') return String(value);
    if (typeof value === 'number' && !Number.isFinite(value)) return null;
    return value;
  }
  if (seen.has(value)) throw new TypeError('Circular value cannot be serialized.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return value.toString('base64');
    if (typeof value.toJSON === 'function') return stableValue(value.toJSON(), seen);
    const output = {};
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key)) continue;
      const entry = value[key];
      if (entry === undefined || typeof entry === 'function' || typeof entry === 'symbol') continue;
      output[key] = stableValue(entry, seen);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableJson(value, space = 0) {
  return JSON.stringify(stableValue(value), null, space);
}

export function digest(value) {
  const input = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : stableJson(value));
  return createHash('sha256').update(input).digest('hex');
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try { return structuredClone(value); } catch { return JSON.parse(stableJson(value)); }
}

export function redact(value, options = {}, seen = new WeakSet(), key = '') {
  const maxDepth = integer(options.maxDepth, 16, { min: 1, max: 64 });
  const maxKeys = integer(options.maxKeys, 4_096, { min: 1, max: 100_000 });
  const maxArray = integer(options.maxArray, 2_048, { min: 1, max: 100_000 });
  const visit = (input, depth, name) => {
    if (SENSITIVE_KEY.test(name)) return '[redacted]';
    if (input == null || ['string', 'number', 'boolean'].includes(typeof input)) return input;
    if (typeof input === 'bigint') return String(input);
    if (depth > maxDepth) return '[truncated]';
    if (typeof input !== 'object') return undefined;
    if (seen.has(input)) return '[circular]';
    seen.add(input);
    try {
      if (Array.isArray(input)) return input.slice(0, maxArray).map((entry) => visit(entry, depth + 1, ''));
      const output = {};
      let count = 0;
      for (const [childKey, child] of Object.entries(input)) {
        if (BLOCKED_KEYS.has(childKey) || ++count > maxKeys) break;
        const normalized = visit(child, depth + 1, childKey);
        if (normalized !== undefined) output[childKey] = normalized;
      }
      return output;
    } finally {
      seen.delete(input);
    }
  };
  return deepFreeze(visit(value, 0, key));
}

function readApplicationPath(app, key) {
  if (!app) return null;
  let value;
  try { value = app[key]; } catch { return null; }
  if (typeof value === 'function') {
    try { value = value.call(app); } catch { return null; }
  }
  return typeof value === 'string' && value.trim() ? value : null;
}

export function rootOf(app = null, fallback = process.cwd()) {
  for (const candidate of [
    readApplicationPath(app, 'basePath'),
    readApplicationPath(app, 'rootPath'),
    readApplicationPath(app, 'path'),
    readApplicationPath(app, 'root'),
    fallback,
  ]) {
    if (typeof candidate === 'string' && candidate.trim()) return path.resolve(candidate);
  }
  return path.resolve(fallback);
}

export function containerOf(app = null) { return app?.container || app?.app || app || null; }

export function resolveService(app, names, fallback = null) {
  const candidates = Array.isArray(names) ? names : [names];
  for (const name of candidates) {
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
  }
  return fallback;
}

function bindingExists(target, name) {
  for (const method of ['has', 'bound']) {
    try { if (typeof target?.[method] === 'function' && target[method](name)) return true; } catch {}
  }
  for (const key of ['services', 'bindings', 'instances']) {
    try { if (target?.[key] instanceof Map && target[key].has(name)) return true; } catch {}
  }
  return false;
}

export function bindService(app, name, value, options = {}) {
  const target = containerOf(app);
  if (!target || !name) return false;
  if (bindingExists(target, name)) return true;
  const singleton = options.singleton !== false;
  const attempts = [
    () => typeof target.instance === 'function' ? target.instance(name, value) : false,
    () => singleton && typeof target.singleton === 'function' ? target.singleton(name, () => value) : false,
    () => typeof target.bind === 'function' ? target.bind(name, () => value) : false,
    () => typeof target.set === 'function' ? target.set(name, value) : false,
  ];
  for (const attempt of attempts) {
    try {
      const result = attempt();
      if (bindingExists(target, name)) return true;
      if (result !== false && result !== undefined) return true;
    } catch {}
  }
  return false;
}

function tagApplied(app, binding, tag) {
  for (const target of [app, app?.container].filter(Boolean)) {
    try {
      const keys = target?.keysTagged?.(tag);
      if (Array.isArray(keys) && keys.includes(binding)) return true;
    } catch {}
  }
  return false;
}

export function tagService(app, binding, ...tags) {
  const names = strings(binding);
  const normalizedTags = strings(tags);
  if (!names.length || !normalizedTags.length) return false;
  const inspectable = [app, app?.container].some((target) => typeof target?.keysTagged === 'function');
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.tag !== 'function') continue;
    try {
      for (const name of names) target.tag(name, ...normalizedTags);
      if (!inspectable || names.every((name) => normalizedTags.every((tag) => tagApplied(app, name, tag)))) return true;
    } catch {}
    try {
      for (const tag of normalizedTags) target.tag(names, tag);
      if (!inspectable || names.every((name) => normalizedTags.every((tag) => tagApplied(app, name, tag)))) return true;
    } catch {}
  }
  return false;
}

export function registerNamespace(app, name, metadata = {}) {
  for (const target of [app, app?.container].filter(Boolean)) {
    try {
      if (typeof target.consoleNamespace === 'function') {
        target.consoleNamespace(name, metadata);
        return true;
      }
    } catch {}
  }
  const registry = resolveService(app, ['console.namespaces'], null);
  try { if (registry?.register) { registry.register(name, metadata); return true; } } catch {}
  return false;
}

export function safeRelative(relative) {
  const normalized = String(relative ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0')) throw new TypeError('A safe relative path is required.');
  if (normalized.split('/').some((part) => !part || part === '.' || part === '..')) throw new TypeError(`Unsafe path: ${relative}`);
  return normalized;
}

export function within(root, relative) {
  const base = path.resolve(root);
  const target = path.resolve(base, safeRelative(relative));
  if (target !== base && !target.startsWith(`${base}${path.sep}`)) throw new Error(`Path escapes application root: ${relative}`);
  return target;
}

export async function exists(file) { try { await access(file); return true; } catch { return false; } }

export async function assertNoSymlinkEscape(root, target) {
  const base = path.resolve(root);
  let current = base;
  const relative = path.relative(base, path.resolve(target));
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) {
        const resolved = await realpath(current);
        if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) throw new Error(`Symlink escapes application root: ${current}`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
  }
}

export async function atomicWrite(file, content, options = {}) {
  const target = path.resolve(file);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  const handle = await open(temporary, 'wx', options.mode || 0o644);
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, target);
  return target;
}

export async function readJson(file, fallback = null) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

export async function walk(root, options = {}) {
  const output = [];
  const maximum = integer(options.maxFiles, 20_000, { min: 1, max: 200_000 });
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (output.length >= maximum) return;
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && (!options.extensions || options.extensions.some((extension) => entry.name.endsWith(extension)))) output.push(absolute);
    }
  }
  if (await exists(root)) await visit(root);
  return output;
}

export async function importFresh(file, refresh = false) {
  const info = await stat(file);
  const url = pathToFileURL(file);
  if (refresh) url.searchParams.set('v', String(info.mtimeMs));
  return import(url.href);
}

export function token(bytes = 24) { return randomBytes(bytes).toString('base64url'); }
export function secureEqual(left, right) {
  const a = Buffer.from(String(left ?? ''));
  const b = Buffer.from(String(right ?? ''));
  return a.length === b.length && timingSafeEqual(a, b);
}
