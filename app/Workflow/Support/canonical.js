'use strict';

import { createHash, createHmac } from 'node:crypto';

export function stableValue(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Cannot canonicalize a cyclic value.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => stableValue(item, seen));
    if (value instanceof Date) return value.toISOString();
    const output = Object.create(null);
    for (const key of Object.keys(value).sort()) {
      const child = value[key];
      if (child !== undefined && typeof child !== 'function' && typeof child !== 'symbol') {
        output[key] = stableValue(child, seen);
      }
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export function stableStringify(value) {
  return JSON.stringify(stableValue(value));
}

export function sha256(value) {
  const input = Buffer.isBuffer(value) || value instanceof Uint8Array
    ? value
    : Buffer.from(typeof value === 'string' ? value : stableStringify(value));
  return createHash('sha256').update(input).digest('hex');
}

export function hmacSha256(secret, value) {
  if (!secret) return null;
  return createHmac('sha256', String(secret))
    .update(typeof value === 'string' ? value : stableStringify(value))
    .digest('hex');
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function clone(value) {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

export function uniqueStrings(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return Object.freeze([...new Set(
    list.map(String).map((item) => item.trim()).filter(Boolean),
  )]);
}

export function requiredString(value, name) {
  const normalized = String(value ?? '').trim();
  if (!normalized) throw new TypeError(`${name} is required.`);
  return normalized;
}

export function isoDate(value = new Date(), name = 'date') {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError(`${name} must be a valid date.`);
  return date.toISOString();
}
