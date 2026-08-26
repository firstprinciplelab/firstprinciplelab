'use strict';

import { createHash } from 'node:crypto';
import path from 'node:path';

export const BLOCKED_KEYS = new Set([
  '__proto__',
  'prototype',
  'constructor',
]);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function array(value) {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}

export function strings(value, maximum = 10_000) {
  const output = [];
  const seen = new Set();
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
    .map((entry) => entry[0].toUpperCase() + entry.slice(1))
    .join('');
}

export function normalizeRoutePath(value = '/') {
  let output = String(value || '/').trim() || '/';
  if (!output.startsWith('/')) output = `/${output}`;
  output = output.replace(/\/{2,}/g, '/');
  return output.length > 1 ? output.replace(/\/+$/g, '') : '/';
}

export function normalizeBasePath(value = '/') {
  return normalizeRoutePath(value);
}

export function joinRoutePath(base, child) {
  const left = normalizeBasePath(base);
  const right = String(child || '').trim();
  if (!right || right === '/') return left;
  return normalizeRoutePath(`${left === '/' ? '' : left}/${right.replace(/^\/+/, '')}`);
}

export function routeNameFromPath(value, prefix = '') {
  const pathName = normalizeRoutePath(value);
  const route = pathName === '/'
    ? 'index'
    : pathName.replace(/^\/+/, '').replace(/[:*]/g, '').replace(/\/+|[^A-Za-z0-9_.-]+/g, '.').replace(/\.+/g, '.').replace(/^\.|\.$/g, '');
  const cleanPrefix = String(prefix || '').trim().replace(/\.+$/g, '');
  return cleanPrefix ? `${cleanPrefix}.${route || 'index'}` : route || 'index';
}

export function viewNameFromPath(value, options = {}) {
  const basePath = normalizeBasePath(options.basePath || '/');
  const fullPath = normalizeRoutePath(value);
  let relative = fullPath;
  if (basePath !== '/' && (fullPath === basePath || fullPath.startsWith(`${basePath}/`))) {
    relative = fullPath.slice(basePath.length) || '/';
  }
  const segments = relative.split('/').filter(Boolean).map((entry) => kebab(entry.replace(/^:/, ''))).filter(Boolean);
  const suffix = segments.length ? segments.join('.') : 'index';
  const root = String(options.viewRoot || 'sdspa.pages').replace(/\.+$/g, '');
  const namespace = String(options.namespace || '').trim().replace(/^\.+|\.+$/g, '');
  return [root, namespace, suffix].filter(Boolean).join('.');
}

export function staticValue(Target, key, fallback = undefined) {
  try {
    return Target?.[key] === undefined ? fallback : Target[key];
  } catch {
    return fallback;
  }
}

export function declaredValue(source, Target, key) {
  if (isPlainObject(source) && Object.prototype.hasOwnProperty.call(source, key)) {
    return { declared: true, value: source[key] };
  }
  try {
    if (Target && Object.prototype.hasOwnProperty.call(Target, key)) {
      return { declared: true, value: Target[key] };
    }
  } catch {}
  return { declared: false, value: undefined };
}

export function normalizeIdentity(source, Target, kind) {
  const name = String(
    source?.name
      || staticValue(Target, 'displayName')
      || staticValue(Target, 'name')
      || Target?.name
      || kind,
  );
  const id = String(
    source?.id
      || staticValue(Target, 'id')
      || kebab(name.replace(new RegExp(`${kind}$`, 'i'), ''))
      || kind,
  );
  return {
    id,
    name,
    version: String(source?.version || staticValue(Target, 'version') || '1.0.0'),
  };
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    if (Array.isArray(value)) return value.map(clone);
    const output = Object.create(null);
    for (const [key, child] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key)) continue;
      output[key] = clone(child);
    }
    return output;
  }
}

function stableValue(value, seen = new WeakSet()) {
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (typeof value === 'symbol') return `[symbol:${value.description || ''}]`;
  if (typeof value === 'bigint') return String(value);
  if (value == null || typeof value !== 'object') {
    return typeof value === 'number' && !Number.isFinite(value) ? null : value;
  }
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return value.toString('base64');
    if (typeof value.toJSON === 'function') return stableValue(value.toJSON(), seen);
    const output = Object.create(null);
    for (const key of Object.keys(value).sort()) {
      if (BLOCKED_KEYS.has(key) || value[key] === undefined) continue;
      output[key] = stableValue(value[key], seen);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableJson(value, space = 0) {
  return JSON.stringify(stableValue(value), null, space);
}

export function fingerprint(value) {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

export function serializeFunction(value) {
  return typeof value === 'function' ? `[function:${value.name || 'anonymous'}]` : value;
}

export async function resolveProvider(provider, context, fallback = undefined) {
  if (provider === undefined) return fallback;
  return typeof provider === 'function' ? await provider(context) : provider;
}

export function safeResolve(app, names, fallback = null) {
  const list = Array.isArray(names) ? names : [names];
  for (const name of list) {
    for (const target of [app, app?.container].filter(Boolean)) {
      for (const method of ['resolve', 'make', 'get']) {
        try {
          if (typeof target?.[method] !== 'function') continue;
          const value = target[method](name);
          if (value != null) return value;
        } catch {}
      }
    }
  }
  return fallback;
}

export function appRoot(app = null) {
  for (const value of [app?.rootPath, app?.basePath, app?.path, process.cwd()]) {
    try {
      const resolved = typeof value === 'function' ? value.call(app) : value;
      if (typeof resolved === 'string' && resolved.trim()) return path.resolve(resolved);
    } catch {}
  }
  return path.resolve(process.cwd());
}

export function requestUrl(req, fallback = '/') {
  const raw = String(req?.url || req?.raw?.url || fallback || '/');
  const headers = req?.headers || {};
  const forwardedProto = String(headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (req?.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = String(headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || headers.host || 'rawnode.local';
  try {
    return new URL(raw, `${protocol}://${host}/`);
  } catch {
    return new URL(normalizeRoutePath(fallback), 'http://rawnode.local/');
  }
}

export function uniqueByIdentity(values) {
  const output = [];
  const seen = new Set();
  for (const value of values) {
    const key = typeof value === 'string'
      ? `string:${value}`
      : `object:${value?.id || value?.specifier || value?.url || stableJson(value)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(value);
  }
  return output;
}

export function sanitizeForInspection(value, options = {}, seen = new WeakSet(), depth = 0) {
  const maxDepth = Number(options.maxDepth || 20);
  const maxArray = Number(options.maxArray || 2_048);
  const maxKeys = Number(options.maxKeys || 8_192);
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (typeof value === 'symbol') return `[symbol:${value.description || ''}]`;
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (depth > maxDepth) return '[truncated]';
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.slice(0, maxArray).map((entry) => sanitizeForInspection(entry, options, seen, depth + 1));
    const output = Object.create(null);
    let count = 0;
    for (const [key, child] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key) || ++count > maxKeys) break;
      output[key] = sanitizeForInspection(child, options, seen, depth + 1);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}
