'use strict';

import { Buffer } from 'node:buffer';
import { InvalidPayloadError } from './errors.js';

export const BLOCKED_KEYS = Object.freeze(new Set(['__proto__', 'prototype', 'constructor']));

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function hasOwn(object, key) {
  return object != null && Object.prototype.hasOwnProperty.call(object, key);
}

export function ownGet(object, key) {
  return hasOwn(object, key) ? object[key] : undefined;
}

export function assertBoundedJson(value, limits = {}, options = {}) {
  const maxDepth = finiteLimit(limits.maxJsonDepth, 32);
  const maxKeys = finiteLimit(limits.maxJsonKeys, 4096);
  const maxArrayItems = finiteLimit(limits.maxArrayItems, 10000);
  const maxStringBytes = finiteLimit(limits.maxStringBytes, 64 * 1024);
  const rejectDangerousKeys = options.rejectDangerousKeys === true;
  let keys = 0;
  const seen = new WeakSet();

  const visit = (entry, depth, path) => {
    if (depth > maxDepth) throw new InvalidPayloadError(`JSON exceeds maximum depth of ${maxDepth}`, { details: { path } });
    if (typeof entry === 'string') {
      if (Buffer.byteLength(entry, 'utf8') > maxStringBytes) {
        throw new InvalidPayloadError(`JSON string exceeds ${maxStringBytes} bytes`, { details: { path } });
      }
      return;
    }
    if (entry === null || typeof entry !== 'object') return;
    if (seen.has(entry)) throw new InvalidPayloadError('JWT JSON must not contain cycles', { details: { path } });
    seen.add(entry);
    try {
      if (Array.isArray(entry)) {
        if (entry.length > maxArrayItems) {
          throw new InvalidPayloadError(`JSON array exceeds ${maxArrayItems} items`, { details: { path } });
        }
        for (let index = 0; index < entry.length; index++) visit(entry[index], depth + 1, `${path}[${index}]`);
        return;
      }
      if (!isPlainObject(entry)) throw new InvalidPayloadError('JWT JSON must contain plain objects only', { details: { path } });
      for (const key of Object.keys(entry)) {
        keys++;
        if (keys > maxKeys) throw new InvalidPayloadError(`JSON exceeds ${maxKeys} object keys`);
        if (rejectDangerousKeys && BLOCKED_KEYS.has(key)) {
          throw new InvalidPayloadError(`Blocked JSON key: ${key}`, { details: { path } });
        }
        visit(entry[key], depth + 1, path ? `${path}.${key}` : key);
      }
    } finally {
      seen.delete(entry);
    }
  };

  visit(value, 0, '$');
  return value;
}

function finiteLimit(value, fallback) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}
