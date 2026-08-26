'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as sleepTimer } from 'node:timers/promises';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SENSITIVE_KEY = /(?:password|passwd|secret|token|authorization|cookie|credential|private[_-]?key|api[_-]?key|pepper|signature)/i;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key) || value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge(value);
      else if (Array.isArray(value)) output[key] = value.map((entry) => cloneSafe(entry));
      else output[key] = value;
    }
  }
  return output;
}

export function cloneSafe(value, depth = 0, seen = new WeakMap()) {
  if (depth > 64) throw new RangeError('Safe clone depth exceeded.');
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof URL) return new URL(value.toString());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const child of value) output.push(cloneSafe(child, depth + 1, seen));
    return output;
  }
  const output = Object.create(null);
  seen.set(value, output);
  for (const [key, child] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = cloneSafe(child, depth + 1, seen);
  }
  return output;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  // Node.js Buffers and typed-array views cannot be frozen when they contain
  // elements. Treat them as immutable byte values at the contract boundary;
  // callers that need ownership isolation receive copies through cloneSafe().
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Date || value instanceof URL) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function stableStringify(value) {
  const seen = new WeakSet();
  const normalize = (input) => {
    if (input == null || typeof input !== 'object') {
      if (typeof input === 'bigint') return `${input}n`;
      return input;
    }
    if (seen.has(input)) throw new TypeError('Cannot stringify a cyclic structure.');
    seen.add(input);
    if (input instanceof Date) return input.toISOString();
    if (input instanceof URL) return input.toString();
    if (Buffer.isBuffer(input) || input instanceof Uint8Array) return Buffer.from(input).toString('base64url');
    if (Array.isArray(input)) return input.map(normalize);
    const output = {};
    for (const key of Object.keys(input).sort()) {
      if (BLOCKED_KEYS.has(key) || input[key] === undefined) continue;
      output[key] = normalize(input[key]);
    }
    return output;
  };
  return JSON.stringify(normalize(value));
}

export function sha256(value) {
  const input = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : stableStringify(value));
  return createHash('sha256').update(input).digest('hex');
}

export function randomId(prefix = 'rnms') {
  return `${prefix}_${randomUUID()}`;
}

export function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

export function integer(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function number(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

export function string(value, fallback = undefined) {
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

export function csv(value, fallback = []) {
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean);
  const normalized = string(value);
  return normalized ? normalized.split(',').map((entry) => entry.trim()).filter(Boolean) : [...fallback];
}

export function parseDurationMs(value, fallback = 0, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return bounded(value, fallback, options);
  const match = /^(-?\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const scale = ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 })[(match[2] || 'ms').toLowerCase()];
  return bounded(Number(match[1]) * scale, fallback, options);
}

export function parseBytes(value, fallback = 0, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return bounded(value, fallback, options);
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|kib|mib|gib)?$/i.exec(String(value).trim());
  if (!match) return fallback;
  const units = { b: 1, kb: 1_000, mb: 1_000_000, gb: 1_000_000_000, kib: 1_024, mib: 1_048_576, gib: 1_073_741_824 };
  return bounded(Number(match[1]) * units[(match[2] || 'b').toLowerCase()], fallback, options);
}

function bounded(value, fallback, options = {}) {
  const output = Math.trunc(Number(value));
  if (!Number.isSafeInteger(output)) return fallback;
  if (options.min != null && output < options.min) return fallback;
  if (options.max != null && output > options.max) return fallback;
  return output;
}

export function estimateBytes(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  try { return Buffer.byteLength(stableStringify(value)); }
  catch { return Number.MAX_SAFE_INTEGER; }
}

export function normalizeIdentifier(value, label = 'identifier', options = {}) {
  const normalized = string(value);
  const maxBytes = integer(options.maxBytes, 256, 1, 65_536);
  const pattern = options.pattern || /^[a-z][a-z0-9._:-]*$/i;
  if (!normalized) throw new TypeError(`${label} is required.`);
  if (Buffer.byteLength(normalized) > maxBytes) throw new RangeError(`${label} exceeds ${maxBytes} bytes.`);
  if (!pattern.test(normalized)) throw new TypeError(`${label} contains unsupported characters.`);
  return normalized;
}

export function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch { return fallback; }
}

export function safeHas(app, key) {
  try { return !!(app?.bound?.(key) || app?.has?.(key) || app?.container?.bound?.(key) || app?.container?.has?.(key)); }
  catch { return false; }
}

export function redact(value, depth = 0, seen = new WeakSet()) {
  if (depth > 10) return '[truncated]';
  if (typeof value === 'string') return value.length > 8_192 ? `${value.slice(0, 8_192)}…` : value;
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (typeof value === 'bigint') return `${value}n`;
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (Array.isArray(value)) return value.slice(0, 256).map((entry) => redact(entry, depth + 1, seen));
  const output = {};
  let count = 0;
  for (const [key, child] of Object.entries(value)) {
    if (++count > 1_024) { output.__truncated = true; break; }
    output[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(child, depth + 1, seen);
  }
  return output;
}

export function errorRecord(error, options = {}) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    status: error.status || null,
    retryable: error.retryable === true,
    delivery: error.delivery || null,
    details: options.includeDetails === true ? redact(error.details) : undefined,
  };
}

export async function sleep(ms, options = {}) {
  const duration = Math.max(0, Number(ms) || 0);
  return await sleepTimer(duration, undefined, { signal: options.signal, ref: options.ref !== false });
}

export function withTimeout(work, timeoutMs, options = {}) {
  const duration = Number(timeoutMs || 0);
  const controller = new AbortController();
  const parent = options.signal;
  let timer = null;
  let propagateAbort = null;
  let rejectAbort = null;

  const abortError = () => {
    const reason = parent?.reason;
    if (reason instanceof Error) return reason;
    return Object.assign(new Error(options.abortMessage || `${options.label || 'Operation'} was aborted.`), {
      code: options.abortCode || 'OPERATION_ABORTED',
      retryable: true,
      reason: reason ?? null,
    });
  };

  if (parent?.aborted) controller.abort(parent.reason);
  else if (parent) {
    propagateAbort = () => controller.abort(parent.reason);
    parent.addEventListener('abort', propagateAbort, { once: true });
  }

  const races = [Promise.resolve().then(() => (
    typeof work === 'function' ? work(controller.signal) : work
  ))];

  if (duration > 0) {
    races.push(new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = Object.assign(
          new Error(options.message || `${options.label || 'Operation'} exceeded ${duration}ms.`),
          { code: options.code || 'OPERATION_TIMEOUT', retryable: options.retryable !== false },
        );
        controller.abort(error);
        reject(error);
      }, duration);
      if (options.ref === false) timer.unref?.();
    }));
  }

  if (parent) {
    races.push(new Promise((_, reject) => {
      if (parent.aborted) {
        reject(abortError());
        return;
      }
      rejectAbort = () => reject(abortError());
      parent.addEventListener('abort', rejectAbort, { once: true });
    }));
  }

  return Promise.race(races).finally(() => {
    if (timer) clearTimeout(timer);
    if (parent && propagateAbort) parent.removeEventListener('abort', propagateAbort);
    if (parent && rejectAbort) parent.removeEventListener('abort', rejectAbort);
  });
}

export function semverParts(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(value || ''));
  return match ? { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) } : null;
}

export function versionsCompatible(required, actual, policy = 'major') {
  if (!required || !actual) return true;
  if (required === actual) return true;
  const left = semverParts(required); const right = semverParts(actual);
  if (!left || !right) return false;
  if (policy === 'exact') return false;
  if (policy === 'minor') return left.major === right.major && left.minor === right.minor;
  return left.major === right.major;
}
