'use strict';

import { createHash, timingSafeEqual } from 'node:crypto';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

export function normalizeSegment(value, label = 'segment') {
  const text = String(value ?? '').trim();
  if (!SEGMENT.test(text) || BLOCKED_KEYS.has(text)) {
    const error = new TypeError(`Invalid documentation ${label}.`);
    error.code = 'DOCS_SEGMENT_INVALID';
    throw error;
  }
  return text;
}

export function normalizePathname(value) {
  let path = String(value || '/').split('?')[0].split('#')[0] || '/';
  try { path = decodeURIComponent(path); } catch {}
  if (path.includes('\0') || path.includes('\\')) throw new TypeError('Invalid documentation path.');
  path = `/${path}`.replace(/\/{2,}/g, '/');
  const parts = [];
  for (const raw of path.split('/')) {
    if (!raw || raw === '.') continue;
    if (raw === '..') throw new TypeError('Documentation path escapes its root.');
    parts.push(normalizeSegment(raw, 'path segment'));
  }
  return `/${parts.join('/')}` || '/';
}

export function safeUrl(value, options = {}) {
  const fallback = options.fallback || '#';
  const text = String(value || '').trim();
  if (!text) return fallback;
  if (text.startsWith('#')) return text;
  if (text.startsWith('/')) return normalizePathname(text);
  try {
    const url = new URL(text);
    if (url.protocol === 'https:' || (options.allowHttp === true && url.protocol === 'http:')) return url.href;
  } catch {}
  return fallback;
}

export function sha256(value) {
  return createHash('sha256').update(String(value ?? '')).digest('hex');
}

export function stableJson(value) {
  return JSON.stringify(sortValue(value));
}

export function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function secureEqualText(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function redact(value, depth = 0) {
  if (depth > 8) return '[depth-limit]';
  if (Array.isArray(value)) return value.slice(0, 100).map((entry) => redact(entry, depth + 1));
  if (!value || typeof value !== 'object') return value;
  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value).slice(0, 500)) {
    output[key] = /password|secret|token|cookie|authorization|credential|private|hash/i.test(key)
      ? '[redacted]'
      : redact(entry, depth + 1);
  }
  return output;
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  const output = Object.create(null);
  for (const key of Object.keys(value).sort()) output[key] = sortValue(value[key]);
  return output;
}
