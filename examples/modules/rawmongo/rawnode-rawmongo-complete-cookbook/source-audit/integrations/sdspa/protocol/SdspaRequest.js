'use strict';

import {
  SDSPA_HEADERS,
  SDSPA_QUERY_KEYS,
  SDSPA_REQUEST_HEADERS,
  SDSPA_PROTOCOL_VERSION,
} from '../core/constants.js';
import { normalizeBoolean, normalizeList } from '../core/support.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable', 'sdspa', 'spa']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);

/** Immutable interpretation of an incoming RawNode SDSPA request. */
export class SdspaRequest {
  constructor(req = null, options = {}) {
    this.raw = req || null;
    this.method = String(req?.method || req?.raw?.method || 'GET').toUpperCase();
    this.allowedMethods = Object.freeze(normalizeList(options.allowedMethods, ['GET', 'HEAD']).map((value) => value.toUpperCase()));
    const detected = detectSdspaRequest(req, options);
    this.requested = detected.enabled === true;
    this.enabled = this.requested;
    this.accepted = this.requested && this.allowedMethods.includes(this.method);
    this.source = detected.source;
    this.key = detected.key;
    this.value = detected.value;
    this.legacy = detected.legacy === true;
    this.version = integer(header(req, SDSPA_HEADERS.VERSION), SDSPA_PROTOCOL_VERSION);
    this.navigationId = nullable(header(req, SDSPA_HEADERS.NAVIGATION_ID));
    this.layout = nullable(header(req, SDSPA_HEADERS.LAYOUT));
    this.layoutBuild = nullable(header(req, SDSPA_HEADERS.LAYOUT_BUILD));
    this.build = nullable(header(req, SDSPA_HEADERS.BUILD));
    this.importMap = nullable(header(req, SDSPA_HEADERS.IMPORT_MAP));
    this.prefetch = truthy(header(req, 'x-rawnode-sdspa-prefetch'), false);
    this.accept = String(header(req, 'accept') || '');
    Object.freeze(this);
  }

  layoutCompatible(layout) {
    if (!this.accepted || this.layout == null) return false;
    const candidate = layout?.id ?? layout?.key ?? layout;
    if (candidate === false) return this.layout === 'false';
    if (String(candidate ?? '') !== this.layout) return false;
    const build = layout?.build ?? layout?.buildId ?? null;
    return !(this.layoutBuild && build && String(build) !== this.layoutBuild);
  }

  buildCompatible(page) {
    const build = page?.build ?? page?.buildId ?? page?.layout?.build ?? null;
    return !(this.build && build && String(build) !== this.build);
  }

  importMapCompatible(page) {
    const value = page?.importMap ?? page?.importMapBuildId ?? page?.layout?.importMap ?? null;
    return !(this.importMap && value && String(value) !== this.importMap);
  }

  wantsJson() {
    return /application\/(?:vnd\.rawnode\.sdspa\+json|json)/i.test(this.accept);
  }

  toJSON() {
    return {
      requested: this.requested,
      enabled: this.enabled,
      accepted: this.accepted,
      method: this.method,
      source: this.source,
      key: this.key,
      legacy: this.legacy,
      version: this.version,
      navigationId: this.navigationId,
      layout: this.layout,
      layoutBuild: this.layoutBuild,
      build: this.build,
      importMap: this.importMap,
      prefetch: this.prefetch,
    };
  }
}

export function detectSdspaRequest(req, options = {}) {
  const queryKeys = normalizeList(options.queryKeys, SDSPA_QUERY_KEYS);
  for (const key of queryKeys) {
    const value = query(req, key);
    if (value != null && String(value).trim() !== '') {
      return { enabled: truthy(value, true), source: 'query', key, value, legacy: key === '__raw_spa_mode' };
    }
  }
  const names = normalizeList(options.headers || options.requestHeaders, SDSPA_REQUEST_HEADERS);
  for (const name of names) {
    const value = header(req, name);
    if (value != null && String(value).trim() !== '') {
      return { enabled: truthy(value, true), source: 'header', key: name, value, legacy: String(name).toLowerCase() === 'x-rawpress-spa' };
    }
  }
  const requestedWith = String(header(req, 'x-requested-with') || '').toLowerCase();
  if (['rawnodesdspa', 'rawnode-spa', 'rawnode'].includes(requestedWith)) {
    return { enabled: true, source: 'header', key: 'x-requested-with', value: requestedWith, legacy: false };
  }
  return { enabled: false, source: null, key: null, value: null, legacy: false };
}

export function isSdspaRequest(req, options = {}) { return detectSdspaRequest(req, options).enabled === true; }
export function truthy(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value == null || value === '') return fallback;
  const text = String(value).trim().toLowerCase();
  if (TRUE.has(text)) return true;
  if (FALSE.has(text)) return false;
  return normalizeBoolean(value, fallback);
}
export function getRequestHeader(req, name, fallback = undefined) { return header(req, name) ?? fallback; }
export function getQueryValue(req, key, fallback = undefined) { return query(req, key) ?? fallback; }

function header(req, name) {
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return undefined;
  try {
    if (typeof req?.header === 'function') {
      const value = req.header(lower, undefined);
      if (value != null) return value;
    }
  } catch {}
  const headers = req?.headers || req?.raw?.headers || {};
  return headers[lower] ?? headers[name];
}
function query(req, key) {
  try {
    if (typeof req?.input === 'function') {
      const value = req.input(key, undefined);
      if (value != null) return value;
    }
  } catch {}
  try {
    const raw = String(req?.url || req?.raw?.url || '');
    const index = raw.indexOf('?');
    if (index === -1) return undefined;
    const value = new URLSearchParams(raw.slice(index + 1)).get(key);
    return value == null ? undefined : value;
  } catch { return undefined; }
}
function nullable(value) { return value == null || value === '' ? null : String(value); }
function integer(value, fallback) { const number = Number(value); return Number.isInteger(number) ? number : fallback; }

export default SdspaRequest;
