'use strict';

import { BLOCKED_KEYS, boundedInteger, safeEqual } from '../support/safe.js';

export { safeEqual as constantTimeEqual };

const SENSITIVE = /password|passwd|pwd|secret|token|authorization|api[-_]?key|private[-_]?key|passphrase|credential|cookie|signature/i;

/**
 * Produce a bounded, getter-safe, JSON-friendly redacted snapshot.
 * The key budget is shared across the entire object graph and repeated references
 * are treated as repeated values rather than false cycles.
 */
export function redact(value, options = {}, state = null) {
  const settings = state?.settings || Object.freeze({
    maxDepth: boundedInteger(options.maxDepth, 16, 1, 256),
    maxKeys: boundedInteger(options.maxKeys, 2_048, 1, 10_000_000),
    maxStringBytes: boundedInteger(options.maxStringBytes, 4_096, 0, 16 * 1024 * 1024),
    replacement: String(options.replacement || '[redacted]'),
    keys: new Set((options.keys || []).map(String)),
  });
  const current = state || {
    settings,
    seen: new WeakSet(),
    budget: { keys: 0 },
    depth: 0,
  };

  if (typeof value === 'string') return truncateString(value, settings.maxStringBytes);
  if (value == null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return `[bytes:${value.byteLength}]`;
  if (value instanceof ArrayBuffer) return `[bytes:${value.byteLength}]`;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof URL) return value.href;
  if (current.depth >= settings.maxDepth) return '[depth-limit]';
  if (current.seen.has(value)) return '[circular]';

  current.seen.add(value);
  const output = Array.isArray(value) ? [] : Object.create(null);
  const next = { ...current, depth: current.depth + 1 };

  try {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        if (!consumeKey(current, settings.maxKeys)) {
          output.push('[truncated]');
          break;
        }
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        const child = descriptor && 'value' in descriptor ? descriptor.value : '[accessor]';
        output.push(redact(child, options, next));
      }
      return output;
    }

    for (const key of Object.keys(value)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (!consumeKey(current, settings.maxKeys)) {
        output.$truncated = true;
        break;
      }
      if (SENSITIVE.test(key) || settings.keys.has(key)) {
        output[key] = settings.replacement;
        continue;
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      const child = descriptor && 'value' in descriptor ? descriptor.value : '[accessor]';
      output[key] = redact(child, options, next);
    }
    return output;
  } finally {
    current.seen.delete(value);
  }
}

export function safeJsonParse(value, fallback = null, options = {}) {
  const text = String(value ?? '');
  if (Buffer.byteLength(text) > Number(options.maxBytes || 16 * 1024 * 1024)) return fallback;
  try {
    return JSON.parse(text, (key, child) => BLOCKED_KEYS.has(key) ? undefined : child);
  } catch {
    return fallback;
  }
}

export const safeJson = safeJsonParse;
export const timingSafeStringEqual = safeEqual;

function truncateString(value, maxBytes) {
  if (maxBytes <= 0) return value.length ? '…' : value;
  if (Buffer.byteLength(value) <= maxBytes) return value;
  let output = '';
  let bytes = 0;
  for (const symbol of value) {
    const size = Buffer.byteLength(symbol);
    if (bytes + size > maxBytes) break;
    output += symbol;
    bytes += size;
  }
  return `${output}…`;
}

function consumeKey(state, maximum) {
  state.budget.keys++;
  return state.budget.keys <= maximum;
}
