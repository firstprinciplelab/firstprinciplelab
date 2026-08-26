'use strict';

import { createHash, randomUUID } from 'node:crypto';

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value instanceof Map) return Object.fromEntries([...value].sort(([a], [b]) => String(a).localeCompare(String(b))).map(([key, item]) => [key, stableValue(item)]));
  if (value instanceof Set) return [...value].map(stableValue).sort(compareStable);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

export function stableStringify(value, spacing = 0) {
  return JSON.stringify(stableValue(value), null, spacing);
}

export function sha256(value) {
  const input = typeof value === 'string' || Buffer.isBuffer(value) ? value : stableStringify(value);
  return createHash('sha256').update(input).digest('hex');
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function cloneSafe(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export function byteLength(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(typeof value === 'string' ? value : stableStringify(value));
}

export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function boundedNumber(value, fallback, minimum = 0, maximum = Number.MAX_VALUE) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function stringList(value, maximum = 100_000) {
  const source = Array.isArray(value) ? value : value == null ? [] : [value];
  if (source.length > maximum) throw Object.assign(new RangeError(`List exceeds ${maximum} entries.`), { code: 'CSS_LIST_LIMIT' });
  return Object.freeze([...new Set(source.map((entry) => String(entry).trim()).filter(Boolean))]);
}

export function canonicalId(prefix, ...parts) {
  const label = parts.map((part) => String(part ?? '').trim()).join('|');
  return `${prefix}:${sha256(label).slice(0, 24)}`;
}

export function randomId(prefix = 'css') {
  return `${prefix}:${randomUUID()}`;
}

export function compareStable(left, right) {
  return stableStringify(left).localeCompare(stableStringify(right));
}

export function assertBytes(value, maximum, label = 'value') {
  const bytes = byteLength(value);
  if (bytes > maximum) throw Object.assign(new RangeError(`${label} exceeds ${maximum} bytes.`), { code: 'CSS_BYTES_LIMIT', details: { label, bytes, maximum } });
  return bytes;
}

export function normalizeRevision(value = {}) {
  if (typeof value === 'string') return Object.freeze({ sequence: 0, hash: value });
  return Object.freeze({
    application: value.application == null ? null : String(value.application),
    tenant: value.tenant == null ? null : String(value.tenant),
    buildId: value.buildId == null ? null : String(value.buildId),
    sequence: boundedInteger(value.sequence, 0, 0),
    hash: String(value.hash || ''),
    createdAt: value.createdAt || new Date().toISOString(),
  });
}
