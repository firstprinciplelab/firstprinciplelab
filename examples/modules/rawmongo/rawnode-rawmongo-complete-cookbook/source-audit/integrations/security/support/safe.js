'use strict';

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { SecurityOperationAbortedError } from './errors.js';

const SECRET_KEY = /(?:^|[_.$-])(password|passwd|secret|token|authorization|cookie|pepper|private|credential|api[_-]?key|signing[_-]?key|encryption[_-]?key|client[_-]?secret)(?:$|[_.$-])/i;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function toArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? [...value] : [value];
}

export function deepGet(value, path, fallback = undefined) {
  if (!path) return value === undefined ? fallback : value;
  const parts = Array.isArray(path) ? path : String(path).split('.').filter(Boolean);
  let cursor = value;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

export function deepMerge(...sources) {
  const output = {};
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (isPlainObject(value)) output[key] = deepMerge(value);
      else if (Array.isArray(value)) output[key] = value.map(cloneValue);
      else output[key] = value;
    }
  }
  return output;
}

export function cloneValue(value) {
  if (value == null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneValue(child)]));
  return value;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function stableValue(value, options = {}, seen = new WeakSet(), depth = 0) {
  const maxDepth = Number(options.maxDepth ?? 32);
  if (depth > maxDepth) return '[max-depth]';
  if (value == null || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `bytes:${Buffer.from(value).toString('base64url')}`;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((child) => stableValue(child, options, seen, depth + 1));
  const output = {};
  for (const key of Object.keys(value).sort()) output[key] = stableValue(value[key], options, seen, depth + 1);
  return output;
}

export function stableStringify(value, options = {}) {
  return JSON.stringify(stableValue(value, options));
}

export function sha256(value, encoding = 'hex') {
  return createHash('sha256').update(toBuffer(value)).digest(encoding);
}

export function hmacSha256(key, value, encoding = 'hex') {
  return createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest(encoding);
}

export function fingerprint(value, options = {}) {
  if (value == null || value === '') return null;
  const domain = String(options.domain || 'rawnode:security:fingerprint:v1');
  const key = options.key;
  const payload = Buffer.concat([Buffer.from(domain), Buffer.from([0]), toBuffer(value)]);
  try {
    return key ? hmacSha256(key, payload, options.encoding || 'hex') : sha256(payload, options.encoding || 'hex');
  } finally {
    payload.fill(0);
  }
}

export function safeEqual(left, right) {
  if (left == null || right == null) return false;
  const a = toBuffer(left);
  const b = toBuffer(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function randomId(prefix = 'sec') {
  try { return `${prefix}_${randomUUID()}`; }
  catch { return `${prefix}_${Date.now().toString(36)}_${randomBytes(16).toString('hex')}`; }
}

export function toBuffer(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  return Buffer.from(stableStringify(value), 'utf8');
}

export function redact(value, options = {}, state = { seen: new WeakSet(), bytes: 0 }, depth = 0, key = '') {
  const maxDepth = Math.max(1, Number(options.maxDepth ?? 16));
  const maxKeys = Math.max(1, Number(options.maxKeys ?? 2048));
  const maxStringBytes = Math.max(16, Number(options.maxStringBytes ?? 4096));
  const secretPattern = options.secretPattern || SECRET_KEY;
  const replacement = options.replacement || '[redacted]';

  if (secretPattern.test(String(key))) return replacement;
  if (depth > maxDepth) return '[max-depth]';
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') {
    const sanitized = value.replace(CONTROL, '');
    if (Buffer.byteLength(sanitized) <= maxStringBytes) return sanitized;
    return `${Buffer.from(sanitized).subarray(0, maxStringBytes).toString('utf8')}…[truncated]`;
  }
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (typeof value !== 'object') return String(value);
  if (state.seen.has(value)) return '[circular]';
  state.seen.add(value);
  if (Array.isArray(value)) return value.slice(0, maxKeys).map((child, index) => redact(child, options, state, depth + 1, String(index)));
  const output = {};
  let count = 0;
  for (const [childKey, child] of Object.entries(value)) {
    if (++count > maxKeys) { output.__truncated__ = true; break; }
    output[childKey] = redact(child, options, state, depth + 1, childKey);
  }
  return output;
}

export function safeResolve(target, key, fallback = null) {
  for (const candidate of [target, target?.container]) {
    try {
      if (typeof candidate?.tryResolve === 'function') {
        const value = candidate.tryResolve(key, fallback);
        if (value !== undefined && value !== null) return value;
      }
      if (typeof candidate?.resolve === 'function') {
        const value = candidate.resolve(key);
        if (value !== undefined && value !== null) return value;
      }
      if (typeof candidate?.get === 'function') {
        const value = candidate.get(key);
        if (value !== undefined && value !== null) return value;
      }
    } catch {}
  }
  return fallback;
}

export function safeHas(target, key) {
  for (const candidate of [target, target?.container]) {
    try {
      if (candidate?.has?.(key) || candidate?.bound?.(key)) return true;
    } catch {}
  }
  return false;
}

export async function safeCall(target, names, ...args) {
  for (const name of toArray(names)) {
    try {
      if (typeof target?.[name] === 'function') return { called: true, name, value: await target[name](...args) };
    } catch (error) { return { called: true, name, error }; }
  }
  return { called: false, name: null, value: undefined };
}

export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function boundedNumber(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Math.trunc(Number(value)));
  const match = /^([0-9]+(?:\.[0-9]+)?)(ms|s|m|h|d|w)$/i.exec(String(value).trim());
  if (!match) return fallback;
  const multipliers = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  return Math.max(0, Math.trunc(Number(match[1]) * multipliers[match[2].toLowerCase()]));
}

export function parseBytes(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (Number.isFinite(Number(value))) return Math.max(0, Math.trunc(Number(value)));
  const match = /^([0-9]+(?:\.[0-9]+)?)(b|kb|kib|mb|mib|gb|gib)$/i.exec(String(value).trim());
  if (!match) return fallback;
  const unit = match[2].toLowerCase();
  const multipliers = { b: 1, kb: 1000, kib: 1024, mb: 1_000_000, mib: 1_048_576, gb: 1_000_000_000, gib: 1_073_741_824 };
  return Math.max(0, Math.trunc(Number(match[1]) * multipliers[unit]));
}

export function currentEnvironment() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
}

export function isProduction(environment = currentEnvironment()) {
  return environment === 'production' || environment === 'prod';
}

export function nowMs(clock = null) {
  if (typeof clock?.now === 'function') return Number(clock.now());
  if (typeof clock === 'function') return Number(clock());
  return Date.now();
}

export function monotonicMs() { return performance.now(); }

export function throwIfAborted(signal, label = 'security operation') {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new SecurityOperationAbortedError(`${label} was aborted.`, { details: { reason: signal.reason ?? null } });
}

export function withTimeout(input, timeoutMs, label = 'security operation', options = {}) {
  const ms = Number(timeoutMs) || 0;
  if (ms <= 0) {
    throwIfAborted(options.signal, label);
    return Promise.resolve(input);
  }
  const signal = options.signal;
  return new Promise((resolve, reject) => {
    throwIfAborted(signal, label);
    let settled = false;
    let timer = null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      signal?.removeEventListener?.('abort', onAbort);
    };
    const finish = (method, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      method(value);
    };
    const onAbort = () => {
      try { throwIfAborted(signal, label); }
      catch (error) { finish(reject, error); }
    };
    timer = setTimeout(() => {
      const error = new Error(`${label} timed out after ${ms}ms.`);
      error.code = 'SECURITY_OPERATION_TIMEOUT';
      finish(reject, error);
    }, ms);
    timer.unref?.();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    Promise.resolve(input).then(
      (value) => finish(resolve, value),
      (error) => finish(reject, error),
    );
  });
}

export async function mapConcurrent(values, concurrency, mapper, options = {}) {
  const items = Array.from(values || []);
  const limit = Math.max(1, Math.min(items.length || 1, boundedInteger(concurrency, 8, 1, 256)));
  const output = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      throwIfAborted(options.signal, options.label || 'security batch');
      const index = cursor++;
      output[index] = await mapper(items[index], index);
      if ((index & 31) === 31) await new Promise((resolve) => setImmediate(resolve));
    }
  }));
  return output;
}

export function sanitizeIdentifier(value, fallback = 'unknown', maxBytes = 256) {
  const text = String(value ?? '').replace(CONTROL, '').trim();
  if (!text) return fallback;
  if (Buffer.byteLength(text) <= maxBytes) return text;
  return Buffer.from(text).subarray(0, maxBytes).toString('utf8');
}

export function normalizeSeverity(value = 'info') {
  const name = String(value || 'info').toLowerCase();
  return ['critical', 'high', 'medium', 'low', 'warning', 'info'].includes(name) ? name : 'info';
}

export const SEVERITY_WEIGHT = Object.freeze({ critical: 40, high: 25, medium: 12, warning: 8, low: 4, info: 0 });
