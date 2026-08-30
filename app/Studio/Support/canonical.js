'use strict';

import { createHash, randomUUID } from 'node:crypto';

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function uniqueStrings(values = []) {
  return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))];
}

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.keys(value).sort().reduce((result, key) => {
    const item = value[key];
    if (item !== undefined) result[key] = canonicalize(item);
    return result;
  }, {});
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

export function sha256(value) {
  return createHash('sha256').update(
    typeof value === 'string' || Buffer.isBuffer(value) ? value : canonicalJson(value),
  ).digest('hex');
}

export function nowIso(clock = Date) {
  return new clock().toISOString();
}

export function stableId(prefix, ...parts) {
  const normalized = parts.map((part) => String(part || '').trim()).filter(Boolean).join(':');
  return `${prefix}-${sha256(normalized || randomUUID()).slice(0, 24)}`;
}

export function normalizePath(pathname) {
  const value = String(pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return value || '/';
}

export function safeText(value, max = 5000) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}
