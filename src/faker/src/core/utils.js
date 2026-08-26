'use strict';

import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { FakerAbortError, FakerConfigurationError } from './errors.js';

export const now = () => performance.now();

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function clampInt(value, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

export function clampNumber(value, fallback, min = -Infinity, max = Infinity) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function getPath(object, path, fallback = undefined) {
  if (!path) return object;
  const parts = Array.isArray(path) ? path : String(path).split('.').filter(Boolean);
  let current = object;

  for (const part of parts) {
    if (part === '__proto__' || part === 'prototype' || part === 'constructor') return fallback;
    if (current == null || !Object.prototype.hasOwnProperty.call(Object(current), part)) return fallback;
    current = current[part];
  }

  return current === undefined ? fallback : current;
}

export function setPath(object, path, value) {
  const parts = Array.isArray(path) ? path : String(path).split('.').filter(Boolean);
  if (!parts.length) throw new FakerConfigurationError('setPath requires a non-empty path.');

  let current = object;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (part === '__proto__' || part === 'prototype' || part === 'constructor') {
      throw new FakerConfigurationError(`Unsafe object path segment: ${part}`);
    }
    if (!isPlainObject(current[part])) current[part] = {};
    current = current[part];
  }
  current[parts.at(-1)] = value;
  return object;
}

export function deepMerge(base, overlay) {
  if (!isPlainObject(base)) return structuredCloneSafe(overlay);
  if (!isPlainObject(overlay)) return structuredCloneSafe(base);

  const out = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
    else if (Array.isArray(value)) out[key] = value.slice();
    else out[key] = value;
  }
  return out;
}

export function structuredCloneSafe(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch {}
  }
  if (value == null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(structuredCloneSafe);
  const out = {};
  for (const [key, item] of Object.entries(value)) out[key] = structuredCloneSafe(item);
  return out;
}

export function stableStringify(value) {
  const seen = new WeakSet();
  const walk = (input) => {
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) return '[Circular]';
    seen.add(input);
    if (Array.isArray(input)) return input.map(walk);
    const out = {};
    for (const key of Object.keys(input).sort()) out[key] = walk(input[key]);
    return out;
  };
  return JSON.stringify(walk(value));
}

export function hashText(value, length = 16) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, length);
}

export function slugify(value, separator = '-') {
  const sep = String(separator || '-');
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, sep)
    .replace(new RegExp(`${escapeRegExp(sep)}{2,}`, 'g'), sep)
    .replace(new RegExp(`^${escapeRegExp(sep)}|${escapeRegExp(sep)}$`, 'g'), '');
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function ensureNotAborted(signal) {
  if (signal?.aborted) throw new FakerAbortError(undefined, { cause: signal.reason });
}

export function immediate() {
  return new Promise((resolve) => setImmediate(resolve));
}

export function normalizeCount(value, fallback = 1, max = 10_000_000) {
  return clampInt(value, fallback, 0, max);
}

export function byteSizeOf(value) {
  if (value == null) return 4;
  if (Buffer.isBuffer(value)) return value.byteLength;
  if (value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 0; }
}

export function normalizeMethodPath(path) {
  return String(path ?? '')
    .trim()
    .replace(/[/:]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.|\.$/g, '');
}

export function resolveCallable(root, path) {
  const normalized = normalizeMethodPath(path);
  const parts = normalized.split('.').filter(Boolean);
  if (!parts.length) return null;

  let parent = root;
  for (let i = 0; i < parts.length - 1; i++) parent = parent?.[parts[i]];
  const key = parts.at(-1);
  const fn = parent?.[key];
  if (typeof fn !== 'function') return null;
  return fn.bind(parent);
}

export function redactObject(value, sensitiveKeys = /password|secret|token|authorization|cookie|card|account/i) {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactObject(item, sensitiveKeys));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = sensitiveKeys.test(key) ? '[redacted]' : redactObject(item, sensitiveKeys);
  }
  return out;
}
