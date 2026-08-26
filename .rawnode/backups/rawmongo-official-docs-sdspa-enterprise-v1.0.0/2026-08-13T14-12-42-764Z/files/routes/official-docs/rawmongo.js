'use strict';

import { Router } from '#Router';
import {
  RAWMONGO_DOCS_PAGES,
  rawMongoDocsPage,
} from '../../config/docs/menus/rawmongo/catalog.js';
import {
  RAWMONGO_DOCS_SEARCH_RECORDS,
  RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
} from '../../config/docs/menus/rawmongo/projections.js';
import { rawMongoDocsLayout } from '../../config/docs/menus/rawmongo/layouts.js';
import {
  RAWMONGO_BOOK_NAVIGATION,
  RAWMONGO_BOOK_NAVIGATION_COUNTS,
} from '../../app/Support/Docs/RawMongoBookNavigation.js';

const BASE = '/docs/1.x';
const CSS = '/assets/css/docs/rawmongo.css';
const MODULE = '/assets/js/docs/rawmongo-page.js';
const EMPTY_NAVIGATION = Object.freeze([]);

const SDSPA_REQUEST_HEADERS = Object.freeze([
  'x-rawnode-sdspa',
  'x-rawnode-spa',
  'x-rawpress-spa',
  'x-rn-sdspa',
]);
const SDSPA_QUERY_KEYS = Object.freeze([
  '__rawnode_sdspa',
  '__rawnode_spa',
  '__rn_sdspa',
  '__raw_spa_mode',
]);
const TRUE_VALUES = new Set([
  '1',
  'true',
  'yes',
  'y',
  'on',
  'enabled',
  'enable',
  'sdspa',
  'spa',
]);
const FALSE_VALUES = new Set([
  '0',
  'false',
  'no',
  'n',
  'off',
  'disabled',
  'disable',
]);

const CONTEXT_BY_BOOK = Object.freeze({
  start: 'start',
  tutorial: 'learn',
  concepts: 'learn',
  bson: 'learn',
  driver: 'driver',
  reliability: 'reliability',
  orm: 'orm',
  enterprise: 'enterprise',
  schema: 'schema',
  studio: 'studio',
  integrations: 'integrations',
  production: 'production',
  cookbook: 'cookbook',
  applications: 'applications',
  internals: 'internals',
  reference: 'reference',
});

function contextForPage(page) {
  return CONTEXT_BY_BOOK[page?.book] || 'start';
}

function routePath(page) {
  return `${BASE}/${page.docPath}`.replace(/\/+$/, '') || `${BASE}/rawmongo`;
}

function truthy(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (value == null || value === '') return fallback;
  const normalized = String(Array.isArray(value) ? value[0] : value).trim().toLowerCase();
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  return fallback;
}

function header(req, name) {
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return undefined;
  try {
    if (typeof req?.header === 'function') {
      const value = req.header(lower, undefined);
      if (value != null) return value;
    }
  } catch {}
  try {
    if (typeof req?.get === 'function') {
      const value = req.get(lower);
      if (value != null) return value;
    }
  } catch {}
  const headers = req?.headers || req?.raw?.headers || {};
  if (typeof headers?.get === 'function') {
    try {
      const value = headers.get(lower);
      if (value != null) return value;
    } catch {}
  }
  return headers?.[lower] ?? headers?.[name];
}

function queryValue(req, key) {
  try {
    if (typeof req?.input === 'function') {
      const value = req.input(key, undefined);
      if (value != null) return value;
    }
  } catch {}
  try {
    const query = req?.query;
    if (query && Object.prototype.hasOwnProperty.call(query, key)) return query[key];
  } catch {}
  try {
    const raw = String(req?.url || req?.raw?.url || '');
    const index = raw.indexOf('?');
    if (index === -1) return undefined;
    const value = new URLSearchParams(raw.slice(index + 1)).get(key);
    return value == null ? undefined : value;
  } catch {
    return undefined;
  }
}

/**
 * Detect the current RawNode SDSPA request contract without importing a second
 * protocol runtime into the route file.
 */
export function isRawMongoSdspaRequest(req = null) {
  for (const key of SDSPA_QUERY_KEYS) {
    const value = queryValue(req, key);
    if (value != null && String(value).trim() !== '') return truthy(value, true);
  }
  for (const name of SDSPA_REQUEST_HEADERS) {
    const value = header(req, name);
    if (value != null && String(value).trim() !== '') return truthy(value, true);
  }
  const requestedWith = String(header(req, 'x-requested-with') || '').trim().toLowerCase();
  return ['rawnodesdspa', 'rawnode-spa', 'rawnode'].includes(requestedWith);
}

/**
 * Direct document requests receive the complete Book → Section → Page tree so
 * the persistent shell is fully rendered. Accepted SDSPA requests receive an
 * explicit empty tree: the existing shell already owns the menu, and sending
 * or re-rendering 829 links on every navigation is unnecessary.
 */
export function rawMongoRouteProps(page, req = null) {
  const context = contextForPage(page);
  const navigationRequest = isRawMongoSdspaRequest(req);
  return Object.freeze({
    docsSection: `rawmongo-${context}`,
    docsContext: `rawmongo-${context}`,
    docsPageId: page.id,
    docsPage: page,
    docPath: page.docPath,
    docsCurrentPath: routePath(page),
    title: page.title,
    description: page.description,
    docsNavTree: navigationRequest
      ? EMPTY_NAVIGATION
      : RAWMONGO_BOOK_NAVIGATION,
    docsNavSummary: RAWMONGO_BOOK_NAVIGATION_COUNTS,
    docsNavigationMode: navigationRequest
      ? 'persistent-shell'
      : 'complete-shell',
  });
}

function escapeAttribute(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function pageHead(page) {
  const canonical = routePath(page);
  return [
    `<meta data-rn-head-key="rawmongo:description" name="description" content="${escapeAttribute(page.description)}">`,
    `<link data-rn-head-key="rawmongo:canonical" rel="canonical" href="${escapeAttribute(canonical)}">`,
    `<meta data-rn-head-key="rawmongo:book" name="rawmongo:book" content="${escapeAttribute(page.book)}">`,
    `<meta data-rn-head-key="rawmongo:source" name="rawmongo:source-revision" content="${escapeAttribute(page.sourceRevision)}">`,
  ].join('');
}

export function registerRawMongoOfficialDocumentation(router = Router) {
  if (!router || typeof router.docsSpa !== 'function') {
    const error = new TypeError('RawMongo official documentation requires Router.docsSpa().');
    error.code = 'RAWMONGO_DOCS_ROUTER_UNAVAILABLE';
    throw error;
  }

  const routes = [];

  for (const page of RAWMONGO_DOCS_PAGES) {
    const layout = rawMongoDocsLayout(
      page.book === 'tutorial' || page.book === 'concepts' || page.book === 'bson'
        ? 'learn'
        : page.book,
    );
    const modules = Object.freeze([...new Set([...(layout.pageModules || []), MODULE])]);
    const assets = Object.freeze([...new Set([CSS])]);
    const baseProps = rawMongoRouteProps(page, null);

    const route = router.docsSpa(routePath(page), page.view, {
      name: `docs.rawmongo.${page.routeName}`,
      layout: layout.layout || 'layouts/docs',
      target: layout.target || '#app',
      layoutTarget: layout.layoutTarget || '#rn-docs-layout',
      layoutVersion: layout.layoutVersion || 2,
      layoutKey: layout.layoutKey || 'rawnode.docs.rawmongo.enterprise',
      title: page.title,
      titleStrategy: 'server',
      morph: layout.morph === true,
      preserveScroll: layout.preserveScroll !== false,
      assets,
      pageModules: modules,
      regions: layout.regions ?? EMPTY_NAVIGATION,
      canonicalUrl: routePath(page),
      security: Object.freeze({ sameOrigin: true, allowInlineScripts: false }),
      head: pageHead(page),
      props: (req) => rawMongoRouteProps(page, req),
      layoutData: Object.freeze({
        docsSection: baseProps.docsSection,
        docsContext: baseProps.docsContext,
        docsPageId: page.id,
        docsPage: page,
        docsNavSummary: RAWMONGO_BOOK_NAVIGATION_COUNTS,
      }),
      metadata: Object.freeze({
        product: 'rawnode-rawmongo',
        pageId: page.id,
        book: page.book,
        group: page.group,
        sourceRevision: page.sourceRevision,
        navigationVersion: '1.0.6',
        navigationDelivery: 'persistent-layout-shell',
      }),
    });

    routes.push(route);
  }

  // In-memory metadata endpoints support search and diagnostics without
  // reading source files or rebuilding projections in request hot paths.
  if (typeof router.get === 'function') {
    router.get(`${BASE}/rawmongo/_page/:id`, async (req, res) => {
      const page = rawMongoDocsPage(req?.params?.id || req?.query?.page || '');
      if (!page) {
        return res.status(404).json({
          ok: false,
          error: 'RAWMONGO_DOCS_PAGE_NOT_FOUND',
        });
      }
      return res.json({ ok: true, page });
    }).name?.('docs.rawmongo.page-metadata');

    router.get(`${BASE}/rawmongo/_search`, async (_req, res) => res.json({
      ok: true,
      count: RAWMONGO_DOCS_SEARCH_RECORDS.length,
      records: RAWMONGO_DOCS_SEARCH_RECORDS,
    })).name?.('docs.rawmongo.search-index');

    router.get(`${BASE}/rawmongo/_manifest`, async (_req, res) => res.json({
      ok: true,
      manifest: RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
    })).name?.('docs.rawmongo.manifest');
  }

  return Object.freeze(routes);
}

registerRawMongoOfficialDocumentation();
export default registerRawMongoOfficialDocumentation;
