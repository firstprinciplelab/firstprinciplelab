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
  rm,
  stat,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DATA_STUDIO_VERSION = '1.0.0';
export const DATA_STUDIO_SCHEMA_VERSION = 1;
export const BLOCKED_KEYS = Object.freeze(new Set(['__proto__', 'prototype', 'constructor']));

export function bool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function integer(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function number(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  const input = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(input.map((entry) => String(entry).trim()).filter(Boolean))];
}

export function parseDuration(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
  const match = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/);
  if (!match) return fallback;
  const units = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Math.max(0, Number(match[1]) * units[match[2]]);
}

export function kebab(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function snake(value = '') { return kebab(value).replaceAll('-', '_'); }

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

export function plural(value = '') {
  const word = String(value);
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function assertSafeObject(value, label = 'value') {
  if (!isPlainObject(value)) throw new TypeError(`${label} must be a plain object.`);
  for (const key of Object.keys(value)) {
    if (BLOCKED_KEYS.has(key)) throw new TypeError(`${label} contains an unsafe key: ${key}`);
  }
  return value;
}

export function stableValue(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') {
    if (typeof value === 'bigint') return String(value);
    if (typeof value === 'function' || typeof value === 'symbol' || value === undefined) return undefined;
    return value;
  }
  if (seen.has(value)) throw new TypeError('Circular value cannot be serialized.');
  seen.add(value);
  try {
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return Buffer.from(value).toString('base64');
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
    const output = {};
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key)) continue;
      const normalized = stableValue(value[key], seen);
      if (normalized !== undefined) output[key] = normalized;
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableJson(value, space = 0) { return JSON.stringify(stableValue(value), null, space); }
export function digest(value) { return createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : stableJson(value))).digest('hex'); }
export function token(bytes = 24) { return randomBytes(bytes).toString('base64url'); }
export function secureEqual(a, b) { const left = Buffer.from(String(a ?? '')); const right = Buffer.from(String(b ?? '')); return left.length === right.length && timingSafeEqual(left, right); }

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
  for (const target of [app, app?.container].filter(Boolean)) {
    for (const name of candidates) {
      for (const method of ['resolve', 'make', 'get']) {
        try {
          if (typeof target?.[method] === 'function') {
            const value = target[method](name);
            if (value != null) return value;
          }
        } catch {}
      }
      try { if (Object.prototype.hasOwnProperty.call(target, name)) return target[name]; } catch {}
    }
  }
  return fallback;
}

function bindingExists(target, name) {
  for (const method of ['has', 'bound']) {
    try { if (typeof target?.[method] === 'function' && target[method](name)) return true; } catch {}
  }
  try {
    if (target?.services instanceof Map && target.services.has(name)) return true;
    if (target?.bindings instanceof Map && target.bindings.has(name)) return true;
    if (target?.instances instanceof Map && target.instances.has(name)) return true;
  } catch {}
  return false;
}

export function bindService(app, name, value, { singleton = true } = {}) {
  const target = containerOf(app);
  if (!target || !name) return false;
  if (bindingExists(target, name)) return true;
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
  try { target[name] = value; return target[name] === value; } catch { return false; }
}

function normalizeTagValues(value) {
  return [...new Set((Array.isArray(value) ? value : [value]).flat(Infinity).map((entry) => String(entry ?? '').trim()).filter(Boolean))];
}
function canInspectTags(app) { return [app, app?.container].some((target) => typeof target?.keysTagged === 'function'); }
function tagApplied(app, name, tag) {
  for (const target of [app, app?.container].filter(Boolean)) {
    try { const keys = target.keysTagged?.(tag); if (Array.isArray(keys) && keys.includes(name)) return true; } catch {}
  }
  return false;
}
export function tagService(app, name, ...tagsInput) {
  const names = normalizeTagValues(name);
  const tags = normalizeTagValues(tagsInput.length ? tagsInput : ['console.command']);
  if (!names.length || !tags.length) return false;
  const inspectable = canInspectTags(app);
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.tag !== 'function') continue;
    try {
      for (const binding of names) target.tag(binding, ...tags);
      if (!inspectable || names.every((binding) => tags.every((tag) => tagApplied(app, binding, tag)))) return true;
    } catch {}
    try {
      for (const tag of tags) target.tag(names, tag);
      if (!inspectable || names.every((binding) => tags.every((entry) => tagApplied(app, binding, entry)))) return true;
    } catch {}
  }
  return false;
}

export function registerNamespace(app, name, metadata) {
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.consoleNamespace === 'function') {
      try { target.consoleNamespace(name, metadata); return true; } catch {}
    }
    const registry = resolveService(target, ['console.namespaces'], null);
    if (registry?.register) {
      try { registry.register(name, metadata); return true; } catch {}
    }
  }
  return false;
}

export function safeRelative(relative) {
  const value = String(relative ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
  if (!value || value.includes('\0')) throw new TypeError('A non-empty safe relative path is required.');
  const parts = value.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) throw new TypeError(`Unsafe path: ${relative}`);
  return parts.join('/');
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
      if (error?.code !== 'ENOENT') throw error;
      break;
    }
  }
}
export async function atomicWrite(file, content, { mode = 0o644 } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp-${process.pid}-${token(6)}`;
  const handle = await open(temporary, 'wx', mode);
  try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); }
  await rename(temporary, file);
}
export async function removeTree(file) { await rm(file, { recursive: true, force: true }); }

export async function walkFiles(root, options = {}) {
  const base = path.resolve(root);
  const extensions = new Set(options.extensions || ['.js', '.mjs']);
  const ignored = new Set(options.ignored || ['node_modules', '.git', '.rawnode']);
  const limit = integer(options.limit, 20_000, { min: 1, max: 1_000_000 });
  const output = [];
  async function visit(directory) {
    if (output.length >= limit) throw new Error(`File discovery exceeded limit ${limit}.`);
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); } catch (error) { if (error?.code === 'ENOENT') return; throw error; }
    for (const entry of entries) {
      if (ignored.has(entry.name) || entry.name.startsWith('.')) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
    }
  }
  await visit(base);
  return output.sort();
}

export async function importFresh(file) {
  const info = await stat(file);
  return await import(`${pathToFileURL(file).href}?v=${info.mtimeMs}`);
}

export function redact(value, options = {}, seen = new WeakSet()) {
  const sensitive = new Set((options.keys || ['password', 'secret', 'token', 'apiKey', 'authorization', 'credential', 'uri']).map((entry) => String(entry).toLowerCase()));
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => redact(entry, options, seen));
    const output = {};
    for (const [key, entry] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key)) continue;
      const lower = key.toLowerCase();
      output[key] = [...sensitive].some((needle) => lower.includes(needle)) ? '[REDACTED]' : redact(entry, options, seen);
    }
    return output;
  } finally { seen.delete(value); }
}

export function clone(value) { return stableValue(value); }
export function humanBytes(value = 0) {
  const bytes = Math.max(0, Number(value) || 0);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0; let current = bytes;
  while (current >= 1024 && index < units.length - 1) { current /= 1024; index++; }
  return `${current.toFixed(index ? 2 : 0)} ${units[index]}`;
}

export function inputOf(value) {
  if (!value) return { _: [], options: {}, raw: null };
  if (typeof value.payload === 'function') value = value.payload();
  if (typeof value.toJSON === 'function' && !Array.isArray(value)) { try { value = { ...value.toJSON(), ...value }; } catch {} }
  const positional = Array.isArray(value._) ? value._ : Array.isArray(value.arguments) ? value.arguments : [];
  return { _: positional, options: { ...value }, raw: value };
}
export function option(input, ...names) {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(input.options, name)) return input.options[name];
    const camelName = name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    if (Object.prototype.hasOwnProperty.call(input.options, camelName)) return input.options[camelName];
  }
  return undefined;
}
export function output(io, value) {
  if (typeof io?.json === 'function') { io.json(value); return value; }
  if (typeof io?.writeJson === 'function') { io.writeJson(value); return value; }
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (typeof io?.line === 'function') io.line(text);
  else if (typeof io?.info === 'function') io.info(text);
  return value;
}
