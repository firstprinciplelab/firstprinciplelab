'use strict';

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function deepGet(object, path, fallback = undefined) {
  if (!object || typeof path !== 'string' || path === '') return fallback;
  const parts = path.split('.');
  let cursor = object;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

export function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, key, fallback);
}

export function safeResolve(app, key, fallback = null) {
  try {
    return app?.resolve?.(key);
  } catch {
    return fallback;
  }
}

export function safeHas(app, key) {
  try {
    return !!app?.container?.has?.(key);
  } catch {
    return false;
  }
}

export function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const s = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(s)) return false;
  return fallback;
}

export function envInt(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

export function toArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const input = String(value).trim().toLowerCase();
  if (/^\d+$/.test(input)) return Number(input);

  const match = input.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/);
  if (!match) return fallback;

  const n = Number(match[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = match[2];
  const mult = unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
  return Math.max(0, Math.trunc(n * mult));
}

export function parseBytes(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));

  const input = String(value).trim().toLowerCase();
  if (/^\d+$/.test(input)) return Number(input);

  const match = input.match(/^(\d+(?:\.\d+)?)(b|kb|k|mb|m|gb|g)$/);
  if (!match) return fallback;

  const n = Number(match[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = match[2];
  const mult = unit === 'b' ? 1 : (unit === 'kb' || unit === 'k') ? 1024 : (unit === 'mb' || unit === 'm') ? 1024 * 1024 : 1024 * 1024 * 1024;
  return Math.max(0, Math.trunc(n * mult));
}


