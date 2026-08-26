// src/live/src/util/stableStringify.js
'use strict';

function isPlainObject(x) {
  if (!x || typeof x !== 'object') return false;
  const p = Object.getPrototypeOf(x);
  return p === Object.prototype || p === null;
}

function deepSort(value) {
  if (Array.isArray(value)) return value.map(deepSort);

  if (isPlainObject(value)) {
    const out = Object.create(null);
    const keys = Object.keys(value).sort();
    for (const k of keys) out[k] = deepSort(value[k]);
    return out;
  }

  // leave Dates/Maps/etc as-is (JSON.stringify will handle or drop)
  return value;
}

export function stableStringify(value) {
  return JSON.stringify(deepSort(value));
}
