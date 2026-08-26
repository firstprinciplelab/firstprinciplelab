'use strict';

import { createHash } from 'node:crypto';

function encode(value, seen, path) {
  if (value === null) return ['null'];
  const type = typeof value;
  if (type === 'undefined') return ['undefined'];
  if (type === 'string' || type === 'boolean') return [type, value];
  if (type === 'number') return ['number', Object.is(value, -0) ? '-0' : Number.isNaN(value) ? 'NaN' : String(value)];
  if (type === 'bigint') return ['bigint', value.toString()];
  if (type === 'function') return ['function', value.name || 'anonymous'];
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return ['bytes', Buffer.from(value).toString('base64')];
  if (value instanceof Date) return ['date', value.toISOString()];
  if (value instanceof RegExp) return ['regexp', value.source, value.flags];
  if (seen.has(value)) return ['ref', seen.get(value)];
  seen.set(value, path);
  if (Array.isArray(value)) return ['array', value.map((entry, index) => encode(entry, seen, `${path}[${index}]`))];
  if (value instanceof Map) {
    const entries = Array.from(value.entries()).map(([k, v], index) => [encode(k, seen, `${path}.k${index}`), encode(v, seen, `${path}.v${index}`)]);
    entries.sort((a, b) => JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0])));
    return ['map', entries];
  }
  if (value instanceof Set) {
    const entries = Array.from(value, (entry, index) => encode(entry, seen, `${path}.s${index}`));
    entries.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return ['set', entries];
  }
  if (typeof value.toHexString === 'function') { try { return ['objectId', value.toHexString()]; } catch {} }
  if (typeof value._bsontype === 'string') return ['bson', value._bsontype, String(value)];
  const keys = Object.keys(value).sort();
  return ['object', keys.map((key) => [key, encode(value[key], seen, `${path}.${key}`)])];
}

export function canonicalize(value) {
  return JSON.stringify(encode(value, new WeakMap(), '$'));
}

export function canonicalHash(value, algorithm = 'sha256') {
  return createHash(algorithm).update(canonicalize(value)).digest('hex');
}
