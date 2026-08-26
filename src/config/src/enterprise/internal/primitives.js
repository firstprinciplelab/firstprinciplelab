'use strict';

import { createHash } from 'node:crypto';

export const DANGEROUS_KEYS = Object.freeze(new Set(['__proto__', 'prototype', 'constructor']));

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function safeClone(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof Map) {
    const out = new Map();
    seen.set(value, out);
    for (const [key, entry] of value) out.set(safeClone(key, seen), safeClone(entry, seen));
    return out;
  }
  if (value instanceof Set) {
    const out = new Set();
    seen.set(value, out);
    for (const entry of value) out.add(safeClone(entry, seen));
    return out;
  }
  if (Array.isArray(value)) {
    const out = new Array(value.length);
    seen.set(value, out);
    for (let index = 0; index < value.length; index += 1) out[index] = safeClone(value[index], seen);
    return out;
  }
  const out = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, out);
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = safeClone(value[key], seen);
  }
  return out;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    let child;
    try { child = value[key]; } catch { continue; }
    deepFreeze(child, seen);
  }
  return Object.freeze(value);
}

export function stableStringify(value) {
  const seen = new WeakSet();
  function normalize(input) {
    if (input === undefined) return '[undefined]';
    if (typeof input === 'bigint') return `[bigint:${input.toString()}]`;
    if (typeof input === 'symbol') return `[symbol:${String(input.description || '')}]`;
    if (typeof input === 'function') return `[function:${input.name || 'anonymous'}]`;
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) return '[circular]';
    seen.add(input);
    if (input instanceof Date) return `[date:${input.toISOString()}]`;
    if (input instanceof RegExp) return `[regexp:${input.source}/${input.flags}]`;
    if (Buffer.isBuffer(input) || input instanceof Uint8Array) return `[bytes:${Buffer.from(input).toString('base64')}]`;
    if (Array.isArray(input)) return input.map(normalize);
    if (input instanceof Map) {
      return Array.from(input.entries())
        .map(([key, entry]) => [normalize(key), normalize(entry)])
        .sort((left, right) => JSON.stringify(left[0]).localeCompare(JSON.stringify(right[0])));
    }
    if (input instanceof Set) return Array.from(input.values()).map(normalize).sort(compareNormalized);
    const out = Object.create(null);
    for (const key of Object.keys(input).sort()) {
      if (DANGEROUS_KEYS.has(key)) continue;
      out[key] = normalize(input[key]);
    }
    return out;
  }
  return JSON.stringify(normalize(value));
}

function compareNormalized(left, right) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

export function sha256(value) {
  const input = typeof value === 'string' || Buffer.isBuffer(value) ? value : stableStringify(value);
  return createHash('sha256').update(input).digest('hex');
}

export function estimateBytes(value) {
  try { return Buffer.byteLength(stableStringify(value)); }
  catch { return 0; }
}

export function parsePath(path) {
  if (Array.isArray(path)) return path.slice();
  const input = String(path ?? '').trim();
  if (!input) return [];
  const tokens = [];
  const matcher = /(?:^|\.)([^.[\]]+)|\[(?:(\d+)|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\]/g;
  let match;
  while ((match = matcher.exec(input))) {
    const raw = match[1] ?? match[2] ?? match[3] ?? match[4];
    const token = match[2] !== undefined ? Number(raw) : String(raw).replace(/\\([\\'"\]])/g, '$1');
    if (DANGEROUS_KEYS.has(String(token))) return [];
    tokens.push(token);
  }
  if (!tokens.length && input) {
    for (const token of input.split('.').filter(Boolean)) {
      if (DANGEROUS_KEYS.has(token)) return [];
      tokens.push(token);
    }
  }
  return tokens;
}

export function pathString(tokens) {
  return parsePath(tokens).map((token, index) => {
    if (typeof token === 'number') return `[${token}]`;
    return index === 0 ? String(token) : `.${String(token)}`;
  }).join('');
}

export function getAt(root, path, fallback = undefined) {
  const tokens = parsePath(path);
  let cursor = root;
  for (const token of tokens) {
    if (cursor === null || cursor === undefined) return fallback;
    cursor = cursor[token];
  }
  return cursor === undefined ? fallback : cursor;
}

export function hasAt(root, path) {
  const tokens = parsePath(path);
  if (!tokens.length) return root !== undefined;
  let cursor = root;
  for (const token of tokens) {
    if (cursor === null || cursor === undefined || !Object.prototype.hasOwnProperty.call(Object(cursor), token)) return false;
    cursor = cursor[token];
  }
  return true;
}

export function setMutable(root, path, value) {
  const tokens = parsePath(path);
  if (!tokens.length) return value;
  let cursor = root;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const last = index === tokens.length - 1;
    if (last) {
      cursor[token] = value;
      break;
    }
    const nextToken = tokens[index + 1];
    if (cursor[token] === null || typeof cursor[token] !== 'object') cursor[token] = typeof nextToken === 'number' ? [] : Object.create(null);
    cursor = cursor[token];
  }
  return root;
}

export function deleteMutable(root, path) {
  const tokens = parsePath(path);
  if (!tokens.length) return false;
  let cursor = root;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    cursor = cursor?.[tokens[index]];
    if (cursor === null || typeof cursor !== 'object') return false;
  }
  return delete cursor[tokens[tokens.length - 1]];
}

function copyContainer(value, nextToken) {
  if (Array.isArray(value)) return value.slice();
  if (isPlainObject(value)) return { ...value };
  return typeof nextToken === 'number' ? [] : Object.create(null);
}

export function setImmutable(root, path, value) {
  const tokens = parsePath(path);
  if (!tokens.length) return safeClone(value);
  const output = copyContainer(root, tokens[0]);
  let sourceCursor = root;
  let targetCursor = output;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const last = index === tokens.length - 1;
    if (last) {
      targetCursor[token] = safeClone(value);
      break;
    }
    const sourceChild = sourceCursor && typeof sourceCursor === 'object' ? sourceCursor[token] : undefined;
    const targetChild = copyContainer(sourceChild, tokens[index + 1]);
    targetCursor[token] = targetChild;
    sourceCursor = sourceChild;
    targetCursor = targetChild;
  }
  return output;
}

export function deleteImmutable(root, path) {
  const tokens = parsePath(path);
  if (!tokens.length) return Object.create(null);
  if (!hasAt(root, tokens)) return root;
  const output = copyContainer(root, tokens[0]);
  let sourceCursor = root;
  let targetCursor = output;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const token = tokens[index];
    const sourceChild = sourceCursor[token];
    const targetChild = copyContainer(sourceChild, tokens[index + 1]);
    targetCursor[token] = targetChild;
    sourceCursor = sourceChild;
    targetCursor = targetChild;
  }
  const last = tokens[tokens.length - 1];
  if (Array.isArray(targetCursor) && typeof last === 'number') targetCursor.splice(last, 1);
  else delete targetCursor[last];
  return output;
}

export function mergeMutable(target, source, options = {}) {
  const arrayMode = options.arrays || 'replace';
  if (!isPlainObject(source)) return target;
  for (const key of Object.keys(source)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const incoming = source[key];
    if (Array.isArray(incoming)) {
      if (arrayMode === 'concat' && Array.isArray(target[key])) target[key] = target[key].concat(safeClone(incoming));
      else if (arrayMode === 'unique' && Array.isArray(target[key])) {
        const seen = new Set();
        target[key] = target[key].concat(incoming).filter((item) => {
          const identity = stableStringify(item);
          if (seen.has(identity)) return false;
          seen.add(identity);
          return true;
        }).map(safeClone);
      } else target[key] = incoming.map(safeClone);
    } else if (isPlainObject(incoming)) {
      if (!isPlainObject(target[key])) target[key] = Object.create(null);
      mergeMutable(target[key], incoming, options);
    } else target[key] = safeClone(incoming);
  }
  return target;
}

export function mergeImmutable(target, source, options = {}) {
  if (!isPlainObject(source)) return target;
  const output = isPlainObject(target) ? { ...target } : Object.create(null);
  for (const key of Object.keys(source)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const incoming = source[key];
    if (Array.isArray(incoming)) {
      const current = Array.isArray(target?.[key]) ? target[key] : [];
      if (options.arrays === 'concat') output[key] = current.concat(incoming).map(safeClone);
      else if (options.arrays === 'unique') {
        const seen = new Set();
        output[key] = current.concat(incoming).filter((entry) => {
          const identity = stableStringify(entry);
          if (seen.has(identity)) return false;
          seen.add(identity);
          return true;
        }).map(safeClone);
      } else output[key] = incoming.map(safeClone);
    } else if (isPlainObject(incoming)) output[key] = mergeImmutable(target?.[key], incoming, options);
    else output[key] = safeClone(incoming);
  }
  return output;
}

export function diffValues(before, after, options = {}) {
  const limit = Number.isSafeInteger(options.limit) ? Math.max(1, options.limit) : 4096;
  const changes = [];
  const visit = (left, right, prefix) => {
    if (changes.length >= limit || Object.is(left, right)) return;
    const leftObject = left !== null && typeof left === 'object';
    const rightObject = right !== null && typeof right === 'object';
    if (!leftObject || !rightObject || Array.isArray(left) !== Array.isArray(right)) {
      changes.push({ path: prefix || '$', before: left, after: right, type: left === undefined ? 'add' : right === undefined ? 'delete' : 'change' });
      return;
    }
    if (Array.isArray(left) && Array.isArray(right)) {
      const length = Math.max(left.length, right.length);
      for (let index = 0; index < length && changes.length < limit; index += 1) visit(left[index], right[index], `${prefix}[${index}]`);
      return;
    }
    const keys = new Set([...Object.keys(left || {}), ...Object.keys(right || {})]);
    for (const key of keys) {
      if (DANGEROUS_KEYS.has(key)) continue;
      visit(left?.[key], right?.[key], prefix ? `${prefix}.${key}` : key);
      if (changes.length >= limit) break;
    }
  };
  visit(before, after, '');
  return changes;
}

export function globToRegExp(glob) {
  const input = String(glob || '');
  let output = '^';
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    const next = input[index + 1];
    if (char === '*' && next === '*') { output += '.*'; index += 1; }
    else if (char === '*') output += '[^.\\[\\]]*';
    else if (char === '?') output += '.';
    else output += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
  }
  output += '$';
  return new RegExp(output);
}

export function matchesPath(path, patterns = []) {
  const input = String(path || '');
  for (const pattern of patterns || []) {
    if (typeof pattern === 'function' && pattern(input)) return true;
    if (pattern instanceof RegExp && pattern.test(input)) return true;
    if (typeof pattern !== 'string') continue;
    if (pattern === input || input.startsWith(`${pattern}.`) || input.startsWith(`${pattern}[`)) return true;
    if (pattern.includes('*') && globToRegExp(pattern).test(input)) return true;
  }
  return false;
}

export function normalizeError(error) {
  if (!error) return { name: 'Error', message: 'Unknown error' };
  return {
    name: error.name || 'Error',
    code: error.code,
    message: error.message || String(error),
    stack: error.stack,
  };
}
