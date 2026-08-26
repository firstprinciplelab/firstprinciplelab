'use strict';

import {
  DOCS_SHELL,
  docsRenderOptions,
} from '#app/Support/Sdspa/DocsShell.js';

import {
  createSdspaSidebar,
  createSdspaCookbookSidebar,
  createSdspaTroubleshootingSidebar,
  createSdspaApiSidebar,
} from '#configs/docs/menus/sdspa/index.js';

import {
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_PAGES,
  validateSdspaDocsCatalog,
} from '#configs/docs/menus/sdspa/catalog.js';

const CONTEXTS = Object.freeze({
  handbook: Object.freeze({
    key: 'sdspa',
    title: 'RawNode SDSPA',
    basePath: '/docs/1.x/sdspa',
    viewBase: 'docs.sdspa',
    sourceBase: 'resources/views/docs/sdspa',
    docBase: 'sdspa',
    routeBase: 'docs.sdspa',
    menu: createSdspaSidebar,
  }),

  cookbook: Object.freeze({
    key: 'sdspa-cookbook',
    title: 'RawNode SDSPA Cookbook',
    basePath: '/docs/1.x/sdspa/cookbook',
    viewBase: 'docs.sdspa.cookbook',
    sourceBase: 'resources/views/docs/sdspa/cookbook',
    docBase: 'sdspa/cookbook',
    routeBase: 'docs.sdspa.cookbook',
    menu: createSdspaCookbookSidebar,
  }),

  troubleshooting: Object.freeze({
    key: 'sdspa-troubleshooting',
    title: 'RawNode SDSPA Troubleshooting',
    basePath: '/docs/1.x/sdspa/troubleshooting',
    viewBase: 'docs.sdspa.troubleshooting',
    sourceBase: 'resources/views/docs/sdspa/troubleshooting',
    docBase: 'sdspa/troubleshooting',
    routeBase: 'docs.sdspa.troubleshooting',
    menu: createSdspaTroubleshootingSidebar,
  }),

  api: Object.freeze({
    key: 'sdspa-api',
    title: 'RawNode SDSPA API Reference',
    basePath: '/docs/1.x/sdspa/api',
    viewBase: 'docs.sdspa.api',
    sourceBase: 'resources/views/docs/sdspa/api',
    docBase: 'sdspa/api',
    routeBase: 'docs.sdspa.api',
    menu: createSdspaApiSidebar,
  }),
});

function clean(value) {
  return String(value ?? '').trim();
}

function pascal(value) {
  return clean(value)
    .split(/[^A-Za-z0-9]+/u)
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join('');
}

function dotted(value) {
  return clean(value)
    .split('/')
    .filter(Boolean)
    .join('.');
}

function requestPath(req, fallback = '/') {
  try {
    return new URL(
      String(req?.url || fallback),
      'http://rawnode.local',
    ).pathname;
  } catch {
    return fallback;
  }
}

function requestFormat(req) {
  const value =
    req?.query?.format
    ?? req?.input?.('format', '')
    ?? '';

  return clean(value).toLowerCase();
}

function canonicalUrl(pathname) {
  const base = clean(process.env.APP_URL).replace(/\/+$/u, '');
  return base ? `${base}${pathname}` : pathname;
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }

  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function normalizePage(contextName, page, index) {
  const context = CONTEXTS[contextName];
  const path = clean(page.path);
  const suffix = path ? `/${path}` : '';
  const dottedPath = path ? dotted(path) : 'index';
  const sourceSuffix = path ? `${path}.md` : 'index.md';
  const docSuffix = path ? `/${path}` : '';

  if (contextName === 'handbook') {
    return deepFreeze({
      ...page,
      contextName,
      contextKey: context.key,
      contextTitle: context.title,
      basePath: context.basePath,
      url: `${context.basePath}${suffix}`,
      routeNameFull: `${context.routeBase}.${page.routeName}`,
      source: page.source,
      view: page.view,
      docPath: page.docPath,
      method: page.method,
      index,
    });
  }

  return deepFreeze({
    ...page,
    contextName,
    contextKey: context.key,
    contextTitle: context.title,
    basePath: context.basePath,
    url: `${context.basePath}${suffix}`,
    routeNameFull: `${context.routeBase}.${dottedPath}`,
    source: `${context.sourceBase}/${sourceSuffix}`,
    view: `${context.viewBase}.${dottedPath}`,
    docPath: `${context.docBase}${docSuffix}`,
    method: `${contextName}${pascal(page.slug || 'index')}`,
    title: `${context.title} — ${page.label}`,
    index,
  });
}

validateSdspaDocsCatalog();

const normalized = [];

for (const [index, page] of SDSPA_HANDBOOK_PAGES.entries()) {
  normalized.push(normalizePage('handbook', page, index));
}

for (const contextName of ['cookbook', 'troubleshooting', 'api']) {
  const pages = SDSPA_COMPANION_PAGES[contextName] || [];
  for (const [index, page] of pages.entries()) {
    normalized.push(normalizePage(contextName, page, index));
  }
}

export const SDSPA_DOCS_PAGES = deepFreeze(normalized);

export const SDSPA_DOCS_PAGES_BY_CONTEXT = deepFreeze(
  Object.fromEntries(
    Object.keys(CONTEXTS).map((contextName) => [
      contextName,
      SDSPA_DOCS_PAGES.filter((page) => page.contextName === contextName),
    ]),
  ),
);

const PAGE_BY_ID = new Map();
const PAGE_BY_URL = new Map();
const PAGE_BY_METHOD = new Map();

for (const page of SDSPA_DOCS_PAGES) {
  for (const [map, value, name] of [
    [PAGE_BY_ID, page.id, 'id'],
    [PAGE_BY_URL, page.url, 'url'],
    [PAGE_BY_METHOD, page.method, 'method'],
  ]) {
    if (map.has(value)) {
      throw new Error(`Duplicate SDSPA documentation ${name}: ${value}`);
    }
    map.set(value, page);
  }
}

export function getSdspaDocumentationPage(value) {
  if (value && typeof value === 'object' && value.id) {
    return PAGE_BY_ID.get(value.id) || null;
  }

  const key = clean(value);
  return PAGE_BY_ID.get(key)
    || PAGE_BY_URL.get(key)
    || PAGE_BY_METHOD.get(key)
    || null;
}

export function sequenceForSdspaDocumentationPage(value) {
  const page = getSdspaDocumentationPage(value);
  if (!page) return null;

  const pages = SDSPA_DOCS_PAGES_BY_CONTEXT[page.contextName] || [];
  const index = pages.findIndex((candidate) => candidate.id === page.id);

  return deepFreeze({
    index,
    total: pages.length,
    current: page,
    previous: index > 0 ? pages[index - 1] : null,
    next: index >= 0 && index + 1 < pages.length ? pages[index + 1] : null,
  });
}

function menuForPage(page, currentPath, version, docsRoot) {
  const context = CONTEXTS[page.contextName];

  if (page.contextName === 'handbook') {
    return context.menu({
      version,
      docsRoot,
      basePath: context.basePath,
      currentPath,
      showAll: true,
      respectEnvironment: false,
      showCompanions: true,
    });
  }

  return context.menu({
    version,
    docsRoot,
    sdspaBase: CONTEXTS.handbook.basePath,
    basePath: context.basePath,
    currentPath,
  });
}

export class SdspaDocumentationContext {
  constructor(options = {}) {
    this.version = clean(
      options.version || process.env.DOCS_VERSION || '1.x',
    ) || '1.x';

    this.docsRoot = clean(
      options.docsRoot
      || process.env.DOCS_BASE_PATH
      || `/docs/${this.version}`,
    ).replace(/\/+$/u, '');

    this.searchUrl = clean(
      options.searchUrl
      || process.env.DOCS_SEARCH_URL
      || '/docs/search',
    );

    Object.freeze(this);
  }

  page(value) {
    return getSdspaDocumentationPage(value);
  }

  sequence(value) {
    return sequenceForSdspaDocumentationPage(value);
  }

  async render(req, res, pageValue, overrides = {}) {
    const page = this.page(pageValue);
    if (!page) {
      throw Object.assign(
        new Error(`Unknown SDSPA documentation page: ${clean(pageValue)}`),
        { code: 'SDSPA_DOCUMENTATION_PAGE_NOT_FOUND' },
      );
    }

    const sequence = this.sequence(page);
    const currentPath = requestPath(req, page.url);
    const docsNavTree = menuForPage(
      page,
      currentPath,
      this.version,
      this.docsRoot,
    );

    const data = {
      appName: process.env.APP_NAME || 'RawNode',
      title: page.title,
      description: page.description,

      docsVersion: this.version,
      docsBase: this.docsRoot,
      docsBasePath: this.docsRoot,
      docsSearchUrl: this.searchUrl,

      docsContext: page.contextKey,
      docsSection: page.contextKey,
      docsCurrentPath: currentPath,
      docsCurrentDocKey: page.docPath,
      docPath: page.docPath,
      currentUrl: currentPath,
      canonicalUrl: canonicalUrl(currentPath),

      docsLayoutVersion: DOCS_SHELL.version,
      docsBuildId: DOCS_SHELL.buildId,
      docsShellBuild: DOCS_SHELL.buildId,

      docsNavTree,

      previousTitle: sequence.previous?.label || null,
      previousUrl: sequence.previous?.url || null,
      nextTitle: sequence.next?.label || null,
      nextUrl: sequence.next?.url || null,

      docsCatalog: deepFreeze({
        family: 'sdspa',
        context: page.contextName,
        contextKey: page.contextKey,
        index: sequence.index,
        total: sequence.total,
        current: page,
        previous: sequence.previous,
        next: sequence.next,
      }),

      ...(typeof overrides.data === 'function'
        ? await overrides.data({
            req,
            res,
            page,
            sequence,
            currentPath,
          })
        : (overrides.data || {})),
    };

    if (requestFormat(req) === 'md') {
      return await res.markdown(page.view, data, {
        components: true,
      });
    }

    const extraOptions = typeof overrides.options === 'function'
      ? await overrides.options({
          req,
          res,
          page,
          sequence,
          currentPath,
        })
      : (overrides.options || {});

    return await res.docs(
      page.view,
      data,
      docsRenderOptions({
        title: page.title,
        description: page.description,
        tocDepth: page.tocDepth || 4,

        metadata: {
          page: page.id,
          docsFamily: 'sdspa',
          docsContext: page.contextKey,
          docsContextName: page.contextName,
          catalogIndex: sequence.index,
          catalogTotal: sequence.total,
          chapter: page.chapter ?? null,
        },

        ...extraOptions,
      }),
    );
  }
}

export const SDSPA_DOCUMENTATION = new SdspaDocumentationContext();

export default SDSPA_DOCUMENTATION;
