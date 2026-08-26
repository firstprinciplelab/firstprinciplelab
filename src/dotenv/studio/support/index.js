'use strict';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  access,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ENVIRONMENT_STUDIO_VERSION = '1.0.1';
export const ENVIRONMENT_STUDIO_SCHEMA_VERSION = 1;
export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
export const SECRET_KEY_RE = /(?:secret|token|password|passwd|private|credential|api[_-]?key|app[_-]?key|jwt|auth|cookie|session|signing|pepper)/i;

export function bool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}

export function integer(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const source = String(value ?? '').trim();
  if (!/^[+-]?\d+$/.test(source)) return fallback;
  const parsed = Number(source);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  return [...new Set(String(value).split(',').map((item) => item.trim()).filter(Boolean))];
}

export function pascal(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
}

export function kebab(value = '') {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function stableValue(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') {
    if (typeof value === 'bigint') return String(value);
    return value;
  }
  if (seen.has(value)) throw new TypeError('Circular value cannot be serialized.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => stableValue(item, seen));
    if (value instanceof Date) return value.toISOString();
    const output = {};
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key)) continue;
      const item = value[key];
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
      output[key] = stableValue(item, seen);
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
  const bytes = Buffer.isBuffer(value)
    ? value
    : Buffer.from(typeof value === 'string' ? value : stableJson(value));
  return createHash('sha256').update(bytes).digest('hex');
}

export function token(bytes = 24) {
  return randomBytes(bytes).toString('base64url');
}

export function secureEqual(left, right) {
  const a = Buffer.from(String(left ?? ''));
  const b = Buffer.from(String(right ?? ''));
  return a.length === b.length && timingSafeEqual(a, b);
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
  for (const name of Array.isArray(names) ? names : [names]) {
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
  return false;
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
  const inspectable = [app, app?.container].some((target) => typeof target?.keysTagged === 'function');
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.tag !== 'function') continue;
    try {
      target.tag(String(name), String(tag));
      if (!inspectable || tagApplied(app, String(name), String(tag))) return true;
    } catch {}
  }
  return false;
}

export function registerNamespace(app, name, metadata) {
  for (const target of [app, app?.container].filter(Boolean)) {
    if (typeof target.consoleNamespace === 'function') {
      try { target.consoleNamespace(name, metadata); return true; } catch {}
    }
    const registry = resolveService(target, 'console.namespaces', null);
    if (registry?.register) {
      try { registry.register(name, metadata); return true; } catch {}
    }
  }
  return false;
}

export function safeRelative(relative) {
  const value = String(relative ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
  if (!value || value.includes(String.fromCharCode(0))) throw new TypeError('A safe relative path is required.');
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
  for (const part of path.relative(base, path.resolve(target)).split(path.sep).filter(Boolean)) {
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
      if (error.code !== 'ENOENT') throw error;
      break;
    }
  }
}

export async function walkFiles(root, roots, { extensions = ['.js', '.mjs'], maxFiles = 4096 } = {}) {
  const output = [];
  async function visit(relative) {
    if (output.length >= maxFiles) return;
    const absolute = within(root, relative);
    if (!(await exists(absolute))) return;
    const info = await lstat(absolute);
    if (info.isSymbolicLink()) { await assertNoSymlinkEscape(root, absolute); return; }
    if (info.isFile()) {
      if (extensions.includes(path.extname(absolute))) output.push(relative.replaceAll(path.sep, '/'));
      return;
    }
    for (const entry of (await readdir(absolute, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      await visit(path.join(relative, entry.name));
    }
  }
  for (const relative of roots) await visit(relative);
  return output;
}

export async function importFresh(file) {
  return import(`${pathToFileURL(file).href}?rn_env_studio=${Date.now()}`);
}

export async function atomicWrite(file, content, { mode = 0o600 } = {}) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp-${process.pid}-${token(4)}`;
  await writeFile(temporary, content, { mode, flag: 'wx' });
  await rename(temporary, file);
}

export function parseEnvText(text, source = null) {
  const entries = [];
  const duplicates = [];
  const seen = new Map();
  const lines = String(text ?? '').split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (seen.has(key)) duplicates.push({ key, previousLine: seen.get(key), line: index + 1, source });
    seen.set(key, index + 1);
    entries.push({ key, line: index + 1, source, valueHash: digest(match[2]), secretLike: SECRET_KEY_RE.test(key) });
  }
  return { entries, duplicates };
}

export async function fileMode(file) {
  try { return (await stat(file)).mode & 0o777; } catch { return null; }
}
