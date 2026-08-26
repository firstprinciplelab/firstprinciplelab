'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { SDSPA_ASSET_SCOPES, SDSPA_ASSET_TYPES } from './constants.js';
import { SdspaConfigurationError } from './errors.js';

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function normalizeList(value, fallback = []) {
  const source = value === undefined ? fallback : value;
  if (source == null || source === false || source === '') return [];
  const values = Array.isArray(source) ? source : String(source).split(',');
  return [...new Set(values.map((entry) => String(entry ?? '').trim()).filter(Boolean))];
}

export function normalizeBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value == null || value === '') return fallback;
  const text = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(text)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(text)) return false;
  return fallback;
}

export function positiveInteger(value, fallback, minimum = 1, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum || number > maximum) return fallback;
  return number;
}

export function normalizeDuration(value, fallback = 0) {
  if (Number.isFinite(Number(value))) return Math.max(0, Math.trunc(Number(value)));
  const match = String(value ?? '').trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i);
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = String(match[2] || 'ms').toLowerCase();
  const scale = unit === 'd' ? 86_400_000 : unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : unit === 's' ? 1_000 : 1;
  return Math.max(0, Math.trunc(amount * scale));
}

export function normalizeViewName(value) {
  if (typeof value !== 'string') return value;
  let result = value.trim();
  if (result.endsWith('.rnv.js')) result = result.slice(0, -7);
  if (result.endsWith('.rnv')) result = result.slice(0, -4);
  return result;
}

export async function resolveMaybe(value, fallback, ...args) {
  const candidate = value === undefined ? fallback : value;
  return typeof candidate === 'function' ? await candidate(...args) : candidate;
}

export function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export function safeHas(app, key) {
  try { return Boolean(app?.container?.has?.(key) || app?.has?.(key) || app?.bound?.(key)); }
  catch { return false; }
}

export function safeJson(value, fallback = 'null') {
  try {
    return JSON.stringify(value)
      .replace(/</g, '\\u003C')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  } catch { return fallback; }
}

export function jsonBytes(value) {
  try { return Buffer.byteLength(JSON.stringify(value)); }
  catch { return Number.POSITIVE_INFINITY; }
}

export function createId(prefix = 'sdspa') {
  try { return `${prefix}-${randomUUID()}`; }
  catch { return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; }
}

export function sha256(value) {
  return createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : stableStringify(value)).digest('hex');
}

export function stableStringify(value) {
  const seen = new WeakSet();
  const normalize = (item) => {
    if (item == null || typeof item !== 'object') return item;
    if (seen.has(item)) return '[Circular]';
    seen.add(item);
    if (Array.isArray(item)) return item.map(normalize);
    const output = Object.create(null);
    for (const key of Object.keys(item).sort()) output[key] = normalize(item[key]);
    return output;
  };
  return JSON.stringify(normalize(value));
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function cloneSerializable(value, options = {}) {
  const maxDepth = positiveInteger(options.maxDepth, 32, 1, 256);
  const maxItems = positiveInteger(options.maxItems, 100_000, 1, 1_000_000);
  let count = 0;
  const seen = new WeakMap();
  const copy = (item, depth) => {
    if (++count > maxItems) throw new SdspaConfigurationError('SDSPA serializable value exceeds item limit.', { code: 'SDSPA_SERIALIZATION_ITEM_LIMIT' });
    if (depth > maxDepth) throw new SdspaConfigurationError('SDSPA serializable value exceeds depth limit.', { code: 'SDSPA_SERIALIZATION_DEPTH_LIMIT' });
    if (item == null || typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return item;
    if (typeof item === 'bigint') return item.toString();
    if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'undefined') return undefined;
    if (item instanceof Date) return item.toISOString();
    if (Buffer.isBuffer(item)) return item.toString('base64');
    if (seen.has(item)) return seen.get(item);
    if (Array.isArray(item)) {
      const result = [];
      seen.set(item, result);
      for (const entry of item) result.push(copy(entry, depth + 1));
      return result;
    }
    const result = Object.create(null);
    seen.set(item, result);
    for (const [key, entry] of Object.entries(item)) {
      const next = copy(entry, depth + 1);
      if (next !== undefined) result[key] = next;
    }
    return result;
  };
  return copy(value, 0);
}

export function normalizeAssetType(type, url = '') {
  const requested = String(type || '').trim().toLowerCase();
  if (requested && SDSPA_ASSET_TYPES.has(requested)) return requested;
  const clean = String(url || '').split(/[?#]/, 1)[0].toLowerCase();
  if (clean.endsWith('.css')) return 'style';
  if (/\.(mjs|js)$/.test(clean)) return 'module';
  if (/\.(png|jpe?g|gif|webp|avif|svg|ico)$/.test(clean)) return 'image';
  if (/\.(woff2?|ttf|otf)$/.test(clean)) return 'font';
  if (clean.endsWith('.json')) return 'json';
  return requested || 'fetch';
}

export function normalizeAssetScope(scope, fallback = 'page') {
  const value = String(scope || fallback).trim().toLowerCase();
  return SDSPA_ASSET_SCOPES.has(value) ? value : fallback;
}

export function normalizeUrl(value, base = null) {
  if (!value) return null;
  try { return new URL(String(value), base || 'http://rawnode.local/').href; }
  catch { return String(value); }
}

export function requestUrl(req, fallback = '/') {
  const value = req?.url || req?.raw?.url || fallback;
  return String(value || fallback);
}

export function requestTraceId(req) {
  return String(req?.id || req?.requestId || req?.context?.requestId || req?.headers?.['x-request-id'] || createId('trace'));
}

export function currentBuild(config = {}) {
  return String(config.build || process.env.APP_BUILD_ID || process.env.ASSET_VERSION || process.env.npm_package_version || 'dev');
}
