'use strict';

function isObject(value) { return value !== null && typeof value === 'object'; }
function isPlainObject(value) {
  if (!isObject(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepClone(value, seen = new WeakMap()) {
  if (!isObject(value)) return value;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (seen.has(value)) return seen.get(value);
  if (typeof value.clone === 'function' && !isPlainObject(value)) {
    try { return value.clone(); } catch {}
  }
  if (Array.isArray(value)) {
    const output = new Array(value.length); seen.set(value, output);
    for (let i = 0; i < value.length; i++) output[i] = deepClone(value[i], seen);
    return output;
  }
  if (value instanceof Map) {
    const output = new Map(); seen.set(value, output);
    for (const [k, v] of value) output.set(deepClone(k, seen), deepClone(v, seen));
    return output;
  }
  if (value instanceof Set) {
    const output = new Set(); seen.set(value, output);
    for (const v of value) output.add(deepClone(v, seen));
    return output;
  }
  if (!isPlainObject(value)) return value;
  const output = Object.create(Object.getPrototypeOf(value)); seen.set(value, output);
  for (const key of Reflect.ownKeys(value)) output[key] = deepClone(value[key], seen);
  return output;
}

export function deepEqual(a, b, seen = new WeakMap()) {
  if (Object.is(a, b)) return true;
  if (!isObject(a) || !isObject(b)) return false;
  if (Buffer.isBuffer(a) || Buffer.isBuffer(b)) return Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.equals(b);
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (a instanceof RegExp || b instanceof RegExp) return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags;
  if (typeof a.equals === 'function') { try { return a.equals(b); } catch {} }
  const prior = seen.get(a); if (prior === b) return true; seen.set(a, b);
  const aKeys = Reflect.ownKeys(a); const bKeys = Reflect.ownKeys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !deepEqual(a[key], b[key], seen)) return false;
  }
  return true;
}

export function getPath(object, path, fallback = undefined) {
  if (!path) return object;
  let value = object;
  for (const segment of String(path).split('.')) {
    if (value == null || !Object.prototype.hasOwnProperty.call(Object(value), segment)) return fallback;
    value = value[segment];
  }
  return value;
}

export function setPath(object, path, value) {
  const parts = String(path).split('.');
  let cursor = object;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (!isPlainObject(cursor[key]) && !Array.isArray(cursor[key])) cursor[key] = {};
    cursor = cursor[key];
  }
  cursor[parts.at(-1)] = value;
  return object;
}

export function deletePath(object, path) {
  const parts = String(path).split('.');
  let cursor = object;
  for (let i = 0; i < parts.length - 1; i++) {
    cursor = cursor?.[parts[i]];
    if (!isObject(cursor)) return false;
  }
  return delete cursor[parts.at(-1)];
}

export function changedPaths(current, original, prefix = '', output = []) {
  if (deepEqual(current, original)) return output;
  if (!isPlainObject(current) || !isPlainObject(original)) {
    if (prefix) output.push(prefix);
    return output;
  }
  const keys = new Set([...Object.keys(current), ...Object.keys(original)]);
  for (const key of keys) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (deepEqual(current[key], original[key])) continue;
    if (isPlainObject(current[key]) && isPlainObject(original[key])) changedPaths(current[key], original[key], path, output);
    else output.push(path);
  }
  return output;
}
