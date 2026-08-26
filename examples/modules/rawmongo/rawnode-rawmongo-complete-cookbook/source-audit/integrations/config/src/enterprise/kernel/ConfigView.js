'use strict';

import { getAt, hasAt, safeClone } from '../internal/primitives.js';
import { ConfigError } from '../errors/ConfigError.js';

function fullPath(namespace, path) {
  const suffix = String(path ?? '').trim();
  if (!namespace) return suffix;
  return suffix ? `${namespace}.${suffix}` : namespace;
}

export class ConfigView {
  constructor(kernel, namespace = '', context = {}) {
    this.kernel = kernel;
    this.namespace = String(namespace || '').trim();
    this.context = Object.freeze({ ...context });
    Object.freeze(this);
  }

  get(path = '', fallback = undefined) { return this.kernel.get(fullPath(this.namespace, path), fallback, this.context); }
  require(path = '') { return this.kernel.require(fullPath(this.namespace, path), this.context); }
  has(path = '') { return this.kernel.has(fullPath(this.namespace, path), this.context); }
  keys(path = '') { const value = this.get(path); return value && typeof value === 'object' ? Object.keys(value) : []; }
  entries(path = '') { const value = this.get(path); return value && typeof value === 'object' ? Object.entries(value) : []; }
  snapshot(path = '') { return safeClone(this.get(path)); }
  pick(paths = []) { return Object.fromEntries(paths.map((path) => [path, this.get(path)])); }
  subscribe(path, listener, options = {}) { return this.kernel.subscribe(fullPath(this.namespace, path), listener, options); }
  transaction(options = {}) { return this.kernel.transaction({ ...options, namespace: this.namespace, context: this.context }); }

  string(path, fallback) { return typed(this, path, fallback, 'string', (value) => typeof value === 'string' ? value : String(value)); }
  integer(path, fallback) { return typed(this, path, fallback, 'integer', (value) => Number.isInteger(value) ? value : (/^[-+]?\d+$/.test(String(value).trim()) ? Number.parseInt(value, 10) : undefined)); }
  number(path, fallback) { return typed(this, path, fallback, 'number', (value) => Number.isFinite(Number(value)) ? Number(value) : undefined); }
  boolean(path, fallback) {
    return typed(this, path, fallback, 'boolean', (value) => {
      if (typeof value === 'boolean') return value;
      const normalized = String(value).trim().toLowerCase();
      if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
      if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
      return undefined;
    });
  }
  array(path, fallback) { return typed(this, path, fallback, 'array', (value) => Array.isArray(value) ? value : undefined); }
  object(path, fallback) { return typed(this, path, fallback, 'object', (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : undefined); }
  duration(path, fallback) { return typed(this, path, fallback, 'duration', parseDuration); }
  bytes(path, fallback) { return typed(this, path, fallback, 'bytes', parseBytes); }
  url(path, fallback) { return typed(this, path, fallback, 'URL', (value) => { try { return value instanceof URL ? value : new URL(value); } catch { return undefined; } }); }
  enum(path, allowed, fallback) { const value = this.get(path, fallback); return allowed.includes(value) ? value : fallback; }
}

function typed(view, path, fallback, expected, convert) {
  const value = view.get(path, fallback);
  if (value === undefined) return fallback;
  const converted = convert(value);
  if (converted !== undefined) return converted;
  if (view.kernel.profile.strictMissingKeys) throw new ConfigError(`Expected ${expected} at ${fullPath(view.namespace, path)}`, { code: 'CONFIG_TYPE_MISMATCH', path: fullPath(view.namespace, path) });
  return fallback;
}

function parseDuration(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)?$/i);
  if (!match) return undefined;
  const amount = Number(match[1]);
  const multiplier = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }[(match[2] || 'ms').toLowerCase()];
  return Math.trunc(amount * multiplier);
}

function parseBytes(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(b|kb|mb|gb|tb)?$/i);
  if (!match) return undefined;
  const powers = { b: 0, kb: 1, mb: 2, gb: 3, tb: 4 };
  return Math.trunc(Number(match[1]) * (1024 ** powers[(match[2] || 'b').toLowerCase()]));
}

export default ConfigView;
