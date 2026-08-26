'use strict';

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SAFE_NAME_RE = /^[a-z0-9_.*:{}|,/@-]+$/;
const SAFE_GUARD_RE = /^[a-z][a-z0-9_.-]*$/;

export function nowDate() {
  return new Date();
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function configGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  if (!config || typeof key !== 'string') return fallback;
  const parts = key.split('.');
  let cursor = config;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

export function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

export function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
    if (typeof app?.container?.has === 'function' && app.container.has(key)) return true;
  } catch {}
  return false;
}

export function normalizeName(value, { wildcard = false } = {}) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) throw new TypeError('Access name must be a non-empty string.');
  const normalized = raw
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/:{2,}/g, ':')
    .replace(/^\.+|\.+$/g, '');

  if (!SAFE_NAME_RE.test(normalized)) {
    throw new TypeError(`Access name contains unsupported characters: ${value}`);
  }

  if (!wildcard && (normalized.includes('*') || normalized.includes('{') || normalized.includes('}'))) {
    throw new TypeError(`Wildcard syntax is not allowed here: ${value}`);
  }

  return normalized;
}

export function normalizeRoleName(value) {
  return normalizeName(value, { wildcard: false });
}

export function normalizePermissionName(value) {
  return normalizeName(value, { wildcard: true });
}

export function normalizeGuard(value, fallback = 'web', allowed = null) {
  const guard = String(value || fallback || 'web').trim().toLowerCase();
  if (!SAFE_GUARD_RE.test(guard)) throw new TypeError(`Invalid access guard: ${value}`);
  if (Array.isArray(allowed) && allowed.length && !allowed.includes(guard)) {
    throw new TypeError(`Access guard [${guard}] is not configured.`);
  }
  return guard;
}

export function normalizeNullableId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object') {
    if (value._id !== undefined) return String(value._id);
    if (value.id !== undefined) return String(value.id);
  }
  return String(value);
}

export function modelId(model) {
  return normalizeNullableId(model?._id ?? model?.id ?? model?.get?.('_id') ?? model?.get?.('id'));
}

export function modelType(model, fallback = 'User') {
  if (typeof model === 'string') return model;
  return String(model?.constructor?.name || model?.model_type || model?.type || fallback || 'Model');
}

export function unique(values) {
  return Array.from(new Set((Array.isArray(values) ? values : [values]).filter((v) => v !== undefined && v !== null).map(String)));
}

export function parsePipeList(value) {
  if (Array.isArray(value)) return value.flatMap((entry) => parsePipeList(entry));
  return String(value || '').split('|').map((entry) => entry.trim()).filter(Boolean);
}

export function sanitizeObject(value, depth = 0) {
  if (depth > 12) return null;
  if (value == null) return value;
  if (Array.isArray(value)) return value.map((entry) => sanitizeObject(entry, depth + 1));
  if (!isPlainObject(value)) return value;
  const out = Object.create(null);
  for (const [key, child] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = sanitizeObject(child, depth + 1);
  }
  return out;
}

export function isActiveWindow(record, now = new Date()) {
  if (!record) return false;
  if (record.deleted_at) return false;
  const startsAt = record.starts_at ? new Date(record.starts_at) : null;
  const expiresAt = record.expires_at ? new Date(record.expires_at) : null;
  if (startsAt && startsAt.getTime() > now.getTime()) return false;
  if (expiresAt && expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export function scopeMatches(record, context = {}, config = {}) {
  const tenancy = config.tenancy || {};
  const allowGlobal = tenancy.allowGlobalFallback !== false;
  const tenant = normalizeNullableId(context.tenantId ?? context.tenant_id);
  const team = normalizeNullableId(context.teamId ?? context.team_id);
  const recordTenant = normalizeNullableId(record?.tenant_id);
  const recordTeam = normalizeNullableId(record?.team_id);

  if (recordTenant !== null && recordTenant !== tenant) return false;
  if (recordTenant === null && tenant !== null && !allowGlobal) return false;
  if (recordTeam !== null && recordTeam !== team) return false;
  if (recordTeam === null && team !== null && !allowGlobal) return false;
  return true;
}

export function effectOf(value, fallback = 'allow') {
  const effect = String(value || fallback).trim().toLowerCase();
  return effect === 'deny' ? 'deny' : 'allow';
}

export function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}
