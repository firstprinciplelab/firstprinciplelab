'use strict';

import {
  SDSPA_HEADERS,
  SDSPA_HTML_MEDIA_TYPE,
  SDSPA_INITIAL_PAGE_ID,
  SDSPA_LEGACY_HEAD_TEMPLATE_ID,
  SDSPA_MANIFEST_ID,
  SDSPA_MEDIA_TYPE,
  SDSPA_PAYLOAD_ID,
  SDSPA_PROTOCOL_VERSION,
  SDSPA_VARY_HEADERS,
} from '../core/constants.js';
import { jsonBytes, safeJson } from '../core/support.js';
import { SdspaProtocolError } from '../core/errors.js';
import {
  extractElementInner as extractStructuredElementInner,
  injectBeforeElementClose,
} from '../server/SdspaHtmlDocument.js';

export const SDSPA_VERSION = SDSPA_PROTOCOL_VERSION;
export const SDSPA_HEADER = SDSPA_HEADERS;
export const SDSPA_HEAD_TEMPLATE_ID = SDSPA_LEGACY_HEAD_TEMPLATE_ID;
export const SDSPA_HEAD_TEMPLATE_ATTR = 'data-rn-sdspa-head';

export function setHeader(res, name, value) {
  if (!res || !name || value == null) return res;
  try {
    if (typeof res.header === 'function') { res.header(name, String(value)); return res; }
    if (typeof res.setHeader === 'function') { res.setHeader(name, String(value)); return res; }
    if (typeof res.raw?.setHeader === 'function') { res.raw.setHeader(name, String(value)); return res; }
  } catch {}
  return res;
}
export function getResponseHeader(res, name) {
  try { return res?.raw?.getHeader?.(name) ?? res?.getHeader?.(name); }
  catch { return undefined; }
}
export function appendVary(res, values = SDSPA_VARY_HEADERS) {
  const current = String(getResponseHeader(res, 'Vary') || '').split(',').map((entry) => entry.trim()).filter(Boolean);
  const map = new Map(current.map((entry) => [entry.toLowerCase(), entry]));
  for (const entry of Array.isArray(values) ? values : [values]) {
    const text = String(entry || '').trim();
    if (text && !map.has(text.toLowerCase())) map.set(text.toLowerCase(), text);
  }
  if (map.size) setHeader(res, 'Vary', [...map.values()].join(', '));
  return res;
}
export const appendSdspaVary = appendVary;

export function setSdspaHeaders(res, page = {}, options = {}) {
  const descriptor = descriptorJson(page, false);
  const layout = descriptor.layout || {};
  setHeader(res, SDSPA_HEADERS.ENABLED, '1');
  setHeader(res, SDSPA_HEADERS.ACCEPTED, options.accepted === false ? '0' : '1');
  setHeader(res, SDSPA_HEADERS.VERSION, descriptor.protocol || descriptor.protocolVersion || SDSPA_PROTOCOL_VERSION);
  setHeader(res, SDSPA_HEADERS.NAVIGATION_ID, descriptor.navigationId);
  setHeader(res, SDSPA_HEADERS.TARGET, descriptor.target || layout.pageTarget);
  setHeader(res, SDSPA_HEADERS.LAYOUT_TARGET, descriptor.layoutTarget || layout.target);
  setHeader(res, SDSPA_HEADERS.LAYOUT, layout.key === false || layout.id === false ? 'false' : (layout.key || layout.id));
  setHeader(res, SDSPA_HEADERS.LAYOUT_BUILD, layout.build || layout.buildId);
  setHeader(res, SDSPA_HEADERS.IMPORT_MAP, descriptor.importMap || descriptor.importMapBuildId || layout.importMap);
  setHeader(res, SDSPA_HEADERS.BUILD, descriptor.build || descriptor.buildId);
  setHeader(res, SDSPA_HEADERS.COMPONENT, descriptor.component);
  setHeader(res, SDSPA_HEADERS.MORPH, descriptor.morph === false ? '0' : '1');
  setHeader(res, SDSPA_HEADERS.PRESERVE_SCROLL, descriptor.preserveScroll === false || descriptor.scroll?.preserve === false ? '0' : '1');
  setHeader(res, SDSPA_HEADERS.TITLE_STRATEGY, descriptor.titleStrategy || 'server');
  setHeader(res, SDSPA_HEADERS.URL, descriptor.url);
  setHeader(res, SDSPA_HEADERS.TRACE, descriptor.traceId);
  setHeader(res, SDSPA_HEADERS.RESPONSE, descriptor.componentOnly ? 'component' : 'document');
  if (descriptor.title) setHeader(res, SDSPA_HEADERS.TITLE, boundedHeaderValue(descriptor.title, options.maxHeaderBytes));
  const summary = (name, value) => {
    if (!Array.isArray(value) || !value.length) return;
    const encoded = safeJson(value, '[]');
    if (Buffer.byteLength(encoded) <= Math.max(1024, Number(options.maxHeaderBytes) || 16 * 1024)) setHeader(res, name, encoded);
  };
  summary(SDSPA_HEADERS.REGIONS, descriptor.regions?.map?.((entry) => entry.selector || entry.target || entry.id).filter(Boolean));
  summary(SDSPA_HEADERS.PAGE_MODULES, descriptor.modules?.map?.((entry) => entry.specifier || entry.url).filter(Boolean));
  summary(SDSPA_HEADERS.ASSETS, descriptor.assets?.map?.((entry) => entry.id || entry.url).filter(Boolean));
  appendSdspaVary(res);
  return res;
}

export function encodeSdspaManifest(page, options = {}) {
  const descriptor = descriptorJson(page, options.includeHtml !== false);
  const protocol = descriptor.protocol || descriptor.protocolVersion || SDSPA_PROTOCOL_VERSION;
  const envelope = {
    protocol,
    protocolVersion: protocol,
    page: descriptor,
  };
  const bytes = jsonBytes(envelope);
  const maximum = Math.max(1024, Number(options.maxManifestBytes) || 512 * 1024);
  if (bytes > maximum) throw new SdspaProtocolError(`SDSPA manifest exceeds ${maximum} bytes.`, { code: 'SDSPA_MANIFEST_LIMIT', details: { bytes, maximum } });
  return envelope;
}

export function serializeSdspaManifest(page, options = {}) {
  return safeJson(encodeSdspaManifest(page, options), '{}');
}

export function toSdspaJson(html, page, options = {}) {
  if (looksLikePage(html) && page === undefined) { page = html; html = page.html; }
  const descriptor = descriptorJson(page, true);
  if (!descriptor.html && html != null) descriptor.html = extractTargetHtml(String(html), descriptor.target || descriptor.layout?.pageTarget || '#app');
  const payload = encodeSdspaManifest(descriptor, { ...options, includeHtml: true });
  return safeJson(payload, '{}');
}

export function toSdspaPayload(html, page = {}, options = {}) {
  // Legacy callers passed only (html, options). Preserve that API by deriving a
  // descriptor from the document when the second argument is not page-like.
  if (!looksLikePage(page)) { options = page || {}; page = documentDescriptor(html, options.page || options.meta || {}); }
  const descriptor = descriptorJson(page, true);
  if (!descriptor.html) descriptor.html = extractTargetHtml(String(html ?? ''), descriptor.target || descriptor.layout?.pageTarget || '#app');
  const manifest = serializeSdspaManifest(descriptor, { ...options, includeHtml: true });
  const head = descriptor.head?.html || extractHtmlInner(html, 'head') || '';
  const regionTemplates = (descriptor.regions || []).map((region) => {
    const selector = region.selector || region.target || (region.id ? `#${region.id}` : null);
    if (!selector) return '';
    return `<template data-rn-sdspa-region-template="${escapeAttribute(selector)}">${region.html || ''}</template>`;
  }).join('');
  return [
    `<template id="${SDSPA_LEGACY_HEAD_TEMPLATE_ID}" data-rn-sdspa-head>${head}</template>`,
    regionTemplates,
    `<script type="application/json" id="${SDSPA_MANIFEST_ID}">${manifest}</script>`,
    `<script type="application/json" id="${SDSPA_PAYLOAD_ID}">${safeJson({ protocol: descriptor.protocol, page: descriptor }, '{}')}</script>`,
  ].join('');
}

export function injectInitialSdspaDocument(html, page, options = {}) {
  let source = String(html ?? '');
  const descriptor = descriptorJson(page, true);
  if (!descriptor.html) descriptor.html = extractTargetHtml(source, descriptor.target || descriptor.layout?.pageTarget || '#app');
  const manifest = serializeSdspaManifest(descriptor, { ...options, includeHtml: true });
  const initial = `<script type="application/json" id="${SDSPA_INITIAL_PAGE_ID}">${manifest}</script>`;
  const config = `<script type="application/json" id="__RAWNODE_SDSPA_CONFIG__">${safeJson(options.config || {}, '{}')}</script>`;
  const client = options.client === false ? '' : `<script type="module" src="${escapeAttribute(options.clientPath || '/assets/js/rawnode-sdspa.js')}" data-rn-sdspa-client data-rn-sdspa-runtime="1"></script>`;
  source = markDocument(source, descriptor);
  if (!source.includes(`id="${SDSPA_INITIAL_PAGE_ID}"`) && !source.includes(`id='${SDSPA_INITIAL_PAGE_ID}'`)) source = injectBeforeBodyEnd(source, `${initial}${config}${client}`);
  return source;
}

export function sendSdspaResponse(res, html, page, request, options = {}) {
  const descriptor = descriptorJson(page, true);
  setSdspaHeaders(res, descriptor, { ...options, accepted: request?.accepted !== false });
  const json = options.json === true || request?.wantsJson?.() === true || /application\/vnd\.rawnode\.sdspa\+json/i.test(String(request?.accept || ''));
  if (json) {
    setHeader(res, 'Content-Type', `${SDSPA_MEDIA_TYPE}; charset=utf-8`);
    return toSdspaJson(html, descriptor, options);
  }
  setHeader(res, 'Content-Type', `${SDSPA_HTML_MEDIA_TYPE}; charset=utf-8`);
  return toSdspaPayload(html, descriptor, options);
}

export function normalizeStringArray(value) {
  const source = value == null || value === false ? [] : (Array.isArray(value) ? value : String(value).split(','));
  return [...new Set(source.map((entry) => String(entry || '').trim()).filter(Boolean))];
}
// export function extractHtmlInner(html, tag) {
//   const source = String(html ?? '');
//   const match = source.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
//   return match ? match[1] : null;
// }

export function extractHtmlInner(
  html,
  tag,
) {
  const name = String(
    tag ?? '',
  )
    .trim()
    .toLowerCase();

  if (
    !/^[a-z][a-z0-9:_-]*$/
      .test(name)
  ) {
    return null;
  }

  return extractStructuredElementInner(
    html,
    name,
    {
      maxTags:
        250_000,
    },
  );
}
export function extractHtmlOpeningTag(html, tag) {
  const match = String(html ?? '').match(new RegExp(`<${tag}\\b([^>]*)>`, 'i'));
  return match ? match[1] || '' : '';
}
export function parseHtmlAttributes(source = '') {
  const attributes = Object.create(null);
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = expression.exec(String(source)))) {
    const name = String(match[1] || '').trim();
    if (!name || /^on/i.test(name)) continue;
    attributes[name] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attributes;
}
export function extractDocument(html) {
  const source = String(html ?? '');
  return {
    htmlAttributes: parseHtmlAttributes(extractHtmlOpeningTag(source, 'html')),
    head: extractHtmlInner(source, 'head') || '',
    body: extractHtmlInner(source, 'body') ?? source,
    bodyAttributes: parseHtmlAttributes(extractHtmlOpeningTag(source, 'body')),
  };
}
export function buildSdspaManifest(html, options = {}) { return documentDescriptor(html, options.meta || options.page || options); }
export function normalizeViewName(value) {
  if (typeof value !== 'string') return value;
  return value.trim().replace(/\.rnv(?:\.js)?$/, '');
}
export async function resolveMaybe(value, fallback, ...args) { const selected = value === undefined ? fallback : value; return typeof selected === 'function' ? await selected(...args) : selected; }
export function nowMs() { return globalThis.performance?.now?.() ?? Date.now(); }

function descriptorJson(page, includeHtml = true) {
  const value = typeof page?.toJSON === 'function' ? page.toJSON({ includeHtml }) : structuredCloneSafe(page || {});
  if (value.page && !value.html && value.page.html != null) value.html = value.page.html;
  if (!includeHtml) value.html = null;
  return value;
}
function documentDescriptor(html, meta = {}) {
  const source = String(html ?? '');
  const target = meta.target || '#app';
  return {
    protocol: SDSPA_PROTOCOL_VERSION,
    id: meta.id || `page-${Date.now()}`,
    navigationId: meta.navigationId || null,
    url: meta.url || null,
    status: meta.status || 200,
    target,
    layoutTarget: meta.layoutTarget || '#rn-layout',
    layout: meta.layout || { key: meta.layoutName || 'layouts.app', target: meta.layoutTarget || '#rn-layout', pageTarget: target },
    title: meta.title || extractTitle(source),
    html: extractTargetHtml(source, target),
    head: { html: extractHtmlInner(source, 'head') || '' },
    regions: meta.regions || [],
    assets: meta.assets || [],
    modules: meta.modules || meta.pageModules || [],
    state: meta.state || {},
    morph: meta.morph !== false,
    preserveScroll: meta.preserveScroll !== false,
  };
}
function markDocument(html, page) {
  const attributes = [
    ['data-rn-sdspa', '1'],
    ['data-rn-sdspa-protocol', page.protocol || SDSPA_PROTOCOL_VERSION],
    ['data-rn-sdspa-page', page.id],
    ['data-rn-sdspa-target', page.target || page.layout?.pageTarget],
    ['data-rn-sdspa-layout-target', page.layoutTarget || page.layout?.target],
    ['data-rn-sdspa-layout', page.layout?.key ?? page.layout?.id],
    ['data-rn-sdspa-layout-build', page.layout?.build],
    ['data-rn-sdspa-import-map', page.importMap || page.layout?.importMap],
  ].filter(([, value]) => value != null && value !== false).map(([name, value]) => `${name}="${escapeAttribute(value)}"`).join(' ');
  if (/<html\b/i.test(html)) return html.replace(/<html\b([^>]*)>/i, (_match, existing) => `<html${existing} ${attributes}>`);
  return `<!doctype html><html ${attributes}><head></head><body>${html}</body></html>`;
}
// function injectBeforeBodyEnd(html, content) { return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${content}</body>`) : `${html}${content}`; }
function injectBeforeBodyEnd(
  html,
  content,
) {
  return injectBeforeElementClose(
    html,
    'body',
    content,
    {
      maxTags:
        250_000,

      /*
       * Preserve the existing fragment-document fallback:
       * when no structural body exists, append the payload.
       */
      appendWhenMissing:
        true,
    },
  );
}
function extractTitle(html) { const value = extractHtmlInner(html, 'title'); return value ? value.replace(/<[^>]+>/g, '').trim() : null; }
// function extractTargetHtml(html, selector) {
//   if (String(selector).startsWith('#')) {
//     const id = escapeRegex(String(selector).slice(1));
//     const match = String(html).match(new RegExp(`<([A-Za-z][\\w:-]*)\\b[^>]*\\bid=(?:"${id}"|'${id}')[^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
//     if (match) return match[2];
//   }
//   return extractHtmlInner(html, 'body') ?? String(html ?? '');
// }
function extractTargetHtml(
  html,
  selector,
) {
  const source =
    String(html ?? '');

  const extracted =
    extractStructuredElementInner(
      source,
      selector,
      {
        maxTags:
          250_000,
      },
    );

  if (extracted != null) {
    return extracted;
  }

  return (
    extractHtmlInner(
      source,
      'body',
    )
    ?? source
  );
}
function looksLikePage(value) { return value && typeof value === 'object' && ('html' in value || 'layout' in value || 'protocol' in value || typeof value.toJSON === 'function'); }
function boundedHeaderValue(value, maximum = 16 * 1024) { const text = String(value); return Buffer.byteLength(text) <= maximum ? text : text.slice(0, Math.max(0, maximum / 2)); }
function escapeAttribute(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]); }
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value || {})); } }
