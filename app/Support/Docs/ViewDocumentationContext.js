'use strict';

import {
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
  VIEW_DOCS_PAGES,
  viewDocsPage,
} from '../../../config/docs/menus/view/catalog.js';
import {
  createViewBreadcrumbs,
  createViewPrevNextMap,
  createViewSearchRecords,
  createViewSitemapEntries,
  createViewCoverageReport,
  createViewDocumentationManifest,
} from '../../../config/docs/menus/view/projections.js';
import {
  createViewSidebar,
} from '../../../config/docs/menus/view/index.js';

const PAGE_BY_ID = new Map(VIEW_DOCS_PAGES.map((page) => [page.id, page]));
const BOOK_BY_KEY = new Map(VIEW_DOCS_BOOKS.map((book) => [book.key, book]));
const GROUP_BY_KEY = new Map(VIEW_DOCS_GROUPS.map((group) => [group.key, group]));
const PREV_NEXT = createViewPrevNextMap({ version: '1.x' });
const SEARCH = createViewSearchRecords({ version: '1.x' });
const SITEMAP = createViewSitemapEntries({ version: '1.x' });
const COVERAGE = createViewCoverageReport();
const MANIFEST = createViewDocumentationManifest({ version: '1.x' });

function clean(value) {
  return String(value ?? '').trim();
}

function currentUrl(req, page) {
  const value = clean(req?.originalUrl || req?.url);
  return value || `/docs/1.x/view${page.path ? `/${page.path}` : ''}`;
}

function link(value, fallback = null) {
  if (!value || typeof value !== 'object') return fallback;
  return Object.freeze({
    id: value.id || null,
    title: value.title || value.label || null,
    label: value.label || value.title || null,
    href: value.url || value.href || null,
    url: value.url || value.href || null,
  });
}

export function viewDocumentationPage(value) {
  const page = typeof value === 'object' && value
    ? value
    : viewDocsPage(value);
  return page?.id ? PAGE_BY_ID.get(page.id) || page : null;
}

export function buildViewDocumentationContext(pageInput, { req = null } = {}) {
  const page = viewDocumentationPage(pageInput);
  if (!page) {
    const error = new Error(`Unknown RawNode View documentation page [${String(pageInput)}].`);
    error.code = 'VIEW_DOCUMENTATION_PAGE_NOT_FOUND';
    error.status = 404;
    throw error;
  }

  const book = BOOK_BY_KEY.get(page.book) || null;
  const group = GROUP_BY_KEY.get(page.group) || null;
  const sequence = PREV_NEXT[page.id] || {};
  const url = currentUrl(req, page);
  const canonicalUrl = `/docs/1.x/view${page.path ? `/${page.path}` : ''}`;
  const sidebar = createViewSidebar({
    version: '1.x',
    currentPath: canonicalUrl,
    contentStatuses: ['published'],
  });

  const breadcrumbs = createViewBreadcrumbs(page, { version: '1.x' }).map((entry, index, list) => ({
    label: entry.label,
    href: entry.url || canonicalUrl,
    current: index === list.length - 1,
  }));

  return Object.freeze({
    appName: 'RawNode',
    organizationName: 'RawNode',
    docsVersion: '1.x',
    docsBase: '/docs/1.x',
    docsBasePath: '/docs/1.x',
    docsSearchUrl: '/docs/1.x/view/search-index.json',
    apiReferenceUrl: '/docs/1.x/view/reference',
    githubUrl: process.env.DOCS_VIEW_GITHUB_URL || 'https://github.com/rawnode',
    supportUrl: '/docs/support',
    changelogUrl: '/docs/changelog',
    docsShellBuild: process.env.DOCS_VIEW_BUILD_ID || 'view-docs-1.0.0',
    docsBuildId: process.env.DOCS_VIEW_BUILD_ID || 'view-docs-1.0.0',
    docsLayoutVersion: '1',
    docsSkin: process.env.DOCS_VIEW_SKIN || 'node-emerald',
    sdspaEnabled: true,
    sdspaTraceEnabled: process.env.SDSPA_TRACE === 'true',
    currentUrl: url,
    canonicalUrl,
    title: page.title,
    description: page.description,
    docPath: page.docPath,
    docsCurrentPath: canonicalUrl,
    docsCurrentDocKey: page.docPath,
    docsNodeKey: 'view',
    docsDepth: page.path ? page.path.split('/').length : 0,
    tocDepth: page.tocDepth || 4,
    bodyClass: `docs-view docs-view-${page.group}`,
    docsBreadcrumbs: Object.freeze(breadcrumbs),
    docsNavTree: sidebar,
    docsSection: Object.freeze({
      key: 'view',
      fullKey: `view.${page.group}`,
      title: 'RawNode View',
      home: '/docs/1.x/view',
      bodyClass: `docs-section-view docs-section-view-${page.group}`,
      metaLinks: Object.freeze([
        { label: 'View manifest', href: '/docs/1.x/view/manifest.json' },
        { label: 'Search index', href: '/docs/1.x/view/search-index.json' },
      ]),
    }),
    meta: Object.freeze({
      title: page.title,
      description: page.description,
      canonical: canonicalUrl,
      category: group?.label || 'RawNode View',
      chapter: `${page.chapter} of ${VIEW_DOCS_PAGES.length}`,
      tocDepth: page.tocDepth || 4,
      sourceFile: page.source,
      tags: Object.freeze(page.keywords || []),
      bodyClass: `docs-view-page docs-view-page-${page.group}`,
      styles: Object.freeze(['/assets/css/docs/view-docs.css']),
      modules: Object.freeze([]),
      pageModules: '/assets/js/docs/view/index.js',
      updatedAt: process.env.DOCS_VIEW_UPDATED_AT || null,
    }),
    page: Object.freeze({
      id: page.id,
      chapter: page.chapter,
      title: page.title,
      label: page.label,
      status: page.status,
      book: page.book,
      group: page.group,
      url: canonicalUrl,
      source: page.source,
    }),
    viewDocs: Object.freeze({
      page,
      book,
      group,
      totalPages: VIEW_DOCS_PAGES.length,
      coverage: COVERAGE,
    }),
    previousUrl: sequence.previous?.url || null,
    previousTitle: sequence.previous?.title || null,
    nextUrl: sequence.next?.url || null,
    nextTitle: sequence.next?.title || null,
    editPageUrl: process.env.DOCS_VIEW_EDIT_BASE
      ? `${process.env.DOCS_VIEW_EDIT_BASE.replace(/\/$/, '')}/${page.source}`
      : null,
    sourceUrl: process.env.DOCS_VIEW_SOURCE_BASE
      ? `${process.env.DOCS_VIEW_SOURCE_BASE.replace(/\/$/, '')}/${page.source}`
      : null,
  });
}

export function viewDocumentationSearchIndex() {
  return SEARCH;
}

export function viewDocumentationSitemap() {
  return SITEMAP;
}

export function viewDocumentationManifest() {
  return MANIFEST;
}

export function viewDocumentationCoverage() {
  return COVERAGE;
}

export default buildViewDocumentationContext;
