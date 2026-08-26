'use strict';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { access, lstat, mkdir, open, readFile, readdir, realpath, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const LIVE_STUDIO_VERSION = '1.0.4';
export const LIVE_STUDIO_SCHEMA_VERSION = 1;

export function bool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
}

export function integer(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function parseDuration(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
  const match = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/);
  if (!match) return fallback;
  const units = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return Math.max(0, Number(match[1]) * units[match[2]]);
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
    return value;
  }
  if (seen.has(value)) throw new TypeError('Circular value cannot be serialized.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
    if (value instanceof Date) return value.toISOString();
    const output = {};
    for (const key of Object.keys(value).sort()) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
      const entry = value[key];
      if (typeof entry === 'function' || typeof entry === 'symbol' || entry === undefined) continue;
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
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : stableJson(value));
  return createHash('sha256').update(bytes).digest('hex');
}

export function token(bytes = 24) {
  return randomBytes(bytes).toString('base64url');
}

export function secureEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  return left.length === right.length && timingSafeEqual(left, right);
}

function readApplicationPath(app, key) {
  if (!app) return null;

  let value;
  try {
    value = app[key];
  } catch {
    return null;
  }

  if (typeof value === 'function') {
    try {
      value = value.call(app);
    } catch {
      return null;
    }
  }

  return typeof value === 'string' && value.trim() ? value : null;
}

export function rootOf(app = null, fallback = process.cwd()) {
  const candidates = [
    readApplicationPath(app, 'basePath'),
    readApplicationPath(app, 'rootPath'),
    readApplicationPath(app, 'path'),
    readApplicationPath(app, 'root'),
    fallback,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return path.resolve(candidate);
  }

  return path.resolve(fallback);
}

export function containerOf(app = null) {
  return app?.container || app?.app || app || null;
}

export function resolveService(app, names, fallback = null) {
  const candidates = Array.isArray(names) ? names : [names];
  const targets = [app, app?.container].filter(Boolean);
  for (const name of candidates) {
    for (const target of targets) {
      for (const method of ['resolve', 'make', 'get']) {
        try {
          if (typeof target?.[method] === 'function') {
            const value = target[method](name);
            if (value != null) return value;
          }
        } catch {}
      }
      try {
        if (target && Object.prototype.hasOwnProperty.call(target, name)) return target[name];
      } catch {}
    }
  }
  return fallback;
}

function bindingExists(target, name) {
  for (const method of ['has', 'bound']) {
    try {
      if (typeof target?.[method] === 'function' && target[method](name)) return true;
    } catch {}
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
      // RawNode's V1 compatibility container intentionally returns undefined
      // from bind()/singleton()/instance(). Verify the registry instead of
      // treating that legacy return value as a failed bind.
      if (bindingExists(target, name)) return true;
      if (result !== false && result !== undefined) return true;
    } catch {}
  }

  try {
    target[name] = value;
    return target[name] === value;
  } catch {
    return false;
  }
}

function normalizeTagValues(value) {
  return [...new Set((Array.isArray(value) ? value : [value])
    .flat(Infinity)
    .map((entry) => String(entry ?? '').trim())
    .filter(Boolean))];
}

function canInspectTags(app) {
  return [app, app?.container].some((target) => typeof target?.keysTagged === 'function');
}

function tagApplied(app, name, tag) {
  for (const target of [app, app?.container].filter(Boolean)) {
    try {
      const keys = target?.keysTagged?.(tag);
      if (Array.isArray(keys) && keys.includes(name)) return true;
    } catch {}
  }
  return false;
}

export function tagService(app, name, tag = 'console.command') {
  const names = normalizeTagValues(name);
  const tags = normalizeTagValues(tag);
  if (!names.length || !tags.length) return false;

  const inspectable = canInspectTags(app);
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.tag !== 'function') continue;

    // Canonical RawNode contract: tag(binding, ...tags). Do not pass [binding]
    // first: the current ServiceContainer accepts any Map key, so an array is
    // silently tagged as an object and Console cannot discover the binding.
    try {
      for (const binding of names) target.tag(binding, ...tags);
      if (!inspectable || names.every((binding) => tags.every((entry) => tagApplied(app, binding, entry)))) {
        return true;
      }
    } catch {}

    // Compatibility fallback for historical adapters that implement
    // tag(bindings[], tag). Verification prevents a silent false-positive.
    try {
      for (const entry of tags) target.tag(names, entry);
      if (!inspectable || names.every((binding) => tags.every((entry) => tagApplied(app, binding, entry)))) {
        return true;
      }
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

export async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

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
        if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) {
          throw new Error(`Symlink escapes application root: ${current}`);
        }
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
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, file);
}

export async function readJson(file, fallback = null) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

export async function listFiles(root, { extensions = null, ignored = [] } = {}) {
  const output = [];
  const base = path.resolve(root);
  async function visit(directory) {
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || ignored.includes(entry.name)) continue;
      const full = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await visit(full);
      else if (!extensions || extensions.some((extension) => entry.name.endsWith(extension))) output.push(full);
    }
  }
  await visit(base);
  return output;
}

export async function importFresh(file) {
  const info = await stat(file);
  return import(`${pathToFileURL(file).href}?v=${info.mtimeMs}-${info.size}`);
}

const SECRET_PATTERN = /(secret|password|token|authorization|cookie|signature|private.?key|verification.?code)/i;
export function redact(value, { depth = 0, maxDepth = 8 } = {}) {
  if (depth > maxDepth) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 100).map((entry) => redact(entry, { depth: depth + 1, maxDepth }));
  if (!value || typeof value !== 'object') return value;
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = SECRET_PATTERN.test(key) ? '[REDACTED]' : redact(entry, { depth: depth + 1, maxDepth });
  }
  return output;
}

export function freeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const entry of Object.values(value)) freeze(entry);
  return Object.freeze(value);
}
