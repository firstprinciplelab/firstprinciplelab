'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { mkdir, rename, writeFile } = require('node:fs/promises');

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
function isPlainObject(value) { if (!value || typeof value !== 'object' || Array.isArray(value)) return false; const prototype = Object.getPrototypeOf(value); return prototype === Object.prototype || prototype === null; }
function cloneSafe(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  const output = Array.isArray(value) ? [] : Object.create(null); seen.set(value, output);
  for (const [key, item] of Object.entries(value)) if (!BLOCKED_KEYS.has(key)) output[key] = cloneSafe(item, seen);
  return output;
}
function deepMerge(base, overlay) { const output = isPlainObject(base) ? { ...base } : {}; for (const [key, value] of Object.entries(isPlainObject(overlay) ? overlay : {})) { if (BLOCKED_KEYS.has(key) || value === undefined) continue; output[key] = isPlainObject(value) && isPlainObject(output[key]) ? deepMerge(output[key], value) : Array.isArray(value) ? value.map((item) => cloneSafe(item)) : value; } return output; }
function stableValue(value, seen = new WeakSet()) {
  if (value === undefined) return { $type: 'undefined' };
  if (typeof value === 'bigint') return { $type: 'bigint', value: String(value) };
  if (typeof value === 'function') return { $type: 'function', name: value.name || 'anonymous' };
  if (typeof value === 'symbol') return { $type: 'symbol', value: value.description || '' };
  if (typeof value === 'number' && !Number.isFinite(value)) return { $type: 'number', value: String(value) };
  if (value == null || typeof value !== 'object') return value;
  if (value instanceof Date) return { $type: 'date', value: value.toISOString() };
  if (value instanceof RegExp) return { $type: 'regexp', source: value.source, flags: value.flags };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { $type: 'bytes', value: Buffer.from(value).toString('base64') };
  if (seen.has(value)) throw new TypeError('Circular value cannot be canonicalized.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => stableValue(item, seen));
    const output = Object.create(null);
    for (const key of Object.keys(value).filter((entry) => !BLOCKED_KEYS.has(entry)).sort()) output[key] = stableValue(value[key], seen);
    return output;
  } finally { seen.delete(value); }
}
function stableStringify(value, spacing = 0) { return JSON.stringify(stableValue(value), null, spacing); }
function sha256(value) { return crypto.createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : stableStringify(value)).digest('hex'); }
function byteLength(value) { return Buffer.isBuffer(value) ? value.byteLength : Buffer.byteLength(typeof value === 'string' ? value : stableStringify(value)); }
function safeError(error) { return error ? { name: error.name || 'Error', code: error.code || null, status: Number.isInteger(error.status) ? error.status : null, message: error.message || String(error) } : null; }
function inside(root, candidate) { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
function resolveInside(root, candidate, label = 'Path') { const base = path.resolve(root); const absolute = path.resolve(base, String(candidate)); if (!inside(base, absolute)) throw Object.assign(new Error(`${label} resolves outside the configured root.`), { code: 'VALIDATOR_PATH_OUTSIDE_ROOT', details: { root: base, candidate, absolute } }); return absolute; }
async function atomicWrite(file, content, mode = 0o600) { const absolute = path.resolve(file); await mkdir(path.dirname(absolute), { recursive: true }); const temporary = `${absolute}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`; await writeFile(temporary, content, { encoding: 'utf8', mode }); await rename(temporary, absolute); return absolute; }
function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function bind(app, key, value, kind = 'singleton') { if (kind === 'instance' && typeof app?.instance === 'function') return app.instance(key, value); if (kind === 'singleton' && typeof app?.singleton === 'function') return app.singleton(key, typeof value === 'function' ? value : () => value); if (typeof app?.bind === 'function') return app.bind(key, typeof value === 'function' ? value : () => value); if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, typeof value === 'function' ? value : () => value); throw new TypeError(`Application container cannot bind [${key}].`); }
function tag(app, key, ...tags) { try { app?.container?.tag?.(key, ...tags); return true; } catch { return false; } }
module.exports = { BLOCKED_KEYS, isPlainObject, cloneSafe, deepMerge, stableValue, stableStringify, sha256, byteLength, safeError, inside, resolveInside, atomicWrite, safeResolve, bind, tag };
