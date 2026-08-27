import { SdspaProtocolError } from '../support/errors.js';
import { parseHtmlDocument, sanitizeFragment, sameOriginUrl } from '../support/dom.js';

const VERSION = 3;
const MINIMUM_VERSION = 2;
const PAYLOAD_IDS = ['__RAWNODE_SDSPA_INITIAL_PAGE__', '__RAWNODE_SDSPA_PAYLOAD__', '__RAWNODE_SDSPA_MANIFEST__'];

export class ResponseParser {
  constructor(options = {}) {
    this.minimumVersion = Number(options.minimumVersion || MINIMUM_VERSION);
    this.maximumVersion = Number(options.maximumVersion || VERSION);
    this.sameOrigin = options.sameOrigin !== false;
    this.allowedModulePrefixes = options.allowedModulePrefixes || ['#', '/', './', '../'];
  }

  initial(documentNode = document) {
    for (const id of PAYLOAD_IDS) {
      const node = documentNode.getElementById(id);
      if (!node?.textContent) continue;
      try {
        const parsed = JSON.parse(node.textContent);
        const source = this.materializeDocumentPage(
          { ...(parsed.page || parsed) },
          documentNode,
        );
        return this.normalize(source, { source: 'initial-document' });
      } catch (error) {
        throw new SdspaProtocolError(`Invalid initial SDSPA descriptor in #${id}.`, { cause: error, code: 'SDSPA_INITIAL_DESCRIPTOR_INVALID' });
      }
    }
    return this.fromDocument(documentNode);
  }

  async response(response, context = {}) {
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    const navigationId = response.headers.get('x-rawnode-sdspa-navigation') || context.navigationId || null;
    if (contentType.includes('application/vnd.rawnode.sdspa+json') || contentType.includes('application/json')) {
      let parsed;
      try { parsed = await response.json(); }
      catch (error) { throw new SdspaProtocolError('SDSPA response is not valid JSON.', { cause: error, code: 'SDSPA_RESPONSE_JSON_INVALID', navigationId }); }
      return this.normalize(parsed.page || parsed, { source: 'response-json', navigationId, status: response.status, responseUrl: response.url });
    }
    const text = await response.text();
    return this.html(text, { source: 'response-html', navigationId, status: response.status, responseUrl: response.url });
  }

  html(html, context = {}) {
    const parsedDocument = parseHtmlDocument(html);
    for (const id of ['__RAWNODE_SDSPA_PAYLOAD__', '__RAWNODE_SDSPA_MANIFEST__', '__RAWNODE_SDSPA_INITIAL_PAGE__']) {
      const node = parsedDocument.getElementById(id);
      if (!node?.textContent) continue;
      try {
        const parsed = JSON.parse(node.textContent);
        const source = this.materializeDocumentPage(
          { ...(parsed.page || parsed) },
          parsedDocument,
        );
        return this.normalize(source, context);
      } catch (error) {
        if (error instanceof SdspaProtocolError) throw error;
        throw new SdspaProtocolError(`Invalid SDSPA HTML envelope descriptor #${id}.`, { cause: error, code: 'SDSPA_HTML_DESCRIPTOR_INVALID', navigationId: context.navigationId });
      }
    }
    return this.normalize({
      protocol: Number(responseMeta(parsedDocument, 'rawnode-sdspa-protocol') || VERSION),
      navigationId: context.navigationId || null,
      url: context.responseUrl || location.href,
      status: context.status || 200,
      title: parsedDocument.title,
      html: this.extractPageHtml(parsedDocument, responseMeta(parsedDocument, 'rawnode-sdspa-target') || '#app'),
      document: documentContract(parsedDocument),
      layout: {
        key: responseMeta(parsedDocument, 'rawnode-sdspa-layout') || 'layouts.app',
        target: responseMeta(parsedDocument, 'rawnode-sdspa-layout-target') || '#rn-layout',
        pageTarget: responseMeta(parsedDocument, 'rawnode-sdspa-target') || '#app',
        build: responseMeta(parsedDocument, 'rawnode-sdspa-layout-build') || null,
        importMap: responseMeta(parsedDocument, 'rawnode-sdspa-import-map') || null,
      },
      assets: parseDeclaredAssets(parsedDocument),
      modules: parseDeclaredModules(parsedDocument),
      head: { html: parsedDocument.head.innerHTML },
    }, context);
  }

  fromDocument(documentNode = document) {
    const root = documentNode.documentElement;
    return this.normalize({
      protocol: Number(root.dataset.rnSdspaProtocol || responseMeta(documentNode, 'rawnode-sdspa-protocol') || VERSION),
      id: root.dataset.rnSdspaPage || `initial-${Date.now()}`,
      url: location.href,
      title: documentNode.title,
      html: documentNode.querySelector(root.dataset.rnSdspaTarget || '#app')?.innerHTML || documentNode.body.innerHTML,
      document: documentContract(documentNode),
      layout: {
        key: root.dataset.rnSdspaLayout || responseMeta(documentNode, 'rawnode-sdspa-layout') || 'layouts.app',
        target: root.dataset.rnSdspaLayoutTarget || '#rn-layout',
        pageTarget: root.dataset.rnSdspaTarget || '#app',
        build: root.dataset.rnSdspaLayoutBuild || responseMeta(documentNode, 'rawnode-sdspa-layout-build') || null,
        importMap: root.dataset.rnSdspaImportMap || responseMeta(documentNode, 'rawnode-sdspa-import-map') || null,
      },
      assets: parseDeclaredAssets(documentNode),
      modules: parseDeclaredModules(documentNode),
      head: { html: documentNode.head.innerHTML },
      componentOnly: true,
      initial: true,
    }, { source: 'document-fallback' });
  }

  /* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:BROWSER_SYNC_BEGIN */
  materializeDocumentPage(source, documentNode) {
    const page = source && typeof source === 'object'
      ? source
      : {};
    page.document = page.document || documentContract(documentNode);

    const target = page.layout?.pageTarget || page.target || '#app';
    const extracted = this.extractPageHtml(documentNode, target);
    const componentOnly = page.componentOnly === true
      || page.response === 'component';

    /*
     * A document response is authoritative for the commit target. This repairs
     * stale or renderer-fragment descriptors while preserving explicit
     * component-only payloads.
     */
    page.html = componentOnly
      ? (page.html || extracted)
      : (extracted || page.html || '');

    return page;
  }
  /* RAWNODE_SDSPA_DOCUMENT_TARGET_MATERIALIZATION:BROWSER_SYNC_END */

  normalize(input, context = {}) {
    const source = input && typeof input === 'object' ? structuredCloneSafe(input) : {};
    const protocol = Number(source.protocol || source.version || VERSION);
    if (!Number.isFinite(protocol) || protocol < this.minimumVersion || protocol > this.maximumVersion) {
      throw new SdspaProtocolError(`Unsupported SDSPA protocol version '${source.protocol || source.version}'.`, {
        code: 'SDSPA_PROTOCOL_VERSION_UNSUPPORTED',
        navigationId: context.navigationId,
        details: { minimum: this.minimumVersion, maximum: this.maximumVersion, actual: source.protocol || source.version },
      });
    }
    const layoutSource = typeof source.layout === 'string' || source.layout === false ? { key: source.layout } : (source.layout || {});
    const layout = {
      key: layoutSource.key ?? source.layoutName ?? source.layout ?? 'layouts.app',
      target: layoutSource.target || source.layoutTarget || '#rn-layout',
      pageTarget: layoutSource.pageTarget || layoutSource.outlet || source.target || '#app',
      build: layoutSource.build || source.layoutBuild || source.build || null,
      importMap: layoutSource.importMap || source.importMap || null,
      version: layoutSource.version || null,
      profile: layoutSource.profile || null,
      fingerprint: layoutSource.fingerprint || null,
      regions: layoutSource.regions || {},
      metadata: layoutSource.metadata || {},
    };
    const modules = normalizeModules(source.modules || source.pageModules || [], source.security || {}, this);
    const assets = normalizeAssets(source.assets || []);
    const page = {
      protocol,
      id: String(source.id || `page-${Date.now()}-${Math.random().toString(36).slice(2)}`),
      navigationId: source.navigationId || context.navigationId || null,
      url: String(source.url || context.responseUrl || location.href),
      canonicalUrl: source.canonicalUrl || null,
      status: Number(source.status || context.status || 200),
      title: source.title == null ? null : String(source.title),
      titleStrategy: String(source.titleStrategy || 'server'),
      kind: String(source.kind || source.type || 'view'),
      component: source.component || null,
      view: source.view || null,
      format: normalizeViewFormat(
        source.format
        || source.viewFormat
        || source.meta?.viewFormat
        || source.meta?.format
        || inferViewFormat(source.view)
        || 'rnv',
      ),
      html: String(source.html ?? source.content ?? source.body ?? ''),
      document: source.document ? normalizeDocument(source.document) : null,
      layout,
      componentOnly: source.componentOnly === true || source.response === 'component',
      morph: source.morph !== false,
      regions: normalizeRegions(source.regions),
      assets,
      modules,
      pageModules: modules.map((module) => module.specifier),
      head: normalizeHead(source.head),
      state: source.state || source.ctx || {},
      scroll: { preserve: source.scroll?.preserve ?? source.preserveScroll !== false, restore: source.scroll?.restore !== false, topOnNavigate: source.scroll?.topOnNavigate !== false, anchor: source.scroll?.anchor !== false },
      focus: { restore: source.focus?.restore !== false, target: source.focus?.target || null, autofocus: source.focus?.autofocus !== false, announce: source.focus?.announce !== false },
      cache: { enabled: source.cache?.enabled !== false, ttlMs: Number(source.cache?.ttlMs || 30_000), key: source.cache?.key || null, private: source.cache?.private !== false, tags: source.cache?.tags || [] },
      security: { sameOrigin: source.security?.sameOrigin !== false, allowInlineScripts: source.security?.allowInlineScripts === true, nonce: source.security?.nonce || null, allowedModulePrefixes: source.security?.allowedModulePrefixes || this.allowedModulePrefixes },
      trace: source.trace || {},
      meta: source.meta || {},
      build: source.build || layout.build || null,
      importMap: source.importMap || layout.importMap || null,
      generatedAt: source.generatedAt || null,
      fingerprint: source.fingerprint || null,
      source: context.source || null,
    };
    this.validate(page, context);
    return Object.freeze(page);
  }

  validate(page, context = {}) {
    if (!page.layout?.pageTarget) throw new SdspaProtocolError('SDSPA page target is missing.', { code: 'SDSPA_PAGE_TARGET_MISSING', navigationId: page.navigationId });
    if (context.navigationId && page.navigationId && String(context.navigationId) !== String(page.navigationId)) {
      throw new SdspaProtocolError('SDSPA navigation identity mismatch.', {
        code: 'SDSPA_NAVIGATION_ID_MISMATCH',
        navigationId: context.navigationId,
        details: { expected: context.navigationId, actual: page.navigationId },
      });
    }
    if (page.security.sameOrigin !== false) {
      const target = sameOriginUrl(page.url);
      if (!target) throw new SdspaProtocolError(`Cross-origin SDSPA page URL '${page.url}' was rejected.`, { code: 'SDSPA_PAGE_CROSS_ORIGIN', navigationId: page.navigationId });
    }
    const assetIds = new Set(page.assets.map((asset) => asset.id));
    for (const asset of page.assets) {
      if (asset.url && page.security.sameOrigin !== false && !sameOriginUrl(asset.url) && asset.crossorigin !== 'anonymous') {
        throw new SdspaProtocolError(`Cross-origin SDSPA asset '${asset.url}' was rejected.`, { code: 'SDSPA_ASSET_CROSS_ORIGIN', navigationId: page.navigationId });
      }
      for (const dependency of asset.dependencies) if (!assetIds.has(dependency)) throw new SdspaProtocolError(`SDSPA asset '${asset.id}' depends on missing '${dependency}'.`, { code: 'SDSPA_ASSET_DEPENDENCY_MISSING' });
    }
    return page;
  }

  extractPageHtml(documentNode, selector) {
    const target = documentNode.querySelector(selector || '#app');
    if (target) {
      const clone = target.cloneNode(true);
      sanitizeFragment(clone);
      return clone.innerHTML;
    }
    const clone = documentNode.body.cloneNode(true);
    sanitizeFragment(clone);
    return clone.innerHTML;
  }
}

function normalizeAssets(values) {
  const source = Array.isArray(values) ? values : [values];
  return source.filter(Boolean).map((input, index) => {
    const entry = typeof input === 'string' ? { id: input, url: input } : input;
    return Object.freeze({
      id: String(entry.id || entry.name || entry.url || `asset-${index}`),
      type: String(entry.type || inferType(entry.url)),
      url: entry.url == null ? null : String(entry.url),
      content: entry.content == null ? null : String(entry.content),
      dependencies: [...(entry.dependencies || entry.dependsOn || [])].map(String),
      scope: String(entry.scope || 'page'),
      owner: entry.owner || null,
      phase: String(entry.phase || (entry.type === 'style' || inferType(entry.url) === 'style' ? 'before-commit' : 'after-commit')),
      required: entry.required !== false,
      critical: entry.critical !== false,
      blocking: entry.blocking !== false,
      preload: entry.preload !== false,
      unload: entry.unload || (entry.scope === 'application' ? 'never' : 'when-unused'),
      priority: entry.priority || 'auto',
      integrity: entry.integrity || null,
      nonce: entry.nonce || null,
      crossorigin: entry.crossorigin || entry.crossOrigin || null,
      referrerpolicy: entry.referrerpolicy || entry.referrerPolicy || null,
      media: entry.media || null,
      as: entry.as || null,
      fetchpriority: entry.fetchpriority || entry.fetchPriority || null,
      timeoutMs: Number(entry.timeoutMs || 15_000),
      retries: Number(entry.retries || 0),
      attributes: entry.attributes || {},
      metadata: entry.metadata || {},
      fingerprint: entry.fingerprint || String(entry.id || entry.url || `asset-${index}`),
    });
  });
}

function normalizeModules(values, security, parser) {
  const source = Array.isArray(values) ? values : [values];
  return source.filter(Boolean).map((input, index) => {
    const entry = typeof input === 'string' ? { specifier: input } : input;
    const specifier = String(entry.specifier || entry.url || entry.module || '');
    if (!specifier) throw new SdspaProtocolError(`SDSPA page module at index ${index} has no specifier.`, { code: 'SDSPA_MODULE_SPECIFIER_MISSING' });
    const prefixes = security.allowedModulePrefixes || parser.allowedModulePrefixes;
    const isAbsoluteUrl = /^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier);
    if (isAbsoluteUrl && parser.sameOrigin && !sameOriginUrl(specifier)) throw new SdspaProtocolError(`Cross-origin SDSPA module '${specifier}' was rejected.`, { code: 'SDSPA_MODULE_CROSS_ORIGIN' });
    if (!isAbsoluteUrl && !prefixes.some((prefix) => specifier.startsWith(prefix))) throw new SdspaProtocolError(`SDSPA module specifier '${specifier}' is outside the allowed prefixes.`, { code: 'SDSPA_MODULE_SPECIFIER_REJECTED' });
    return Object.freeze({
      id: String(entry.id || entry.name || specifier),
      specifier,
      dependencies: [...(entry.dependencies || entry.dependsOn || [])].map(String),
      scope: String(entry.scope || 'page'),
      required: entry.required !== false,
      mount: entry.mount === false ? null : String(entry.mount || 'mount'),
      unmount: entry.unmount === false ? null : String(entry.unmount || 'unmount'),
      activate: entry.activate || null,
      deactivate: entry.deactivate || null,
      props: entry.props || {},
      metadata: entry.metadata || {},
      timeoutMs: Number(entry.timeoutMs || 15_000),
      fingerprint: entry.fingerprint || specifier,
    });
  });
}

function normalizeRegions(values) {
  const source = values == null ? [] : (Array.isArray(values) ? values : [values]);
  return source.map((entry, index) => typeof entry === 'string'
    ? { name: entry.replace(/^[#.]/, '') || `region-${index}`, selector: entry, html: null, morph: true, owner: 'sdspa:region' }
    : { name: String(entry.name || `region-${index}`), selector: String(entry.selector || entry.target || ''), html: entry.html == null ? null : String(entry.html), morph: entry.morph !== false, owner: entry.owner || 'sdspa:region' }).filter((entry) => entry.selector);
}

function normalizeDocument(value) {
  return { head: String(value.head || ''), body: String(value.body || ''), htmlAttributes: value.htmlAttributes || {}, bodyAttributes: value.bodyAttributes || {} };
}
function normalizeHead(value) {
  if (typeof value === 'string') return { html: value, title: null, meta: [], links: [], scripts: [] };
  return { html: String(value?.html || ''), title: value?.title || null, meta: value?.meta || [], links: value?.links || [], scripts: value?.scripts || [], canonical: value?.canonical || null, description: value?.description || null };
}
function inferViewFormat(view = '') {
  const value = String(view || '').toLowerCase().split(/[?#]/, 1)[0];
  return value.endsWith('.md') || value.endsWith('.markdown')
    ? 'markdown'
    : value.endsWith('.rnv')
      ? 'rnv'
      : null;
}
function normalizeViewFormat(value) {
  const key = String(value || 'rnv')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  const aliases = {
    rnv: 'rnv',
    view: 'rnv',
    template: 'rnv',
    md: 'markdown',
    markdown: 'markdown',
    commonmark: 'markdown',
    docs: 'docs',
    doc: 'docs',
    documentation: 'docs',
  };
  const format = aliases[key] || null;
  if (!format) {
    throw new SdspaProtocolError(
      `Unsupported SDSPA view format '${String(value)}'.`,
      {
        code: 'SDSPA_VIEW_FORMAT_UNSUPPORTED',
        details: { supplied: value, supported: ['rnv', 'markdown', 'docs'] },
      },
    );
  }
  return format;
}
function inferType(url = '') { return String(url).split(/[?#]/)[0].endsWith('.css') ? 'style' : String(url).split(/[?#]/)[0].match(/\.(m?js)$/) ? 'module' : 'fetch'; }
function responseMeta(documentNode, name) { return documentNode.querySelector(`meta[name="${name}"]`)?.content || null; }
function parseDeclaredModules(documentNode) {
  const raw = documentNode.documentElement?.dataset.rnSdspaModules || documentNode.querySelector('meta[name="rawnode-sdspa-modules"]')?.content;
  if (!raw) return [];
  try { const value = JSON.parse(raw); return Array.isArray(value) ? value : []; } catch { return raw.split(',').map((entry) => entry.trim()).filter(Boolean); }
}
function parseDeclaredAssets(documentNode) {
  return [...documentNode.querySelectorAll('[data-rn-asset]')].map((node) => ({
    id: node.dataset.rnAsset,
    fingerprint: node.dataset.rnAssetFingerprint || node.dataset.rnAsset,
    scope: node.dataset.rnAssetScope || 'page',
    type: node.tagName === 'LINK' && node.rel === 'stylesheet' ? 'style' : node.tagName === 'STYLE' ? 'style' : node.tagName === 'SCRIPT' ? 'module' : 'preload',
    url: node.href || node.src || null,
    content: node.tagName === 'STYLE' ? node.textContent : null,
    required: true,
    critical: true,
  }));
}
function documentContract(documentNode) {
  return { head: documentNode.head.innerHTML, body: documentNode.body.innerHTML, htmlAttributes: Object.fromEntries([...documentNode.documentElement.attributes].map((a) => [a.name, a.value])), bodyAttributes: Object.fromEntries([...documentNode.body.attributes].map((a) => [a.name, a.value])) };
}
function structuredCloneSafe(value) {
  try { return structuredClone(value); }
  catch { return JSON.parse(JSON.stringify(value)); }
}

export default ResponseParser;
