
'use strict';

import { randomUUID } from 'node:crypto';
import { setTimeout as sleepTimer } from 'node:timers/promises';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function safeClone(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(safeClone(item, seen));
    return out;
  }
  if (!isPlainObject(value)) return value;
  const out = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    out[key] = safeClone(item, seen);
  }
  return out;
}

export function deepMerge(base, override) {
  if (!isPlainObject(base)) return safeClone(override);
  const out = safeClone(base);
  if (!isPlainObject(override)) return out;
  for (const [key, value] of Object.entries(override)) {
    if (BLOCKED_KEYS.has(key)) continue;
    out[key] = isPlainObject(value) && isPlainObject(out[key])
      ? deepMerge(out[key], value)
      : safeClone(value);
  }
  return out;
}

export function getPath(object, path, fallback = undefined) {
  const parts = Array.isArray(path) ? path : String(path || '').split('.').filter(Boolean);
  let current = object;
  for (const part of parts) {
    if (current == null || BLOCKED_KEYS.has(part)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

export function parseBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function finiteInteger(value, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) return fallback;
  return number;
}

export function durationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multiplier = ({ ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 })[(match[2] || 'ms').toLowerCase()];
  return Math.max(0, amount * multiplier);
}

export function bytes(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value));
}

export function createId(prefix = 'msg') {
  return `${prefix}_${randomUUID()}`;
}

export async function sleep(ms, { signal, unref = false } = {}) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  await sleepTimer(ms, undefined, { signal, ref: !unref });
}

export function abortError(message = 'Operation aborted') {
  const error = new Error(message);
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

export function throwIfAborted(signal) {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : abortError();
}

export function combineSignals(...signals) {
  const active = signals.filter(Boolean);
  if (!active.length) return { signal: undefined, dispose() {} };
  const controller = new AbortController();
  const listeners = [];
  const abort = (signal) => {
    if (!controller.signal.aborted) controller.abort(signal.reason || abortError());
  };
  for (const signal of active) {
    if (signal.aborted) abort(signal);
    else {
      const listener = () => abort(signal);
      signal.addEventListener('abort', listener, { once: true });
      listeners.push([signal, listener]);
    }
  }
  return {
    signal: controller.signal,
    dispose() {
      for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener);
    },
  };
}

export function withDeadline(signal, timeoutMs, message = 'Operation deadline exceeded') {
  const controller = new AbortController();
  let timer = null;
  const onAbort = () => controller.abort(signal.reason || abortError());
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      const error = new Error(message);
      error.name = 'TimeoutError';
      error.code = 'PHONE_DEADLINE_EXCEEDED';
      controller.abort(error);
    }, timeoutMs);
    timer.unref?.();
  }
  return {
    signal: controller.signal,
    dispose() {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    },
  };
}

export function normalizeArray(value) {
  if (value == null || value === false) return [];
  return Array.isArray(value) ? value.filter((item) => item != null) : [value];
}

export function boundedPush(array, value, limit) {
  array.push(value);
  if (Number.isFinite(limit) && limit >= 0 && array.length > limit) {
    array.splice(0, array.length - limit);
  }
  return array;
}

export function stableStringify(value) {
  const seen = new WeakSet();
  const visit = (input) => {
    if (input == null || typeof input !== 'object') return input;
    if (seen.has(input)) return '[Circular]';
    seen.add(input);
    if (Array.isArray(input)) return input.map(visit);
    const output = {};
    for (const key of Object.keys(input).sort()) {
      if (!BLOCKED_KEYS.has(key)) output[key] = visit(input[key]);
    }
    return output;
  };
  return JSON.stringify(visit(value));
}
