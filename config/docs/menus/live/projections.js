'use strict';

// config/docs/menus/live/projections.js

import {
  LIVE_DOCS_SCHEMA_VERSION,
  LIVE_DOCS_BOOKS,
  LIVE_DOCS_GROUPS,
  LIVE_DOCS_PAGES,
  liveDocsPage,
  validateLiveDocsCatalog,
} from './catalog.js';
import { deepFreeze, normalizeBasePath } from '../menu-utils.js';

function clean(value) {
  return String(value ?? '').trim();
}

function currentVersion(options = {}) {
  return clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
}

function docsRoot(options = {}) {
  return normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${currentVersion(options)}`,
  );
}

function liveRoot(options = {}) {
  return normalizeBasePath(options.basePath || `${docsRoot(options)}/live`);
}

function pageUrl(page, options = {}) {
  const base = liveRoot(options).replace(/\/+$/g, '');
  return page.path ? `${base}/${page.path}` : base;
}

export function createLiveRouteRecords(options = {}) {
  validateLiveDocsCatalog();
  const prefix = clean(options.routeNamePrefix || 'docs.live');
  return deepFreeze(LIVE_DOCS_PAGES.map((page) => ({
    id: page.id,
    method: options.method || 'GET',
    path: pageUrl(page, options),
    relativePath: page.path,
    name: prefix ? `${prefix}.${page.routeName}` : page.routeName,
    action: page.method,
    view: page.view,
    source: page.source,
    docPath: page.docPath,
    status: page.status,
    contentStatus: page.contentStatus,
    completion: page.completion,
    page,
  })));
}

export function createLiveControllerMap() {
  validateLiveDocsCatalog();
  return deepFreeze(Object.fromEntries(
    LIVE_DOCS_PAGES.map((page) => [page.method, {
      id: page.id,
      view: page.view,
      source: page.source,
      docPath: page.docPath,
      routeName: page.routeName,
    }]),
  ));
}

export function createLiveSearchRecords(options = {}) {
  validateLiveDocsCatalog();
  return deepFreeze(LIVE_DOCS_PAGES.map((page) => ({
    id: page.id,
    type: 'documentation',
    product: 'RawNode Live',
    title: page.title,
    label: page.label,
    url: pageUrl(page, options),
    description: page.description,
    keywords: page.keywords,
    aliases: page.aliases,
    coverage: page.coverage,
    book: page.book,
    group: page.group,
    status: page.status,
    contentStatus: page.contentStatus,
    completion: page.completion,
    audience: page.audience,
    source: page.source,
  })));
}

export function createLiveSitemapEntries(options = {}) {
  validateLiveDocsCatalog();
  return deepFreeze(LIVE_DOCS_PAGES.map((page) => ({
    id: page.id,
    url: pageUrl(page, options),
    priority: page.chapter === 1 ? 1 : page.featured ? 0.9 : 0.7,
    changefreq: page.status === 'internal' ? 'monthly' : 'weekly',
    indexable: page.status !== 'internal' && page.status !== 'roadmap',
    status: page.status,
    contentStatus: page.contentStatus,
  })));
}

export function createLiveWarmList(options = {}) {
  validateLiveDocsCatalog();
  const statuses = new Set(
    (options.contentStatuses || ['planned', 'draft', 'review', 'published'])
      .map(clean)
      .filter(Boolean),
  );
  return deepFreeze(LIVE_DOCS_PAGES
    .filter((page) => statuses.has(page.contentStatus))
    .map((page) => page.view));
}

export function createLiveSourceList(options = {}) {
  validateLiveDocsCatalog();
  const statuses = new Set(
    (options.contentStatuses || ['planned', 'draft', 'review', 'published'])
      .map(clean)
      .filter(Boolean),
  );
  return deepFreeze(LIVE_DOCS_PAGES
    .filter((page) => statuses.has(page.contentStatus))
    .map((page) => page.source));
}

export function createLivePrevNextMap(options = {}) {
  validateLiveDocsCatalog();
  const output = Object.create(null);
  for (let index = 0; index < LIVE_DOCS_PAGES.length; index += 1) {
    const page = LIVE_DOCS_PAGES[index];
    const previous = LIVE_DOCS_PAGES[index - 1] || null;
    const next = LIVE_DOCS_PAGES[index + 1] || null;
    output[page.id] = {
      page: { id: page.id, title: page.title, url: pageUrl(page, options) },
      previous: previous ? { id: previous.id, title: previous.title, url: pageUrl(previous, options) } : null,
      next: next ? { id: next.id, title: next.title, url: pageUrl(next, options) } : null,
    };
  }
  return deepFreeze(output);
}

export function createLiveBreadcrumbs(pageOrKey, options = {}) {
  const page = typeof pageOrKey === 'object' && pageOrKey ? pageOrKey : liveDocsPage(pageOrKey);
  if (!page) return deepFreeze([]);

  const book = LIVE_DOCS_BOOKS.find((entry) => entry.key === page.book) || null;
  const group = LIVE_DOCS_GROUPS.find((entry) => entry.key === page.group) || null;
  const items = [
    { label: 'RawNode Docs', url: docsRoot(options) },
    { label: 'RawNode Live', url: liveRoot(options) },
  ];

  if (book) items.push({ label: book.shortLabel || book.label, url: null });
  if (group) items.push({ label: group.label, url: null });
  if (page.chapter !== 1) items.push({ label: page.title, url: pageUrl(page, options) });
  return deepFreeze(items);
}

export function createLiveCoverageReport() {
  validateLiveDocsCatalog();
  const countBy = (key) => Object.fromEntries(
    [...new Set(LIVE_DOCS_PAGES.map((page) => page[key]))]
      .sort()
      .map((value) => [value, LIVE_DOCS_PAGES.filter((page) => page[key] === value).length]),
  );

  return deepFreeze({
    schemaVersion: LIVE_DOCS_SCHEMA_VERSION,
    pages: LIVE_DOCS_PAGES.length,
    books: LIVE_DOCS_BOOKS.length,
    groups: LIVE_DOCS_GROUPS.length,
    coverageTopics: LIVE_DOCS_PAGES.reduce((total, page) => total + page.coverage.length, 0),
    byBook: countBy('book'),
    byGroup: countBy('group'),
    byStatus: countBy('status'),
    byContentStatus: countBy('contentStatus'),
    byCompletion: countBy('completion'),
    byPillar: countBy('pillar'),
    byPhase: countBy('publicationPhase'),
    missingSourceRefs: LIVE_DOCS_PAGES.filter((page) => !page.sourceRefs.length).map((page) => page.id),
    missingDescriptions: LIVE_DOCS_PAGES.filter((page) => !page.description).map((page) => page.id),
    missingCoverage: LIVE_DOCS_PAGES.filter((page) => !page.coverage.length).map((page) => page.id),
  });
}

export function createLiveDocumentationManifest(options = {}) {
  const version = currentVersion(options);
  const basePath = liveRoot(options);
  return deepFreeze({
    schemaVersion: LIVE_DOCS_SCHEMA_VERSION,
    product: 'rawnode-live',
    version,
    basePath,
    counts: {
      pages: LIVE_DOCS_PAGES.length,
      books: LIVE_DOCS_BOOKS.length,
      groups: LIVE_DOCS_GROUPS.length,
    },
    routes: createLiveRouteRecords(options),
    search: createLiveSearchRecords(options),
    sitemap: createLiveSitemapEntries(options),
    warm: createLiveWarmList(options),
    sources: createLiveSourceList(options),
    prevNext: createLivePrevNextMap(options),
    coverage: createLiveCoverageReport(),
  });
}

export const LIVE_DOCS_ROUTE_RECORDS = createLiveRouteRecords();
export const LIVE_DOCS_CONTROLLER_MAP = createLiveControllerMap();
export const LIVE_DOCS_SEARCH_RECORDS = createLiveSearchRecords();
export const LIVE_DOCS_SITEMAP_ENTRIES = createLiveSitemapEntries();
export const LIVE_DOCS_WARM_VIEWS = createLiveWarmList();
export const LIVE_DOCS_SOURCE_FILES = createLiveSourceList();
export const LIVE_DOCS_PREV_NEXT = createLivePrevNextMap();
export const LIVE_DOCS_COVERAGE = createLiveCoverageReport();
export const LIVE_DOCS_DOCUMENTATION_MANIFEST = createLiveDocumentationManifest();

export default LIVE_DOCS_DOCUMENTATION_MANIFEST;
