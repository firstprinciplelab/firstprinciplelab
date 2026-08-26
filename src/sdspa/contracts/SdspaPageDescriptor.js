'use strict';

import { deepFreeze, isPlainObject, jsonBytes } from '../core/support.js';
import {
  inferSdspaViewFormat,
  normalizeSdspaViewFormat,
} from '../core/SdspaViewFormat.js';
import { sanitizeObject, uniqueStrings, id as createId, byteLength } from '../support.js';
import { SdspaConfigurationError } from '../core/errors.js';
import { SdspaAssetDescriptor } from './SdspaAssetDescriptor.js';
import { SdspaModuleDescriptor } from './SdspaModuleDescriptor.js';
import { SdspaLayoutDescriptor } from './SdspaLayoutDescriptor.js';

export class SdspaPageDescriptor {
  constructor(input = {}, defaults = {}) {
    const source = typeof input === 'string' ? { html: input } : { ...(input || {}) };
    this.protocolVersion = normalizeInteger(source.protocolVersion ?? source.protocol ?? source.version, defaults.protocolVersion || 3, 2, 3);
    this.protocol = this.protocolVersion;
    this.requestId = nullableString(source.requestId ?? defaults.requestId);
    this.traceId = nullableString(source.traceId ?? source.trace?.id ?? defaults.traceId);
    this.navigationId = nullableString(source.navigationId ?? defaults.navigationId);
    this.buildId = nullableString(source.buildId ?? source.build ?? defaults.buildId);
    this.build = this.buildId;
    this.importMapBuildId = nullableString(source.importMapBuildId ?? source.importMap ?? defaults.importMapBuildId);
    this.importMapHash = nullableString(source.importMapHash ?? defaults.importMapHash);
    this.importMap = this.importMapBuildId;
    this.url = String(source.url || defaults.url || '/');
    this.canonicalUrl = nullableString(source.canonicalUrl ?? defaults.canonicalUrl);
    this.status = normalizeInteger(source.status, defaults.status || 200, 100, 599);
    this.target = String(source.target || source.layout?.pageTarget || defaults.target || '#app');
    this.layoutTarget = String(source.layoutTarget || source.layout?.target || defaults.layoutTarget || '#rn-layout');
    this.layout = source.layout instanceof SdspaLayoutDescriptor
      ? source.layout
      : new SdspaLayoutDescriptor(source.layout ?? defaults.layout ?? 'layouts.app', {
          target: this.layoutTarget,
          pageTarget: this.target,
          buildId: this.buildId,
          importMapBuildId: this.importMapBuildId,
          importMapHash: this.importMapHash,
        });
    this.id = String(source.id || source.pageId || source.page?.id || defaults.id || createId('page'));
    this.title = nullableString(source.title ?? source.page?.title ?? defaults.title);
    this.titleStrategy = String(source.titleStrategy || defaults.titleStrategy || 'server');
    this.kind = String(source.kind || source.type || defaults.kind || 'view');
    this.component = nullableString(source.component ?? source.metadata?.component ?? defaults.component);
    this.view = nullableString(source.view ?? defaults.view);
    this.format = normalizeFormat(
      source.format
      ?? source.viewFormat
      ?? source.metadata?.viewFormat
      ?? source.metadata?.format
      ?? defaults.format
      ?? inferFormat(this.view),
    );
    this.html = String(source.html ?? source.page?.html ?? source.content ?? source.body ?? defaults.html ?? '');
    this.documentHtml = source.documentHtml == null ? null : String(source.documentHtml);
    this.document = normalizeDocument(source.document ?? defaults.document);
    this.head = normalizeHead(source.head ?? defaults.head ?? {});
    this.regions = Object.freeze(normalizeRegions(source.regions ?? defaults.regions ?? [], defaults.limits));
    this.assets = SdspaAssetDescriptor.list(source.assets ?? defaults.assets ?? [], { owner: this.id, scope: 'page' });
    this.modules = SdspaModuleDescriptor.list(source.modules ?? source.pageModules ?? defaults.modules ?? [], { scope: 'page', timeoutMs: defaults.moduleTimeoutMs || 15_000 });
    this.state = deepFreeze(sanitizeObject(source.state ?? source.page?.state ?? source.ctx ?? defaults.state ?? {}, { maxDepth: 24, maxKeys: 4_096, maxArray: 2_048 }));
    this.redirect = normalizeRedirect(source.redirect);
    this.errors = Object.freeze(normalizeErrors(source.errors));
    this.morph = source.morph ?? defaults.morph ?? true;
    this.preserveScroll = source.preserveScroll ?? source.scroll?.preserve ?? defaults.preserveScroll ?? true;
    this.history = deepFreeze({ mode: 'push', ...(defaults.history || {}), ...(source.history || {}) });
    this.cache = deepFreeze({ enabled: true, ttlMs: 30_000, private: true, ...(defaults.cache || {}), ...(source.cache || {}) });
    this.prefetch = deepFreeze({ enabled: true, mode: 'intent', ...(defaults.prefetch || {}), ...(source.prefetch || {}) });
    this.hydration = deepFreeze({ mode: 'auto', required: false, ...(defaults.hydration || {}), ...(source.hydration || {}) });
    this.transition = deepFreeze({ name: null, ...(defaults.transition || {}), ...(source.transition || {}) });
    this.focus = deepFreeze({ restore: true, target: null, autofocus: true, announce: true, ...(defaults.focus || {}), ...(source.focus || {}) });
    this.scroll = deepFreeze({ preserve: this.preserveScroll, restore: true, topOnNavigate: true, anchor: true, ...(defaults.scroll || {}), ...(source.scroll || {}) });
    this.shellMode = String(source.shellMode || defaults.shellMode || 'preserve');
    this.componentOnly = source.componentOnly === true || source.response === 'component' || this.shellMode === 'component';
    this.security = deepFreeze({ sameOrigin: true, allowInlineScripts: false, nonce: null, allowedModulePrefixes: ['#', '/assets/js/', './', '../'], ...(defaults.security || {}), ...(source.security || {}) });
    this.metadata = deepFreeze(sanitizeObject(source.metadata || source.meta || {}, { maxDepth: 16, maxKeys: 1_024, maxArray: 512 }));
    this.meta = this.metadata;
    this.createdAt = Number(source.createdAt || Date.now());
    this.generatedAt = source.generatedAt || new Date(this.createdAt).toISOString();
    this.fingerprint = nullableString(source.fingerprint);

    validateDescriptor(this, defaults.limits || {});
    Object.freeze(this);
  }

  allAssets() {
    return Object.freeze([...this.assets]);
  }

  toJSON(options = {}) {
    const includeHtml = options.includeHtml !== false;
    const layout = this.layout.toJSON();
    const result = {
      protocol: this.protocolVersion,
      protocolVersion: this.protocolVersion,
      version: this.protocolVersion,
      requestId: this.requestId,
      traceId: this.traceId,
      navigationId: this.navigationId,
      buildId: this.buildId,
      build: this.build,
      importMapBuildId: this.importMapBuildId,
      importMapHash: this.importMapHash,
      importMap: this.importMap,
      url: this.url,
      canonicalUrl: this.canonicalUrl,
      status: this.status,
      target: this.target,
      layoutTarget: this.layoutTarget,
      layout,
      id: this.id,
      title: this.title,
      titleStrategy: this.titleStrategy,
      kind: this.kind,
      component: this.component,
      view: this.view,
      format: this.format,
      viewFormat: this.format,
      html: includeHtml ? this.html : null,
      document: this.document,
      componentOnly: this.componentOnly,
      response: this.componentOnly ? 'component' : 'document',
      head: cloneHead(this.head),
      regions: this.regions.map((entry) => ({ ...entry })),
      assets: this.assets.map((entry) => entry.toJSON()),
      modules: this.modules.map((entry) => entry.toJSON()),
      pageModules: this.modules.map((entry) => entry.specifier),
      state: this.state,
      redirect: this.redirect,
      errors: this.errors.map((entry) => ({ ...entry })),
      morph: this.morph,
      preserveScroll: this.preserveScroll,
      history: this.history,
      cache: this.cache,
      prefetch: this.prefetch,
      hydration: this.hydration,
      transition: this.transition,
      focus: this.focus,
      scroll: this.scroll,
      shellMode: this.shellMode,
      security: this.security,
      metadata: this.metadata,
      meta: this.metadata,
      createdAt: this.createdAt,
      generatedAt: this.generatedAt,
      fingerprint: this.fingerprint,
    };
    if (options.includeDocumentHtml === true && this.documentHtml != null) result.documentHtml = this.documentHtml;
    return result;
  }

  static from(value, defaults = {}) { return value instanceof SdspaPageDescriptor ? value : new SdspaPageDescriptor(value, defaults); }
}

function normalizeHead(value) {
  if (typeof value === 'string') return deepFreeze({ html: value, title: null, description: null, canonical: null, meta: [], links: [], scripts: [], jsonLd: null });
  const source = isPlainObject(value) ? value : {};
  return deepFreeze({
    html: source.html == null ? '' : String(source.html),
    title: nullableString(source.title),
    description: nullableString(source.description),
    canonical: nullableString(source.canonical),
    meta: Array.isArray(source.meta) ? source.meta.slice(0, 512).map(safeRecord) : [],
    links: Array.isArray(source.links || source.link) ? (source.links || source.link).slice(0, 512).map(safeRecord) : [],
    scripts: Array.isArray(source.scripts) ? source.scripts.slice(0, 256).map(safeRecord) : [],
    jsonLd: source.jsonLd || null,
  });
}
function cloneHead(head) { return { ...head, meta: head.meta.map((entry) => ({ ...entry })), links: head.links.map((entry) => ({ ...entry })), scripts: head.scripts.map((entry) => ({ ...entry })) }; }
function safeRecord(value) { return isPlainObject(value) ? { ...value } : {}; }
function normalizeRegions(value, limits = {}) {
  const source = value == null ? [] : (Array.isArray(value) ? value : [value]);
  const maximum = Math.max(1, Number(limits.maxRegions) || 128);
  const output = [];
  for (const [index, entry] of source.entries()) {
    if (output.length >= maximum) break;
    if (typeof entry === 'string') output.push({ name: entry.replace(/^[#.]/, '') || `region-${index}`, selector: entry, html: null, mode: 'replace', morph: true, required: false, owner: 'sdspa:region' });
    else if (isPlainObject(entry) && (entry.selector || entry.target)) output.push({
      name: String(entry.name || String(entry.selector || entry.target).replace(/^[#.]/, '') || `region-${index}`),
      selector: String(entry.selector || entry.target),
      html: entry.html == null ? null : String(entry.html),
      mode: entry.mode || 'replace',
      morph: entry.morph !== false,
      required: entry.required === true,
      owner: entry.owner || 'sdspa:region',
    });
  }
  return output;
}
function normalizeDocument(value) {
  if (!value || typeof value !== 'object') return null;
  return deepFreeze({
    head: String(value.head || ''),
    body: String(value.body || ''),
    htmlAttributes: isPlainObject(value.htmlAttributes) ? { ...value.htmlAttributes } : {},
    bodyAttributes: isPlainObject(value.bodyAttributes) ? { ...value.bodyAttributes } : {},
  });
}
function normalizeRedirect(value) {
  if (!value) return null;
  if (typeof value === 'string') return deepFreeze({ url: value, status: 302, replace: false, external: false });
  return deepFreeze({ url: String(value.url || value.location || ''), status: normalizeInteger(value.status, 302, 300, 399), replace: value.replace === true, external: value.external === true });
}
function normalizeErrors(value) {
  const source = Array.isArray(value) ? value : value ? [value] : [];
  return source.slice(0, 128).map((entry) => typeof entry === 'string' ? { message: entry, code: null } : { name: entry?.name || 'Error', code: entry?.code || null, message: entry?.message || String(entry), status: entry?.status || null });
}
function validateDescriptor(page, limits) {
  if (!/^#[A-Za-z][\w:.-]*$|^\.[A-Za-z][\w:-]*(?:\.[A-Za-z][\w:-]*)*$|^\[[^\]\r\n]+\]$/.test(page.target) && !/^[A-Za-z][\w-]*$/.test(page.target)) {
    throw new SdspaConfigurationError(`Invalid SDSPA page target '${page.target}'.`, { code: 'SDSPA_PAGE_TARGET_INVALID' });
  }
  const maxHtmlBytes = Number(limits.maxHtmlBytes) || 4 * 1024 * 1024;
  const maxStateBytes = Number(limits.maxStateBytes) || 512 * 1024;
  const maxAssets = Number(limits.maxAssets) || 512;
  const maxTitleBytes = Number(limits.maxTitleBytes) || 8 * 1024;
  if (byteLength(page.html) > maxHtmlBytes) throw new SdspaConfigurationError('SDSPA page HTML exceeds configured limit.', { code: 'SDSPA_PAGE_HTML_LIMIT' });
  if (jsonBytes(page.state) > maxStateBytes) throw new SdspaConfigurationError('SDSPA page state exceeds configured limit.', { code: 'SDSPA_PAGE_STATE_LIMIT' });
  if (page.assets.length + page.modules.length > maxAssets) throw new SdspaConfigurationError('SDSPA page asset count exceeds configured limit.', { code: 'SDSPA_PAGE_ASSET_LIMIT' });
  if (page.title && byteLength(page.title) > maxTitleBytes) throw new SdspaConfigurationError('SDSPA page title exceeds configured limit.', { code: 'SDSPA_PAGE_TITLE_LIMIT' });
  const ids = uniqueStrings([...page.assets.map((entry) => entry.id), ...page.modules.map((entry) => entry.id)]);
  if (ids.length !== page.assets.length + page.modules.length) throw new SdspaConfigurationError('SDSPA page contains duplicate asset or module identifiers.', { code: 'SDSPA_PAGE_IDENTIFIER_DUPLICATE' });
}
function normalizeInteger(value, fallback, minimum, maximum) { const number = Number(value); return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, Math.trunc(number))) : fallback; }
function nullableString(value) { return value == null || value === '' ? null : String(value); }
function normalizeFormat(value) {
  return normalizeSdspaViewFormat(value, {
    allowAuto: false,
    acceptAliases: true,
    fallback: 'rnv',
    field: 'page.format',
  });
}
function inferFormat(view) {
  return inferSdspaViewFormat(view)?.format || 'rnv';
}

export default SdspaPageDescriptor;
