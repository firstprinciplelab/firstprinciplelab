'use strict';

// config/docs/menus/view/projections.js

import {
  VIEW_DOCS_SCHEMA_VERSION,
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
  VIEW_DOCS_PAGES,
  viewDocsPage,
  validateViewDocsCatalog,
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

function viewRoot(options = {}) {
  return normalizeBasePath(options.basePath || `${docsRoot(options)}/view`);
}

function pageUrl(page, options = {}) {
  const base = viewRoot(options).replace(/\/+$/g, '');
  return page.path ? `${base}/${page.path}` : base;
}

export function createViewRouteRecords(options = {}) {
  validateViewDocsCatalog();
  const prefix = clean(options.routeNamePrefix || 'docs.view');
  return deepFreeze(VIEW_DOCS_PAGES.map((page) => ({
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
    page,
  })));
}

export function createViewControllerMap() {
  validateViewDocsCatalog();
  return deepFreeze(Object.fromEntries(
    VIEW_DOCS_PAGES.map((page) => [page.method, {
      id: page.id,
      view: page.view,
      source: page.source,
      docPath: page.docPath,
      routeName: page.routeName,
    }]),
  ));
}

export function createViewSearchRecords(options = {}) {
  validateViewDocsCatalog();
  return deepFreeze(VIEW_DOCS_PAGES.map((page) => ({
    id: page.id,
    type: 'documentation',
    product: 'RawNode View',
    title: page.title,
    label: page.label,
    url: pageUrl(page, options),
    description: page.description,
    keywords: page.keywords,
    aliases: page.aliases,
    book: page.book,
    group: page.group,
    status: page.status,
    contentStatus: page.contentStatus,
    audience: page.audience,
    source: page.source,
  })));
}

export function createViewSitemapEntries(options = {}) {
  validateViewDocsCatalog();
  return deepFreeze(VIEW_DOCS_PAGES.map((page) => ({
    id: page.id,
    url: pageUrl(page, options),
    priority: page.chapter === 1 ? 1 : page.featured ? 0.9 : 0.7,
    changefreq: page.status === 'internal' ? 'monthly' : 'weekly',
    indexable: page.status !== 'internal' && page.status !== 'roadmap',
    status: page.status,
    contentStatus: page.contentStatus,
  })));
}

export function createViewWarmList(options = {}) {
  validateViewDocsCatalog();
  const statuses = new Set(
    (options.contentStatuses || ['planned', 'draft', 'review', 'published'])
      .map(clean)
      .filter(Boolean),
  );
  return deepFreeze(VIEW_DOCS_PAGES
    .filter((page) => statuses.has(page.contentStatus))
    .map((page) => page.view));
}

export function createViewSourceList(options = {}) {
  validateViewDocsCatalog();
  const statuses = new Set(
    (options.contentStatuses || ['planned', 'draft', 'review', 'published'])
      .map(clean)
      .filter(Boolean),
  );
  return deepFreeze(VIEW_DOCS_PAGES
    .filter((page) => statuses.has(page.contentStatus))
    .map((page) => page.source));
}

export function createViewPrevNextMap(options = {}) {
  validateViewDocsCatalog();
  const output = Object.create(null);
  for (let index = 0; index < VIEW_DOCS_PAGES.length; index += 1) {
    const page = VIEW_DOCS_PAGES[index];
    const previous = VIEW_DOCS_PAGES[index - 1] || null;
    const next = VIEW_DOCS_PAGES[index + 1] || null;
    output[page.id] = {
      page: { id: page.id, title: page.title, url: pageUrl(page, options) },
      previous: previous
        ? { id: previous.id, title: previous.title, url: pageUrl(previous, options) }
        : null,
      next: next
        ? { id: next.id, title: next.title, url: pageUrl(next, options) }
        : null,
    };
  }
  return deepFreeze(output);
}

export function createViewBreadcrumbs(pageOrKey, options = {}) {
  const page = typeof pageOrKey === 'object' && pageOrKey
    ? pageOrKey
    : viewDocsPage(pageOrKey);
  if (!page) return deepFreeze([]);

  const book = VIEW_DOCS_BOOKS.find((entry) => entry.key === page.book) || null;
  const group = VIEW_DOCS_GROUPS.find((entry) => entry.key === page.group) || null;
  const items = [
    { label: 'RawNode Docs', url: docsRoot(options) },
    { label: 'RawNode View', url: viewRoot(options) },
  ];

  if (book) items.push({ label: book.shortLabel || book.label, url: null });
  if (group) items.push({ label: group.label, url: null });
  if (page.chapter !== 1) items.push({ label: page.title, url: pageUrl(page, options) });
  return deepFreeze(items);
}

export function createViewCoverageReport() {
  validateViewDocsCatalog();
  const countBy = (key) => Object.fromEntries(
    [...new Set(VIEW_DOCS_PAGES.map((page) => page[key]))]
      .sort()
      .map((value) => [value, VIEW_DOCS_PAGES.filter((page) => page[key] === value).length]),
  );

  return deepFreeze({
    schemaVersion: VIEW_DOCS_SCHEMA_VERSION,
    pages: VIEW_DOCS_PAGES.length,
    books: VIEW_DOCS_BOOKS.length,
    groups: VIEW_DOCS_GROUPS.length,
    byBook: countBy('book'),
    byGroup: countBy('group'),
    byStatus: countBy('status'),
    byContentStatus: countBy('contentStatus'),
    byPillar: countBy('pillar'),
    byPhase: countBy('publicationPhase'),
    missingSourceRefs: VIEW_DOCS_PAGES.filter((page) => !page.sourceRefs.length).map((page) => page.id),
    missingDescriptions: VIEW_DOCS_PAGES.filter((page) => !page.description).map((page) => page.id),
  });
}

export function createViewDocumentationManifest(options = {}) {
  const version = currentVersion(options);
  const basePath = viewRoot(options);
  return deepFreeze({
    schemaVersion: VIEW_DOCS_SCHEMA_VERSION,
    product: 'rawnode-view',
    version,
    basePath,
    counts: {
      pages: VIEW_DOCS_PAGES.length,
      books: VIEW_DOCS_BOOKS.length,
      groups: VIEW_DOCS_GROUPS.length,
    },
    routes: createViewRouteRecords(options),
    search: createViewSearchRecords(options),
    sitemap: createViewSitemapEntries(options),
    warm: createViewWarmList(options),
    sources: createViewSourceList(options),
    prevNext: createViewPrevNextMap(options),
    coverage: createViewCoverageReport(),
  });
}

export const VIEW_DOCS_ROUTE_RECORDS = createViewRouteRecords();
export const VIEW_DOCS_CONTROLLER_MAP = createViewControllerMap();
export const VIEW_DOCS_SEARCH_RECORDS = createViewSearchRecords();
export const VIEW_DOCS_SITEMAP_ENTRIES = createViewSitemapEntries();
export const VIEW_DOCS_WARM_VIEWS = createViewWarmList();
export const VIEW_DOCS_SOURCE_FILES = createViewSourceList();
export const VIEW_DOCS_PREV_NEXT = createViewPrevNextMap();
export const VIEW_DOCS_COVERAGE = createViewCoverageReport();
export const VIEW_DOCS_DOCUMENTATION_MANIFEST = createViewDocumentationManifest();

export default VIEW_DOCS_DOCUMENTATION_MANIFEST;
