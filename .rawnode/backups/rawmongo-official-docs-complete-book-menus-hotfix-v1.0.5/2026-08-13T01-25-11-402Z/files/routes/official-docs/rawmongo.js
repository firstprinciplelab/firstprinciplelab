'use strict';

import { Router } from '#Router';
import {
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_PAGES,
  rawMongoDocsPage,
} from '../../config/docs/menus/rawmongo/catalog.js';
import {
  RAWMONGO_DOCS_SEARCH_RECORDS,
  RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
} from '../../config/docs/menus/rawmongo/projections.js';
import { rawMongoDocsLayout } from '../../config/docs/menus/rawmongo/layouts.js';
import {
  RAWMONGO_SIDEBAR,
  RAWMONGO_START_SIDEBAR,
  RAWMONGO_LEARN_SIDEBAR,
  RAWMONGO_DRIVER_SIDEBAR,
  RAWMONGO_RELIABILITY_SIDEBAR,
  RAWMONGO_ORM_SIDEBAR,
  RAWMONGO_ENTERPRISE_SIDEBAR,
  RAWMONGO_SCHEMA_SIDEBAR,
  RAWMONGO_STUDIO_SIDEBAR,
  RAWMONGO_INTEGRATIONS_SIDEBAR,
  RAWMONGO_PRODUCTION_SIDEBAR,
  RAWMONGO_COOKBOOK_SIDEBAR,
  RAWMONGO_APPLICATIONS_SIDEBAR,
  RAWMONGO_INTERNALS_SIDEBAR,
  RAWMONGO_REFERENCE_SIDEBAR,
} from '../../config/docs/menus/rawmongo/index.js';

const BASE = '/docs/1.x';
const CSS = '/assets/css/docs/rawmongo.css';
const MODULE = '/assets/js/docs/rawmongo-page.js';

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

const SIDEBAR_BY_CONTEXT = Object.freeze({
  start: RAWMONGO_START_SIDEBAR,
  learn: RAWMONGO_LEARN_SIDEBAR,
  driver: RAWMONGO_DRIVER_SIDEBAR,
  reliability: RAWMONGO_RELIABILITY_SIDEBAR,
  orm: RAWMONGO_ORM_SIDEBAR,
  enterprise: RAWMONGO_ENTERPRISE_SIDEBAR,
  schema: RAWMONGO_SCHEMA_SIDEBAR,
  studio: RAWMONGO_STUDIO_SIDEBAR,
  integrations: RAWMONGO_INTEGRATIONS_SIDEBAR,
  production: RAWMONGO_PRODUCTION_SIDEBAR,
  cookbook: RAWMONGO_COOKBOOK_SIDEBAR,
  applications: RAWMONGO_APPLICATIONS_SIDEBAR,
  internals: RAWMONGO_INTERNALS_SIDEBAR,
  reference: RAWMONGO_REFERENCE_SIDEBAR,
});

function firstPageForBook(bookKey) {
  return RAWMONGO_DOCS_PAGES
    .filter((page) => page.book === bookKey)
    .sort((left, right) => left.order - right.order)[0] || null;
}

const RAWMONGO_BOOK_LIBRARY = Object.freeze([
  Object.freeze({
    id: 'rawmongo-book-library-header',
    type: 'header',
    label: 'RawMongo — All 16 Books',
  }),
  ...RAWMONGO_DOCS_BOOKS.map((book) => {
    const landing = firstPageForBook(book.key);
    if (!landing) {
      const error = new Error(`RawMongo documentation book '${book.key}' has no landing page.`);
      error.code = 'RAWMONGO_DOCS_BOOK_LANDING_MISSING';
      throw error;
    }
    return Object.freeze({
      id: `${book.id}-library-link`,
      label: book.label,
      href: routePath(landing),
      icon: book.icon,
      description: book.description,
      matchDescendants: book.key !== 'start',
      book: book.key,
      pageId: landing.id,
    });
  }),
  Object.freeze({
    id: 'rawmongo-book-library-current-divider',
    type: 'divider',
  }),
]);

const NAVIGATION_BY_CONTEXT = Object.freeze(Object.fromEntries(
  Object.entries(SIDEBAR_BY_CONTEXT).map(([context, sidebar]) => [
    context,
    Object.freeze([
      ...RAWMONGO_BOOK_LIBRARY,
      ...(sidebar || RAWMONGO_SIDEBAR),
    ]),
  ]),
));

function contextForPage(page) {
  return CONTEXT_BY_BOOK[page?.book] || 'start';
}

function routeProps(page) {
  const context = contextForPage(page);
  return Object.freeze({
    docsSection: `rawmongo-${context}`,
    docsContext: `rawmongo-${context}`,
    docsPageId: page.id,
    docsPage: page,
    docPath: page.docPath,
    docsCurrentPath: routePath(page),
    title: page.title,
    description: page.description,
    docsNavTree: NAVIGATION_BY_CONTEXT[context] || RAWMONGO_BOOK_LIBRARY,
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
  const canonical = `${BASE}/${page.docPath}`;
  return [
    `<meta data-rn-head-key="rawmongo:description" name="description" content="${escapeAttribute(page.description)}">`,
    `<link data-rn-head-key="rawmongo:canonical" rel="canonical" href="${escapeAttribute(canonical)}">`,
    `<meta data-rn-head-key="rawmongo:book" name="rawmongo:book" content="${escapeAttribute(page.book)}">`,
    `<meta data-rn-head-key="rawmongo:source" name="rawmongo:source-revision" content="${escapeAttribute(page.sourceRevision)}">`,
  ].join('');
}

function routePath(page) {
  return `${BASE}/${page.docPath}`.replace(/\/+$/, '') || `${BASE}/rawmongo`;
}

export function registerRawMongoOfficialDocumentation(router = Router) {
  if (!router || typeof router.docsSpa !== 'function') {
    const error = new TypeError('RawMongo official documentation requires Router.docsSpa().');
    error.code = 'RAWMONGO_DOCS_ROUTER_UNAVAILABLE';
    throw error;
  }

  const routes = [];
  for (const page of RAWMONGO_DOCS_PAGES) {
    const layout = rawMongoDocsLayout(page.book === 'tutorial' || page.book === 'concepts' || page.book === 'bson' ? 'learn' : page.book);
    const modules = Object.freeze([...new Set([...(layout.pageModules || []), MODULE])]);
    const assets = Object.freeze([...new Set([CSS])]);
    const props = routeProps(page);
    const route = router.docsSpa(routePath(page), page.view, {
      name: `docs.rawmongo.${page.routeName}`,
      layout: layout.layout || 'layouts/docs',
      target: layout.target || '#app',
      layoutTarget: layout.layoutTarget || '#rn-docs-layout',
      layoutVersion: layout.layoutVersion || 2,
      layoutKey: layout.layoutKey || 'rawmongo-docs-v2',
      title: page.title,
      titleStrategy: 'server',
      morph: layout.morph === true,
      preserveScroll: layout.preserveScroll !== false,
      assets,
      pageModules: modules,
      regions: layout.regions || [],
      canonicalUrl: routePath(page),
      security: Object.freeze({ sameOrigin: true, allowInlineScripts: false }),
      head: pageHead(page),
      props,
      layoutData: Object.freeze({
        docsSection: props.docsSection,
        docsContext: props.docsContext,
        docsPageId: page.id,
        docsPage: page,
      }),
      metadata: Object.freeze({
        product: 'rawnode-rawmongo',
        pageId: page.id,
        book: page.book,
        group: page.group,
        sourceRevision: page.sourceRevision,
      }),
    });
    routes.push(route);
  }

  // In-memory metadata endpoints support search and diagnostics without
  // reading source files or rebuilding projections in request hot paths.
  if (typeof router.get === 'function') {
    router.get(`${BASE}/rawmongo/_page/:id`, async (req, res) => {
      const page = rawMongoDocsPage(req?.params?.id || req?.query?.page || '');
      if (!page) return res.status(404).json({ ok: false, error: 'RAWMONGO_DOCS_PAGE_NOT_FOUND' });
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
