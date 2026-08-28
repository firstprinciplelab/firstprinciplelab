'use strict';

import { createHash, randomUUID } from 'node:crypto';

export function clone(value) {
  return value == null ? value : structuredClone(value);
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

export function sha256(value) {
  const input = Buffer.isBuffer(value) || value instanceof Uint8Array
    ? value
    : Buffer.from(typeof value === 'string' ? value : stableStringify(value));
  return createHash('sha256').update(input).digest('hex');
}

export function notificationId(prefix = 'fpl-notification') {
  return `${prefix}-${randomUUID()}`;
}

export function deterministicId(prefix, input, length = 28) {
  return `${String(prefix)}-${sha256(input).slice(0, Math.max(12, Number(length) || 28))}`;
}

export function nowIso(clock = Date) {
  const value = typeof clock?.now === 'function' ? clock.now() : Date.now();
  return new Date(value).toISOString();
}

export function uniqueStrings(input = []) {
  return [...new Set((Array.isArray(input) ? input : [input])
    .map((value) => String(value || '').trim())
    .filter(Boolean))];
}

export function dateValue(value, fallback = 0) {
  const result = Date.parse(String(value || ''));
  return Number.isFinite(result) ? result : fallback;
}

export function safeError(error) {
  return deepFreeze({
    name: String(error?.name || 'Error'),
    code: error?.code == null ? null : String(error.code),
    message: String(error?.message || error || 'Unknown notification error').slice(0, 1_024),
    retryable: error?.retryable === true,
  });
}

export function normalizeOutboxStatus(value) {
  return String(value || '').trim().toLowerCase().replace(/_/g, '-');
}

export function sleep(ms, signal = null) {
  const duration = Math.max(0, Number(ms) || 0);
  if (!duration) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || abortError());
    const timer = setTimeout(done, duration);
    timer.unref?.();
    function done() {
      cleanup();
      resolve();
    }
    function aborted() {
      clearTimeout(timer);
      cleanup();
      reject(signal.reason || abortError());
    }
    function cleanup() { signal?.removeEventListener?.('abort', aborted); }
    signal?.addEventListener?.('abort', aborted, { once: true });
  });
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]));
}

function abortError() {
  return Object.assign(new Error('Operation aborted.'), { name: 'AbortError', code: 'ABORT_ERR' });
}
