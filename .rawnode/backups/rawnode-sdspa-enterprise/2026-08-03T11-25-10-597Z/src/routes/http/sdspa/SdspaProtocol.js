'use strict';

// src/http/sdspa/SdspaProtocol.js
// RawNode SDSPA wire protocol helpers. Zero dependencies.

export const SDSPA_VERSION = 2;

export const SDSPA_HEADER = Object.freeze({
  ENABLED: 'X-RawNode-SDSPA',
  VERSION: 'X-RawNode-SDSPA-Version',
  TARGET: 'X-RawNode-SDSPA-Target',
  LAYOUT_TARGET: 'X-RawNode-SDSPA-Layout-Target',
  MORPH: 'X-RawNode-SDSPA-Morph',
  PRESERVE_SCROLL: 'X-RawNode-SDSPA-Preserve-Scroll',
  TITLE: 'X-RawNode-SDSPA-Title',
  TITLE_STRATEGY: 'X-RawNode-SDSPA-Title-Strategy',
  REGIONS: 'X-RawNode-SDSPA-Regions',
  LAYOUT: 'X-RawNode-SDSPA-Layout',
  COMPONENT: 'X-RawNode-SDSPA-Component',
  PAGE_MODULES: 'X-RawNode-SDSPA-Page-Modules',
  URL: 'X-RawNode-SDSPA-URL',
  BUILD: 'X-RawNode-SDSPA-Build',
  TRACE: 'X-RawNode-SDSPA-Trace',
  ACCEPTED: 'X-RawNode-SDSPA-Accepted',
  ERROR: 'X-RawNode-SDSPA-Error',
});

export const SDSPA_REQUEST_HEADERS = Object.freeze([
  'X-RawNode-SDSPA',
  'X-RawNode-SPA',
  'X-RawPress-SPA',
  'X-RN-SDSPA',
]);

export const SDSPA_QUERY_KEYS = Object.freeze([
  '__rawnode_sdspa',
  '__rawnode_spa',
  '__rn_sdspa',
  '__raw_spa_mode',
]);

export const SDSPA_VARY_HEADERS = Object.freeze([
  'X-RawNode-SDSPA',
  'X-RawNode-SPA',
  'X-RawPress-SPA',
  'Accept',
]);

export const SDSPA_HEAD_TEMPLATE_ID = '__RAWPRESS_SPA_HEAD__';
export const SDSPA_HEAD_TEMPLATE_ATTR = 'data-rn-sdspa-head';
export const SDSPA_MANIFEST_ID = '__RAWNODE_SDSPA_MANIFEST__';

const TRUE = new Set([
  '1', 'true', 'yes', 'y', 'on', 'enabled', 'enable', 'sdspa', 'spa',
]);
const FALSE = new Set([
  '0', 'false', 'no', 'n', 'off', 'disabled', 'disable',
]);

function normalizeHeaderName(name) {
  return String(name || '').trim().toLowerCase();
}

export function truthy(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value === undefined || value === null) return fallback;

  const text = String(value).trim().toLowerCase();
  if (!text) return fallback;
  if (TRUE.has(text)) return true;
  if (FALSE.has(text)) return false;
  return fallback;
}

export function getRequestHeader(req, name, fallback = undefined) {
  const key = normalizeHeaderName(name);
  if (!key) return fallback;

  try {
    if (typeof req?.header === 'function') {
      const result = req.header(key, undefined);
      if (result !== undefined && result !== null) return result;
    }
  } catch {}

  const headers = req?.headers || req?.raw?.headers || null;
  if (!headers) return fallback;

  return headers[key] ?? headers[name] ?? fallback;
}

export function getQueryValue(req, key, fallback = undefined) {
  try {
    if (typeof req?.input === 'function') {
      const value = req.input(key, undefined);
      if (value !== undefined && value !== null) return value;
    }
  } catch {}

  try {
    const url = String(req?.url || req?.raw?.url || '');
    const offset = url.indexOf('?');
    if (offset === -1) return fallback;
    const params = new URLSearchParams(url.slice(offset + 1));
    const value = params.get(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

export function detectSdspaRequest(req, options = {}) {
  const headerNames = Array.isArray(options.headers) && options.headers.length
    ? options.headers
    : SDSPA_REQUEST_HEADERS;
  const queryKeys = Array.isArray(options.queryKeys) && options.queryKeys.length
    ? options.queryKeys
    : SDSPA_QUERY_KEYS;

  for (const key of queryKeys) {
    const value = getQueryValue(req, key, undefined);
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return {
        enabled: truthy(value, true),
        source: 'query',
        key,
        value,
        legacy: key === '__raw_spa_mode',
      };
    }
  }

  for (const name of headerNames) {
    const value = getRequestHeader(req, name, undefined);
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return {
        enabled: truthy(value, true),
        source: 'header',
        key: name,
        value,
        legacy: normalizeHeaderName(name) === 'x-rawpress-spa',
      };
    }
  }

  const requestedWith = String(
    getRequestHeader(req, 'x-requested-with', '') || '',
  ).toLowerCase();

  if (
    requestedWith === 'rawnodesdspa'
    || requestedWith === 'rawnode-spa'
    || requestedWith === 'rawnode'
  ) {
    return {
      enabled: true,
      source: 'header',
      key: 'x-requested-with',
      value: requestedWith,
      legacy: false,
    };
  }

  return {
    enabled: false,
    source: null,
    key: null,
    value: null,
    legacy: false,
  };
}

export function isSdspaRequest(req, options = {}) {
  return detectSdspaRequest(req, options).enabled === true;
}

export function setHeader(res, name, value) {
  if (!res || !name || value === undefined || value === null) return;

  try {
    if (typeof res.header === 'function') return res.header(name, String(value));
    if (typeof res.setHeader === 'function') return res.setHeader(name, String(value));
    if (typeof res.raw?.setHeader === 'function') {
      return res.raw.setHeader(name, String(value));
    }
  } catch {}
}

export function getResponseHeader(res, name) {
  try {
    if (typeof res?.raw?.getHeader === 'function') return res.raw.getHeader(name);
    if (typeof res?.getHeader === 'function') return res.getHeader(name);
  } catch {}
  return undefined;
}

export function appendVary(res, values = SDSPA_VARY_HEADERS) {
  const list = Array.isArray(values) ? values : [values];
  const seen = new Map();
  const current = getResponseHeader(res, 'Vary');

  for (const entry of String(current || '').split(',')) {
    const value = entry.trim();
    if (value) seen.set(value.toLowerCase(), value);
  }

  for (const entry of list) {
    const value = String(entry || '').trim();
    if (value && !seen.has(value.toLowerCase())) {
      seen.set(value.toLowerCase(), value);
    }
  }

  if (seen.size) setHeader(res, 'Vary', Array.from(seen.values()).join(', '));
}

export const appendSdspaVary = appendVary;

export function safeJson(value, fallback = 'null') {
  try {
    return JSON.stringify(value)
      .replace(/</g, '\\u003C')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  } catch {
    return fallback;
  }
}

export function normalizeStringArray(value) {
  if (value === undefined || value === null || value === false || value === '') {
    return [];
  }

  const list = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(
    list
      .map((entry) => String(entry || '').trim())
      .filter(Boolean),
  ));
}

export function setSdspaHeaders(res, meta = {}) {
  setHeader(res, SDSPA_HEADER.ENABLED, '1');
  setHeader(res, SDSPA_HEADER.ACCEPTED, meta.accepted === false ? '0' : '1');
  setHeader(res, SDSPA_HEADER.VERSION, String(meta.version || SDSPA_VERSION));

  if (meta.target) setHeader(res, SDSPA_HEADER.TARGET, meta.target);
  if (meta.layoutTarget) {
    setHeader(res, SDSPA_HEADER.LAYOUT_TARGET, meta.layoutTarget);
  }
  if (meta.component) setHeader(res, SDSPA_HEADER.COMPONENT, meta.component);
  if (meta.url) setHeader(res, SDSPA_HEADER.URL, meta.url);
  if (meta.build) setHeader(res, SDSPA_HEADER.BUILD, meta.build);
  if (meta.trace) setHeader(res, SDSPA_HEADER.TRACE, meta.trace);

  setHeader(res, SDSPA_HEADER.MORPH, meta.morph === true ? '1' : '0');
  setHeader(
    res,
    SDSPA_HEADER.PRESERVE_SCROLL,
    meta.preserveScroll === false ? '0' : '1',
  );
  setHeader(
    res,
    SDSPA_HEADER.TITLE_STRATEGY,
    meta.titleStrategy || 'server',
  );

  if (typeof meta.title === 'string' && meta.title.trim()) {
    setHeader(res, SDSPA_HEADER.TITLE, meta.title.trim());
  }

  const regions = normalizeStringArray(meta.regions);
  if (regions.length) {
    setHeader(res, SDSPA_HEADER.REGIONS, safeJson(regions, '[]'));
  }

  const pageModules = normalizeStringArray(meta.pageModules);
  if (pageModules.length) {
    setHeader(
      res,
      SDSPA_HEADER.PAGE_MODULES,
      safeJson(pageModules, '[]'),
    );
  }

  if (typeof meta.layout === 'string' && meta.layout.trim()) {
    setHeader(res, SDSPA_HEADER.LAYOUT, meta.layout.trim());
  } else if (meta.layout === false) {
    setHeader(res, SDSPA_HEADER.LAYOUT, 'false');
  }

  appendSdspaVary(res);
}

function indexOfClosingTag(lower, tag) {
  return lower.lastIndexOf(`</${tag}>`);
}

export function extractHtmlInner(html, tag) {
  const source = String(html ?? '');
  const lower = source.toLowerCase();
  const open = lower.indexOf(`<${tag}`);
  if (open === -1) return null;
  const openEnd = lower.indexOf('>', open);
  if (openEnd === -1) return null;
  const close = indexOfClosingTag(lower, tag);
  if (close === -1 || close < openEnd) return null;
  return source.slice(openEnd + 1, close);
}

export function extractHtmlOpeningTag(html, tag) {
  const source = String(html ?? '');
  const expression = new RegExp(`<${tag}\\b([^>]*)>`, 'i');
  const match = source.match(expression);
  return match ? match[1] || '' : '';
}

export function parseHtmlAttributes(source = '') {
  const attributes = Object.create(null);
  const text = String(source || '');
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;

  while ((match = expression.exec(text))) {
    const name = String(match[1] || '').trim();
    if (!name || /^on/i.test(name)) continue;
    attributes[name] = match[2] ?? match[3] ?? match[4] ?? '';
  }

  return attributes;
}

export function buildSdspaManifest(html, options = {}) {
  const source = String(html ?? '');
  const meta = options.meta && typeof options.meta === 'object'
    ? options.meta
    : Object.create(null);

  return {
    protocol: SDSPA_VERSION,
    url: meta.url || null,
    target: meta.target || '#app',
    layoutTarget: meta.layoutTarget || null,
    layout: meta.layout ?? null,
    morph: meta.morph === true,
    preserveScroll: meta.preserveScroll !== false,
    title: meta.title || null,
    titleStrategy: meta.titleStrategy || 'server',
    regions: normalizeStringArray(meta.regions),
    pageModules: normalizeStringArray(meta.pageModules),
    build: meta.build || null,
    trace: meta.trace || null,
    htmlAttributes: parseHtmlAttributes(extractHtmlOpeningTag(source, 'html')),
    bodyAttributes: parseHtmlAttributes(extractHtmlOpeningTag(source, 'body')),
  };
}

export function toSdspaPayload(html, options = {}) {
  const source = String(html ?? '');
  const head = extractHtmlInner(source, 'head') ?? '';
  const body = extractHtmlInner(source, 'body') ?? source;
  const templateId = options.templateId || SDSPA_HEAD_TEMPLATE_ID;
  const templateAttr = options.templateAttr || SDSPA_HEAD_TEMPLATE_ATTR;
  const manifestId = options.manifestId || SDSPA_MANIFEST_ID;
  const manifest = buildSdspaManifest(source, options);

  return [
    `<template id="${templateId}" ${templateAttr}="1">${head}</template>`,
    `<script type="application/json" id="${manifestId}">${safeJson(manifest)}</script>`,
    body,
  ].join('');
}

export function normalizeViewName(value) {
  if (typeof value !== 'string') return value;
  let result = value.trim();
  if (!result) return result;
  if (result.endsWith('.rnv.js')) result = result.slice(0, -'.rnv.js'.length);
  if (result.endsWith('.rnv')) result = result.slice(0, -'.rnv'.length);
  return result;
}

export async function resolveMaybe(value, fallback, ...args) {
  const candidate = value === undefined ? fallback : value;
  if (typeof candidate === 'function') return await candidate(...args);
  return candidate;
}

export function nowMs() {
  try {
    if (
      typeof performance !== 'undefined'
      && typeof performance.now === 'function'
    ) {
      return performance.now();
    }
  } catch {}
  return Date.now();
}

export default Object.freeze({
  SDSPA_VERSION,
  SDSPA_HEADER,
  SDSPA_REQUEST_HEADERS,
  SDSPA_QUERY_KEYS,
  SDSPA_VARY_HEADERS,
  SDSPA_HEAD_TEMPLATE_ID,
  SDSPA_HEAD_TEMPLATE_ATTR,
  SDSPA_MANIFEST_ID,
  truthy,
  getRequestHeader,
  getQueryValue,
  detectSdspaRequest,
  isSdspaRequest,
  setHeader,
  getResponseHeader,
  appendVary,
  appendSdspaVary,
  safeJson,
  normalizeStringArray,
  setSdspaHeaders,
  extractHtmlInner,
  extractHtmlOpeningTag,
  parseHtmlAttributes,
  buildSdspaManifest,
  toSdspaPayload,
  normalizeViewName,
  resolveMaybe,
  nowMs,
});
