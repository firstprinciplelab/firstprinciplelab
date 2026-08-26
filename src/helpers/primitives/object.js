'use strict';
import { BLOCKED_KEYS, cloneSafe, deepFreeze, isPlainObject, stableStringify, stableValue } from '../support/safe.js';

export function parseDataPath(path, options = {}) {
  if (Array.isArray(path)) return validateParts(path, options);
  if (path == null || path === '') return [];
  const source = String(path); const maxBytes = Number(options.maxPathBytes || 4096);
  if (Buffer.byteLength(source) > maxBytes) throw Object.assign(new RangeError(`Data path exceeds ${maxBytes} bytes.`), { code: 'HELPER_PATH_BYTES' });
  const parts = []; let token = ''; let quote = null; let escaped = false;
  const push = () => { if (token.length) { parts.push(token); token = ''; } };
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (escaped) { token += char; escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; else token += char; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '.' || char === '[' || char === ']') { push(); continue; }
    token += char;
  }
  push(); return validateParts(parts, options);
}
function validateParts(parts, options = {}) {
  const maxDepth = Number(options.maxDepth || 64); if (parts.length > maxDepth) throw Object.assign(new RangeError(`Data path depth exceeds ${maxDepth}.`), { code: 'HELPER_PATH_DEPTH' });
  return parts.map((part) => { const key = String(part); if ((options.blockedKeys || BLOCKED_KEYS).has?.(key) || BLOCKED_KEYS.has(key)) throw Object.assign(new TypeError(`Unsafe data path segment '${key}'.`), { code: 'HELPER_PATH_UNSAFE' }); return key; });
}
export function dataGet(target, path, fallback = undefined, options = {}) {
  const parts = parseDataPath(path, options); let current = target;
  const missing = () => typeof fallback === 'function' ? fallback() : fallback;
  for (const part of parts) {
    if (current == null) return missing();
    const object = Object(current);
    const descriptor = Object.getOwnPropertyDescriptor(object, part);
    if (!descriptor) {
      if (options.inherited !== true || !(part in object)) return missing();
      current = object[part];
      continue;
    }
    if (options.getters === 'deny' && descriptor.get) return missing();
    current = descriptor.get ? descriptor.get.call(current) : descriptor.value;
  }
  return current === undefined ? missing() : current;
}
export function dataHas(target, path, options = {}) { const missing = Symbol('missing'); return dataGet(target, path, missing, options) !== missing; }
export function dataSet(target, path, value, options = {}) {
  const parts = parseDataPath(path, options); if (!parts.length) return value;
  const output = options.immutable ? cloneSafe(target ?? {}, { cycle: 'preserve' }) : (target ?? {}); let current = output;
  for (let index = 0; index < parts.length - 1; index++) {
    const key = parts[index]; const nextKey = parts[index + 1];
    const descriptor = Object.getOwnPropertyDescriptor(Object(current), key);
    const existing = descriptor && 'value' in descriptor ? descriptor.value : null;
    if (!existing || typeof existing !== 'object') {
      current[key] = /^\d+$/.test(nextKey) ? [] : Object.create(null);
    }
    current = current[key];
  }
  current[parts.at(-1)] = value; return output;
}
export function dataForget(target, path, options = {}) {
  const parts = parseDataPath(path, options); if (!parts.length || target == null) return options.immutable ? cloneSafe(target) : target;
  const output = options.immutable ? cloneSafe(target, { cycle: 'preserve' }) : target; let current = output;
  for (let index = 0; index < parts.length - 1; index++) {
    if (!current || typeof current !== 'object') return output;
    const descriptor = Object.getOwnPropertyDescriptor(current, parts[index]);
    if (!descriptor || !('value' in descriptor) || !descriptor.value || typeof descriptor.value !== 'object') return output;
    current = descriptor.value;
  }
  delete current[parts.at(-1)]; return output;
}
export function dataOnly(target, paths = [], options = {}) { const output = Object.create(null); for (const path of paths) if (dataHas(target, path, options)) dataSet(output, path, dataGet(target, path, undefined, options), options); return output; }
export function dataExcept(target, paths = [], options = {}) { const output = cloneSafe(target, { cycle: 'preserve' }); for (const path of paths) dataForget(output, path, options); return output; }
export function deepMerge(base, ...inputs) {
  let options = {}; if (inputs.length && isMergeOptions(inputs.at(-1))) options = inputs.pop().$mergeOptions;
  const output = isPlainObject(base) ? cloneSafe(base, { cycle: options.cycle || 'throw' }) : Object.create(null);
  const state = { depth: 0, keys: 0, maxDepth: Number(options.maxDepth || 64), maxKeys: Number(options.maxKeys || 100_000) };
  for (const input of inputs) mergeInto(output, input, options, state); return output;
}
export function mergeOptions(options = {}) { return { $mergeOptions: options }; }
function isMergeOptions(value) { return isPlainObject(value) && isPlainObject(value.$mergeOptions); }
function mergeInto(target, source, options, state) {
  if (!isPlainObject(source)) return target; if (state.depth >= state.maxDepth) throw Object.assign(new RangeError(`Merge depth exceeds ${state.maxDepth}.`), { code: 'HELPER_MERGE_DEPTH' });
  state.depth++;
  try {
    for (const key of Object.keys(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (++state.keys > state.maxKeys) throw Object.assign(new RangeError(`Merge keys exceed ${state.maxKeys}.`), { code: 'HELPER_MERGE_KEYS' });
      const descriptor = Object.getOwnPropertyDescriptor(source, key);
      if (!descriptor || !('value' in descriptor)) continue;
      const value = descriptor.value;
      if (isPlainObject(value) && isPlainObject(target[key])) target[key] = mergeInto(target[key], value, options, state);
      else if (isPlainObject(value)) target[key] = mergeInto(Object.create(null), value, options, state);
      else if (Array.isArray(value)) target[key] = options.arrays === 'concat' && Array.isArray(target[key]) ? [...target[key], ...cloneSafe(value)] : cloneSafe(value);
      else target[key] = value;
    }
  } finally { state.depth--; }
  return target;
}
export function objectMap(input, callback) { return Object.fromEntries(Object.entries(input || {}).map(([key, value]) => callback(value, key, input))); }
export function objectFilter(input, callback) { return Object.fromEntries(Object.entries(input || {}).filter(([key, value]) => callback(value, key, input))); }
export function deepEqual(left, right) { return stableStringify(left) === stableStringify(right); }
export { cloneSafe, deepFreeze, isPlainObject, stableStringify, stableValue };
export { cloneSafe as cloneData };
