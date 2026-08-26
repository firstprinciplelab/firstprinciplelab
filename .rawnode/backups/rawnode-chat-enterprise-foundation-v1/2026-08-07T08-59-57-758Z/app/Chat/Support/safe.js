'use strict';

import { createHash, randomUUID } from 'node:crypto';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SENSITIVE = /(?:authorization|cookie|password|secret|token|credential|private[_-]?key|api[_-]?key|session)/iu;

export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function nullableText(value, maximum = 4_096) {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text.slice(0, maximum) : null;
}

export function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

export function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function publicId(prefix = 'chat') {
  return `${prefix}:${randomUUID()}`;
}

export function cloneSafe(value, options = {}, seen = new WeakSet(), depth = 0) {
  const maximumDepth = boundedInteger(options.maximumDepth, 10, 1, 64);
  const maximumKeys = boundedInteger(options.maximumKeys, 2_048, 1, 100_000);
  const maximumArray = boundedInteger(options.maximumArray, 2_048, 1, 100_000);
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.slice(0, options.maximumString || 64 * 1024);
  if (typeof value === 'bigint') return String(value);
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `[Buffer ${value.byteLength} bytes]`;
  if (typeof value !== 'object') return String(value);
  if (depth >= maximumDepth) return '[Maximum depth]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, maximumArray).map((entry) => cloneSafe(entry, options, seen, depth + 1));
  const output = Object.create(null);
  let count = 0;
  for (const [key, entry] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key) || count >= maximumKeys) continue;
    output[key] = SENSITIVE.test(key) ? '[REDACTED]' : cloneSafe(entry, options, seen, depth + 1);
    count++;
  }
  return output;
}

export function safeError(error, options = {}) {
  if (!error) return null;
  const output = {
    name: nullableText(error.name, 128) || 'Error',
    code: nullableText(error.code, 128),
    message: nullableText(error.message || error, 4_096) || 'Unknown error',
    status: Number.isInteger(error.status) ? error.status : null,
    retryable: error.retryable === true,
    at: Date.now(),
  };
  if (options.includeStack === true && typeof error.stack === 'string') output.stack = error.stack.slice(0, 16 * 1024);
  return Object.freeze(output);
}

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

export function safeLog(logger, level, message, details = null) {
  const target = logger?.[level] || logger?.log;
  if (typeof target !== 'function') return false;
  try { target.call(logger, message, details == null ? undefined : cloneSafe(details)); return true; } catch { return false; }
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object' || value instanceof Date || Buffer.isBuffer(value)) return value;
  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (BLOCKED_KEYS.has(key)) continue;
    output[key] = sortValue(value[key]);
  }
  return output;
}
