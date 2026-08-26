// src/rawnode-live/src/security/payload.js
'use strict';

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ACTION_NAME_RE = /^[A-Za-z][A-Za-z0-9_$]*$/;
const ROOM_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9:._\-/]{0,191}$/;

export class LivePayloadError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'LivePayloadError';
    this.code = options.code || 'LIVE_PAYLOAD_INVALID';
    this.status = options.status || 400;
    this.details = options.details || null;
  }
}

export function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function toArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const s = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled'].includes(s)) return false;
  return fallback;
}

export function parseBytes(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  if (value == null || value === '') return fallback;
  const s = String(value).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^(\d+(?:\.\d+)?)(b|kb|k|mb|m|gb|g)$/i);
  if (!m) return fallback;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return fallback;
  const unit = m[2].toLowerCase();
  const mult = unit === 'b' ? 1 : (unit === 'kb' || unit === 'k') ? 1024 : (unit === 'mb' || unit === 'm') ? 1024 ** 2 : 1024 ** 3;
  return Math.max(0, Math.trunc(n * mult));
}

export function estimateBytes(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (Buffer.isBuffer(value)) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return Infinity; }
}

export function assertPayloadLimit(value, maxBytes, label = 'payload') {
  if (!maxBytes || maxBytes <= 0) return;
  const n = estimateBytes(value);
  if (n > maxBytes) {
    throw new LivePayloadError(`${label} exceeds ${maxBytes} bytes`, {
      code: 'LIVE_PAYLOAD_TOO_LARGE',
      status: 413,
      details: { bytes: n, maxBytes }
    });
  }
}

export function cloneJson(value) {
  if (value == null) return value;
  if (typeof globalThis.structuredClone === 'function') {
    try { return globalThis.structuredClone(value); } catch {}
  }
  try { return JSON.parse(JSON.stringify(value)); } catch { return value; }
}

export function safeJsonParse(value, fallback = null) {
  if (value == null || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

export function assertSafeActionName(action) {
  const name = String(action || '').trim();
  if (!name) throw new LivePayloadError('Missing action', { code: 'LIVE_ACTION_MISSING' });
  if (!ACTION_NAME_RE.test(name)) throw new LivePayloadError(`Invalid action name: ${name}`, { code: 'LIVE_ACTION_INVALID' });
  if (name.startsWith('_') || DANGEROUS_KEYS.has(name)) {
    throw new LivePayloadError(`Action not allowed: ${name}`, { code: 'LIVE_ACTION_DENIED', status: 403 });
  }
  return name;
}

export function sanitizeRoomName(room, { required = false, fallback = null } = {}) {
  if (room == null || room === '') {
    if (required) throw new LivePayloadError('Room is required', { code: 'LIVE_ROOM_REQUIRED' });
    return fallback;
  }
  const value = String(room).trim();
  if (!value) {
    if (required) throw new LivePayloadError('Room is required', { code: 'LIVE_ROOM_REQUIRED' });
    return fallback;
  }
  if (!ROOM_NAME_RE.test(value) || value.includes('..') || value.includes('//')) {
    throw new LivePayloadError(`Invalid room name: ${value}`, { code: 'LIVE_ROOM_INVALID', status: 403 });
  }
  return value;
}

export function parsePath(path) {
  const p = String(path || '').trim();
  if (!p) return [];
  const out = [];
  let cur = '';
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '.') {
      if (cur) out.push(cur);
      cur = '';
      continue;
    }
    if (ch === '[') {
      if (cur) out.push(cur);
      cur = '';
      const end = p.indexOf(']', i + 1);
      if (end === -1) throw new LivePayloadError(`Malformed path: ${p}`, { code: 'LIVE_PATH_INVALID' });
      let inner = p.slice(i + 1, end).trim();
      if ((inner.startsWith('"') && inner.endsWith('"')) || (inner.startsWith("'") && inner.endsWith("'"))) inner = inner.slice(1, -1);
      if (inner) out.push(/^\d+$/.test(inner) ? Number(inner) : inner);
      i = end;
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

export function assertSafePath(path, { maxSegments = 32 } = {}) {
  const parts = Array.isArray(path) ? path : parsePath(path);
  if (parts.length > maxSegments) throw new LivePayloadError('Sync path is too deep', { code: 'LIVE_SYNC_PATH_TOO_DEEP' });
  for (const part of parts) {
    if (typeof part === 'string' && DANGEROUS_KEYS.has(part)) {
      throw new LivePayloadError(`Unsafe sync path: ${String(path)}`, { code: 'LIVE_SYNC_PATH_UNSAFE', status: 403 });
    }
  }
  return parts;
}

export function pathMatches(path, patterns) {
  const value = String(path || '');
  for (const pattern of toArray(patterns).filter(Boolean)) {
    const p = String(pattern);
    if (p === value) return true;
    if (p.endsWith('.*') && value.startsWith(p.slice(0, -1))) return true;
    if (p.endsWith('*') && value.startsWith(p.slice(0, -1))) return true;
  }
  return false;
}

export function sanitizeSync(sync, options = {}) {
  if (sync == null) return Object.create(null);
  if (!isPlainObject(sync)) throw new LivePayloadError('Sync payload must be an object', { code: 'LIVE_SYNC_INVALID' });

  const maxFields = options.maxFields ?? 128;
  const maxDepth = options.maxDepth ?? 16;
  const maxValueBytes = options.maxValueBytes ?? 32 * 1024;
  const allow = options.allow || options.allowlist || null;
  const deny = options.deny || options.denylist || ['__proto__', 'prototype', 'constructor'];

  const keys = Object.keys(sync);
  if (keys.length > maxFields) throw new LivePayloadError('Too many synced fields', { code: 'LIVE_SYNC_TOO_MANY_FIELDS', status: 413 });

  const out = Object.create(null);
  for (const key of keys) {
    const path = assertSafePath(key, { maxSegments: maxDepth });
    const normalized = path.map(String).join('.');

    if (allow && !pathMatches(normalized, allow)) continue;
    if (deny && pathMatches(normalized, deny)) continue;

    const value = cloneJson(sync[key]);
    assertPayloadLimit(value, maxValueBytes, `sync field ${normalized}`);
    out[normalized] = scrubPrototypeKeys(value, { maxDepth });
  }

  return out;
}

export function scrubPrototypeKeys(value, { maxDepth = 32, depth = 0 } = {}) {
  if (depth > maxDepth) throw new LivePayloadError('Payload nesting is too deep', { code: 'LIVE_PAYLOAD_TOO_DEEP', status: 413 });
  if (Array.isArray(value)) return value.map((entry) => scrubPrototypeKeys(entry, { maxDepth, depth: depth + 1 }));
  if (!isPlainObject(value)) return value;
  const out = Object.create(null);
  for (const [key, entry] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = scrubPrototypeKeys(entry, { maxDepth, depth: depth + 1 });
  }
  return out;
}

export function deepSetSafe(target, path, value, options = {}) {
  if (!target || typeof target !== 'object') return target;
  const parts = assertSafePath(path, options);
  if (!parts.length) return target;
  let ref = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const next = parts[i + 1];
    if (!ref[key] || typeof ref[key] !== 'object') ref[key] = typeof next === 'number' ? [] : Object.create(null);
    ref = ref[key];
  }
  ref[parts[parts.length - 1]] = value;
  return target;
}

export function sanitizeUrlPath(url, options = {}) {
  const raw = String(url || '').trim();
  if (!raw) throw new LivePayloadError('URL is required', { code: 'LIVE_NAV_URL_REQUIRED' });
  if (raw.includes('\u0000') || /[\r\n]/.test(raw)) throw new LivePayloadError('Invalid URL', { code: 'LIVE_NAV_URL_INVALID' });

  let parsed;
  try {
    parsed = new URL(raw, 'http://rawnode.local');
  } catch {
    throw new LivePayloadError('Invalid URL', { code: 'LIVE_NAV_URL_INVALID' });
  }

  const sameOrigin = options.sameOrigin !== false;
  if (sameOrigin && parsed.origin !== 'http://rawnode.local' && !raw.startsWith('/')) {
    throw new LivePayloadError('External navigation is not allowed', { code: 'LIVE_NAV_EXTERNAL_DENIED', status: 403 });
  }

  const path = parsed.pathname + parsed.search + parsed.hash;
  if (!path.startsWith('/') || path.startsWith('//')) throw new LivePayloadError('Invalid navigation path', { code: 'LIVE_NAV_PATH_INVALID' });

  const allowedPrefixes = Array.isArray(options.allowedPrefixes) ? options.allowedPrefixes : null;
  if (allowedPrefixes?.length && !allowedPrefixes.some((prefix) => path.startsWith(String(prefix)))) {
    throw new LivePayloadError('Navigation path denied', { code: 'LIVE_NAV_PATH_DENIED', status: 403 });
  }

  const deny = Array.isArray(options.deny) ? options.deny : [];
  if (deny.some((prefix) => path.startsWith(String(prefix)))) {
    throw new LivePayloadError('Navigation path denied', { code: 'LIVE_NAV_PATH_DENIED', status: 403 });
  }

  return path;
}
