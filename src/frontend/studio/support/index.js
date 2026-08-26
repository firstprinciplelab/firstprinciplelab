'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
export const FRONTEND_SOURCE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.json', '.rnv', '.md', '.css']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}

export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) return fallback;
  return Math.min(maximum, Math.max(minimum, number));
}

export function csv(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.flatMap((item) => String(item).split(',')).map((item) => item.trim()).filter(Boolean))];
}

export function normalizePath(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
}

export function inside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function resolveInside(root, value) {
  const base = path.resolve(root);
  const candidate = path.resolve(base, String(value || '.'));
  if (!inside(base, candidate)) throw frontendError('Frontend path escapes the application root.', 'FRONTEND_PATH_ESCAPE', { root: base, candidate });
  return candidate;
}

export function safeRelative(root, absolute) {
  if (!inside(root, absolute)) throw frontendError('Frontend path is outside the application root.', 'FRONTEND_PATH_ESCAPE', { root, absolute });
  return normalizePath(path.relative(root, absolute));
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function stableStringify(value, space = 0) {
  const seen = new WeakSet();
  const normalize = (input) => {
    if (input === undefined) return null;
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) throw frontendError('Circular frontend data cannot be serialized.', 'FRONTEND_CIRCULAR_DATA');
    seen.add(input);
    let output;
    if (Array.isArray(input)) output = input.map(normalize);
    else {
      output = Object.create(null);
      for (const key of Object.keys(input).sort()) {
        if (BLOCKED_KEYS.has(key)) continue;
        output[key] = normalize(input[key]);
      }
    }
    seen.delete(input);
    return output;
  };
  return JSON.stringify(normalize(value), null, space);
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  return JSON.parse(stableStringify(value));
}

export function frontendError(message, code = 'FRONTEND_STUDIO_ERROR', details = null, cause = undefined) {
  const error = new Error(String(message), cause ? { cause } : undefined);
  error.name = 'FrontendStudioError';
  error.code = code;
  if (details) error.details = details;
  return error;
}

export async function walkFiles(root, options = {}) {
  const base = path.resolve(root);
  const output = [];
  const maxFiles = boundedInteger(options.maxFiles, 20_000, 1, 1_000_000);
  const extensions = options.extensions || FRONTEND_SOURCE_EXTENSIONS;
  const ignored = new Set(options.ignored || ['node_modules', '.git', '.rawnode']);

  const visit = async (directory) => {
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error?.code === 'ENOENT') return; throw error; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (ignored.has(entry.name)) continue;
      if (output.length >= maxFiles) throw frontendError(`Frontend file limit exceeded: ${maxFiles}`, 'FRONTEND_FILE_LIMIT');
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && (!extensions || extensions.has(path.extname(entry.name).toLowerCase()))) output.push(absolute);
    }
  };
  await visit(base);
  return output;
}

export async function readText(file, fallback = null) {
  try { return await readFile(file, 'utf8'); }
  catch (error) { if (error?.code === 'ENOENT') return fallback; throw error; }
}

export async function fileSnapshot(root, absolute, options = {}) {
  const content = await readFile(absolute);
  return deepFreeze({
    path: safeRelative(root, absolute),
    bytes: content.byteLength,
    sha256: sha256(content),
    extension: path.extname(absolute).toLowerCase(),
    ...(options.includeContent ? { content: content.toString('utf8') } : {}),
  });
}

export async function importFresh(file) {
  const absolute = path.resolve(file);
  const info = await stat(absolute);
  return await import(`${pathToFileURL(absolute).href}?mtime=${Math.trunc(info.mtimeMs)}&v=${randomUUID()}`);
}

export async function assertNoSymlinkEscape(root, candidate) {
  const base = await realpath(root);
  const absolute = resolveInside(base, candidate);
  let current = path.dirname(absolute);
  while (inside(base, current)) {
    try {
      const actual = await realpath(current);
      if (!inside(base, actual)) throw frontendError('Frontend path traverses a symlink outside the application root.', 'FRONTEND_SYMLINK_ESCAPE', { current, actual });
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    if (current === base) break;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return absolute;
}

export function extractImports(source = '') {
  const imports = [];
  const pattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;
  for (let match; (match = pattern.exec(source));) imports.push(match[1]);
  return [...new Set(imports)];
}

export function maskUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.username) url.username = '***';
    if (url.password) url.password = '***';
    for (const key of [...url.searchParams.keys()]) {
      if (/token|secret|key|signature|credential/i.test(key)) url.searchParams.set(key, '[REDACTED]');
    }
    return url.toString();
  } catch { return String(value || ''); }
}

export function redact(value, depth = 0) {
  if (depth > 16) return '[DEPTH_LIMIT]';
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (!isPlainObject(value)) return value;
  const output = Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = /password|secret|token|cookie|authorization|credential|private.?key|api.?key/i.test(key)
      ? '[REDACTED]'
      : redact(item, depth + 1);
  }
  return output;
}

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export async function safeResolveAsync(app, key, fallback = null) {
  try {
    if (typeof app?.resolveAsync === 'function') return await app.resolveAsync(key);
    if (typeof app?.container?.resolveAsync === 'function') return await app.container.resolveAsync(key);
    return safeResolve(app, key, fallback);
  } catch { return fallback; }
}

export function normalizeIdentifier(value, fallback = 'frontend') {
  const source = String(value || fallback).trim();
  const normalized = source
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  if (!normalized) throw frontendError('Frontend identifier is empty.', 'FRONTEND_IDENTIFIER_INVALID', { value });
  return normalized;
}

export function className(value, fallback = 'Frontend') {
  return normalizeIdentifier(value, fallback).split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join('');
}

export function camelName(value, fallback = 'frontend') {
  const pascal = className(value, fallback);
  return pascal[0].toLowerCase() + pascal.slice(1);
}

export function nowIso() { return new Date().toISOString(); }
