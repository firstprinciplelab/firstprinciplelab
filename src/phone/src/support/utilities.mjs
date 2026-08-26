'use strict';

import { createHash, randomUUID } from 'node:crypto';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepMerge(base, patch) {
  if (!isPlainObject(base)) return cloneValue(patch);
  const out = cloneValue(base);
  if (!isPlainObject(patch)) return out;
  for (const [key, value] of Object.entries(patch)) {
    if (BLOCKED.has(key)) continue;
    if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
    else out[key] = cloneValue(value);
  }
  return out;
}

export function cloneValue(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof URL) return new URL(value.href);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(cloneValue(item, seen));
    return out;
  }
  if (!isPlainObject(value)) return value;
  const out = Object.create(Object.getPrototypeOf(value));
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED.has(key)) out[key] = cloneValue(item, seen);
  }
  return out;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function parseDuration(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  return Math.round(amount * ({ ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit] || 1));
}

export function parseBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function sleep(ms, signal) {
  const delay = Math.max(0, Number(ms) || 0);
  if (signal?.aborted) return Promise.reject(signal.reason || new Error('Operation aborted'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, delay);
    function done() { cleanup(); resolve(); }
    function aborted() { cleanup(); reject(signal.reason || new Error('Operation aborted')); }
    function cleanup() { clearTimeout(timer); signal?.removeEventListener?.('abort', aborted); }
    signal?.addEventListener?.('abort', aborted, { once: true });
  });
}

export function safeCall(fn, args = [], onError = null) {
  if (typeof fn !== 'function') return undefined;
  try { return fn(...args); }
  catch (error) { onError?.(error); return undefined; }
}

export async function safeCallAsync(fn, args = [], onError = null) {
  if (typeof fn !== 'function') return undefined;
  try { return await fn(...args); }
  catch (error) { onError?.(error); return undefined; }
}

export function normalizeName(value) { return String(value || '').trim().toLowerCase(); }
export function unique(values) { return Array.from(new Set((values || []).filter((value) => value != null))); }
export function createId(prefix = 'ph') { return `${prefix}_${randomUUID()}`; }
export function fingerprint(value) { return createHash('sha256').update(String(value)).digest('hex').slice(0, 24); }
export function nowMs(clock = Date) { return typeof clock.now === 'function' ? clock.now() : Date.now(); }

export function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value));
}

export function nullObject(value = {}) {
  const out = Object.create(null);
  for (const [key, item] of Object.entries(value || {})) if (!BLOCKED.has(key)) out[key] = item;
  return out;
}
