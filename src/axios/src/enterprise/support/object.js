'use strict';

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function deepMerge(base, ...overlays) {
  let output = isPlainObject(base) ? { ...base } : {};
  for (const overlay of overlays) {
    if (!isPlainObject(overlay)) continue;
    for (const [key, value] of Object.entries(overlay)) {
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else if (Array.isArray(value)) output[key] = value.slice();
      else output[key] = value;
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

export function structuredCloneSafe(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch {}
  }
  if (Array.isArray(value)) return value.map(structuredCloneSafe);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, structuredCloneSafe(child)]));
  return value;
}

export function getPath(object, path, fallback = undefined) {
  if (!object || !path) return fallback;
  let cursor = object;
  for (const segment of String(path).split('.')) {
    if (cursor == null || !Object.prototype.hasOwnProperty.call(cursor, segment)) return fallback;
    cursor = cursor[segment];
  }
  return cursor === undefined ? fallback : cursor;
}

export function omitUndefined(object) {
  return Object.fromEntries(Object.entries(object || {}).filter(([, value]) => value !== undefined));
}

export function once(fn) {
  let called = false;
  let result;
  return (...args) => {
    if (called) return result;
    called = true;
    result = fn(...args);
    return result;
  };
}

export function safeInteger(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export function finiteNumber(value, fallback, min = Number.NEGATIVE_INFINITY, max = Number.POSITIVE_INFINITY) {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
}
