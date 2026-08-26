'use strict';

// src/cache/support/clone.js

function isClonePrimitive(value) {
  return value == null || typeof value !== 'object';
}

export function cloneCacheValue(value) {
  if (isClonePrimitive(value)) return value;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (ArrayBuffer.isView(value)) return new value.constructor(value);
  if (value instanceof ArrayBuffer) return value.slice(0);

  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch {}
  }

  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  if (seen.has(value)) return value;
  seen.add(value);

  try { Object.freeze(value); } catch { return value; }

  for (const key of Object.keys(value)) {
    try { deepFreeze(value[key], seen); } catch {}
  }

  return value;
}

export function prepareForCacheSet(value, options = {}) {
  return options.cloneOnSet ? cloneCacheValue(value) : value;
}

export function prepareForCacheGet(value, options = {}) {
  let out = options.cloneOnGet ? cloneCacheValue(value) : value;
  if (options.freezeOnGet) out = deepFreeze(out);
  return out;
}
