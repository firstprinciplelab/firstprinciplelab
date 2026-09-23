'use strict';

import { createHash, randomUUID } from 'node:crypto';

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.keys(value).sort().reduce((output, key) => {
    if (value[key] !== undefined) output[key] = canonicalize(value[key]);
    return output;
  }, {});
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

export function sha256(value) {
  return createHash('sha256').update(
    Buffer.isBuffer(value) || value instanceof Uint8Array
      ? value
      : typeof value === 'string'
        ? value
        : canonicalJson(value),
  ).digest('hex');
}

export function stableId(prefix, ...parts) {
  const material = parts.map((part) => String(part ?? '').trim()).filter(Boolean).join(':');
  return `${prefix}-${sha256(material || randomUUID()).slice(0, 24)}`;
}

export function safeText(value, maximum = 5000) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, maximum);
}

export function uniqueStrings(values = []) {
  return [...new Set((Array.isArray(values) ? values : [values])
    .map((value) => String(value ?? '').trim())
    .filter(Boolean))];
}

export function nowIso(clock = Date) {
  return new clock().toISOString();
}

export function clone(value) {
  return value == null ? value : structuredClone(value);
}
