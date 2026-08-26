'use strict';

import {
  EditorPayloadTooLargeError,
  EditorValidationError,
} from './EditorError.js';

export const DEFAULT_EDITOR_LIMITS = Object.freeze({
  maxRequestBytes: 2 * 1024 * 1024,
  maxOperationBytes: 512 * 1024,
  maxDocumentBytes: 5 * 1024 * 1024,
  maxBlockBytes: 256 * 1024,
  maxBlocks: 2_000,
  maxTextBytes: 1 * 1024 * 1024,
  maxCodeBytes: 2 * 1024 * 1024,
  maxTitleBytes: 16 * 1024,
  maxUrlBytes: 16 * 1024,
  maxMetaBytes: 256 * 1024,
  maxMetaKeys: 1_024,
  maxMetaDepth: 16,
  maxArrayItems: 10_000,
  maxObjectKeys: 10_000,
  maxBatchOperations: 256,
  maxRealtimePacketBytes: 512 * 1024,
  maxRealtimeQueueBytes: 2 * 1024 * 1024,
  maxRealtimeQueueItems: 1_000,
  maxHistoryPageSize: 500,
  maxReplayOperations: 1_000,
  renderBudgetMs: 6,
});

export function finiteInt(value, fallback, options = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const out = Math.trunc(n);
  const min = options.min ?? Number.MIN_SAFE_INTEGER;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  return Math.max(min, Math.min(max, out));
}

export function utf8Bytes(value) {
  if (value == null) return 0;
  if (typeof Buffer !== 'undefined' && Buffer?.byteLength) {
    if (Buffer.isBuffer?.(value)) return value.length;
    if (value instanceof Uint8Array) return value.byteLength;
    if (typeof value === 'string') return Buffer.byteLength(value, 'utf8');
  }
  return new TextEncoder().encode(String(value)).byteLength;
}

export function jsonBytes(value) {
  try {
    return utf8Bytes(JSON.stringify(value));
  } catch (error) {
    throw new EditorValidationError('Editor payload must be JSON serializable.', {
      code: 'EDITOR_NOT_SERIALIZABLE',
      cause: error,
    });
  }
}

export function assertBytes(value, maxBytes, label = 'payload') {
  if (!Number.isFinite(Number(maxBytes)) || Number(maxBytes) <= 0) return 0;
  const bytes = typeof value === 'string' || value instanceof Uint8Array
    ? utf8Bytes(value)
    : jsonBytes(value);

  if (bytes > Number(maxBytes)) {
    throw new EditorPayloadTooLargeError(`${label} exceeds the configured size limit.`, {
      details: { label, bytes, maxBytes: Number(maxBytes) },
    });
  }

  return bytes;
}

export function assertCount(value, max, label = 'items') {
  const count = Array.isArray(value) ? value.length : Number(value || 0);
  if (Number.isFinite(Number(max)) && Number(max) >= 0 && count > Number(max)) {
    throw new EditorValidationError(`${label} exceeds the configured item limit.`, {
      code: 'EDITOR_ITEM_LIMIT_EXCEEDED',
      details: { label, count, max: Number(max) },
    });
  }
  return count;
}

export function throwIfAborted(signal, message = 'Editor operation aborted.') {
  if (!signal?.aborted) return;
  const error = signal.reason instanceof Error ? signal.reason : new Error(message);
  error.code ||= 'EDITOR_ABORTED';
  error.statusCode ||= 499;
  throw error;
}

export async function cooperativeYield(options = {}) {
  throwIfAborted(options.signal);
  await new Promise((resolve) => {
    if (typeof setImmediate === 'function') setImmediate(resolve);
    else setTimeout(resolve, 0);
  });
  throwIfAborted(options.signal);
}

export function createBudget(options = {}) {
  const budgetMs = Math.max(1, finiteInt(options.budgetMs, 6, { min: 1, max: 1_000 }));
  const now = typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => Date.now();
  let startedAt = now();

  return {
    expired() {
      return now() - startedAt >= budgetMs;
    },
    reset() {
      startedAt = now();
    },
    async yield(signal) {
      await cooperativeYield({ signal });
      startedAt = now();
    },
  };
}
