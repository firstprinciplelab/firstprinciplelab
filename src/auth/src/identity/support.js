'use strict';

import { createHash, randomUUID } from 'node:crypto';

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|credential|private|mfa|totp|recovery/i;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function deepMerge(...sources) {
  const output = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (UNSAFE_KEYS.has(key)) continue;
      if (isPlainObject(value)) output[key] = deepMerge(isPlainObject(output[key]) ? output[key] : {}, value);
      else output[key] = Array.isArray(value) ? value.slice() : value;
    }
  }
  return output;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function cloneSafe(value, options = {}, depth = 0, seen = new WeakMap()) {
  const maxDepth = Number(options.maxDepth ?? 12);
  const maxKeys = Number(options.maxKeys ?? 2_048);
  const maxArrayItems = Number(options.maxArrayItems ?? 1_024);
  const maxStringBytes = Number(options.maxStringBytes ?? 8_192);
  const redact = options.redact !== false;
  const key = String(options.key || '');

  if (redact && SECRETISH.test(key)) return '[redacted]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') {
    if (Buffer.byteLength(value) <= maxStringBytes) return value;
    return `${Buffer.from(value).subarray(0, maxStringBytes).toString('utf8')}…`;
  }
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (depth >= maxDepth) return '[truncated]';
  if (seen.has(value)) return `[circular:${seen.get(value)}]`;
  seen.set(value, depth);

  if (Array.isArray(value)) {
    return value.slice(0, maxArrayItems).map((entry) => cloneSafe(entry, options, depth + 1, seen));
  }

  if (!isPlainObject(value)) {
    if (typeof value.toJSON === 'function') {
      try { return cloneSafe(value.toJSON(), options, depth + 1, seen); } catch {}
    }
    return String(value);
  }

  const output = Object.create(null);
  let count = 0;
  for (const [childKey, childValue] of Object.entries(value)) {
    if (UNSAFE_KEYS.has(childKey) || count++ >= maxKeys) continue;
    const next = cloneSafe(childValue, { ...options, key: childKey }, depth + 1, seen);
    if (next !== undefined) output[childKey] = next;
  }
  return output;
}

export function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isPlainObject(value)) return value;
  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) output[key] = sortValue(value[key]);
  return output;
}

export function digest(value, encoding = 'hex') {
  return createHash('sha256').update(typeof value === 'string' ? value : stableStringify(value)).digest(encoding);
}

export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function boundedNumber(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function asArray(value) {
  if (value == null || value === '') return [];
  return Array.isArray(value) ? value.slice() : String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

export function uniqueStrings(value) {
  return Object.freeze([...new Set(asArray(value).map(String).map((entry) => entry.trim()).filter(Boolean))]);
}

export function nowMs() { return Date.now(); }
export function randomId(prefix = 'identity') { return `${prefix}_${randomUUID().replaceAll('-', '')}`; }

export function remainingMs(deadline) {
  if (!deadline) return Infinity;
  const value = deadline instanceof Date ? deadline.getTime() : Number(deadline);
  return Math.max(0, value - Date.now());
}

export function createDeadline(timeoutMs = 0, parentSignal = null) {
  const duration = boundedInteger(timeoutMs, 0, 0, 86_400_000);
  const controller = new AbortController();
  let timer = null;
  const onAbort = () => controller.abort(parentSignal.reason);
  if (parentSignal?.aborted) controller.abort(parentSignal.reason);
  else parentSignal?.addEventListener?.('abort', onAbort, { once: true });
  if (duration > 0) {
    timer = setTimeout(() => {
      const error = Object.assign(new Error('Authentication operation deadline exceeded.'), {
        name: 'AuthDeadlineExceededError',
        code: 'AUTH_DEADLINE_EXCEEDED',
        status: 503,
      });
      controller.abort(error);
    }, duration);
    timer.unref?.();
  }
  return {
    signal: controller.signal,
    deadlineAt: duration ? Date.now() + duration : null,
    remaining() { return duration ? Math.max(0, this.deadlineAt - Date.now()) : Infinity; },
    abort(reason) { controller.abort(reason); },
    close() {
      if (timer) clearTimeout(timer);
      timer = null;
      parentSignal?.removeEventListener?.('abort', onAbort);
    },
  };
}

export function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw Object.assign(new Error('Authentication operation aborted.'), {
    name: 'AuthOperationAbortedError', code: 'AUTH_OPERATION_ABORTED', status: 499,
  });
}

export async function withAbort(promise, signal) {
  throwIfAborted(signal);
  if (!signal) return await promise;
  return await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener?.('abort', onAbort);
      callback(value);
    };
    const onAbort = () => finish(reject, signal.reason instanceof Error ? signal.reason : Object.assign(new Error('Authentication operation aborted.'), { code: 'AUTH_OPERATION_ABORTED', status: 499 }));
    signal.addEventListener?.('abort', onAbort, { once: true });
    Promise.resolve(promise).then((value) => finish(resolve, value), (error) => finish(reject, error));
  });
}

export function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  try {
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

export function safeHas(app, key) {
  try { if (app?.has?.(key) || app?.bound?.(key)) return true; } catch {}
  try { if (app?.container?.has?.(key) || app?.container?.bound?.(key)) return true; } catch {}
  return false;
}

export function emit(events, name, payload) {
  try {
    const result = events?.dispatch?.(name, payload) ?? events?.emit?.(name, payload);
    if (result && typeof result.then === 'function') void result.catch(() => {});
    return result;
  } catch { return false; }
}

export function normalizeIdentifier(value) {
  if (value == null || value === '') return null;
  return String(value);
}
