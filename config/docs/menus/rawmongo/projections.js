'use strict';

// config/docs/menus/rawmongo/projections.js

import {
  RAWMONGO_DOCS_SCHEMA_VERSION,
  RAWMONGO_DOCS_SOURCE_REVISION,
  RAWMONGO_DOCS_BLUEPRINT_REVISION,
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_GROUPS,
  RAWMONGO_DOCS_PAGES,
  RAWMONGO_SUBMODULES,
  rawMongoDocsPage,
  validateRawMongoDocsCatalog,
} from './catalog.js';
import { deepFreeze, normalizeBasePath } from '../menu-utils.js';

function clean(value) { return String(value ?? '').trim(); }
function currentVersion(options = {}) {
  return clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
}
function docsRoot(options = {}) {
  return normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${currentVersion(options)}`,
  );
}
function rawMongoRoot(options = {}) {
  return normalizeBasePath(options.basePath || `${docsRoot(options)}/rawmongo`);
}
function pageUrl(page, options = {}) {
  const base = rawMongoRoot(options).replace(/\/+$/g, '');
  return page.path ? `${base}/${page.path}` : base;
}
function statuses(options = {}, fallback = ['planned', 'draft', 'review', 'published']) {
  const values = options.contentStatuses || fallback;
  return new Set((Array.isArray(values) ? values : String(values).split(',')).map(clean).filter(Boolean));
}

export function createRawMongoRouteRecords(options = {}) {
  validateRawMongoDocsCatalog();
  const prefix = clean(options.routeNamePrefix || 'docs.rawmongo');
  return deepFreeze(RAWMONGO_DOCS_PAGES.map((page) => ({
    id: page.id,
    method: options.method || 'GET',
    path: pageUrl(page, options),
    relativePath: page.path,
    name: prefix ? `${prefix}.${page.routeName}` : page.routeName,
    action: page.method,
    view: page.view,
    source: page.source,
    docPath: page.docPath,
    book: page.book,
    group: page.group,
    pageType: page.pageType,
    layer: page.layer,
    stability: page.stability,
    topology: page.topology,
    capabilities: page.capabilities,
    contentStatus: page.contentStatus,
    page,
  })));
}

export function createRawMongoControllerMap() {
  validateRawMongoDocsCatalog();
  return deepFreeze(Object.fromEntries(
    RAWMONGO_DOCS_PAGES.map((page) => [page.method, {
      id: page.id,
      view: page.view,
      source: page.source,
      docPath: page.docPath,
      routeName: page.routeName,
      layer: page.layer,
      pageType: page.pageType,
    }]),
  ));
}

export function createRawMongoSearchRecords(options = {}) {
  validateRawMongoDocsCatalog();
  return deepFreeze(RAWMONGO_DOCS_PAGES.map((page) => ({
    id: page.id,
    type: 'documentation',
    product: 'RawNode RawMongo',
    title: page.title,
    label: page.label,
    url: pageUrl(page, options),
    description: page.description,
    keywords: page.keywords,
    aliases: page.aliases,
    book: page.book,
    group: page.group,
    layer: page.layer,
    pageType: page.pageType,
    stability: page.stability,
    status: page.status,
    contentStatus: page.contentStatus,
    audience: page.audience,
    topology: page.topology,
    capabilities: page.capabilities,
    source: page.source,
  })));
}

export function createRawMongoSitemapEntries(options = {}) {
  validateRawMongoDocsCatalog();
  return deepFreeze(RAWMONGO_DOCS_PAGES.map((page) => ({
    id: page.id,
    url: pageUrl(page, options),
    priority: page.chapter === 1 ? 1 : page.featured ? 0.9 : page.pageType === 'module' ? 0.85 : 0.7,
    changefreq: ['internal', 'reference'].includes(page.pageType) ? 'monthly' : 'weekly',
    indexable: !['internal'].includes(page.pageType) && !['internal', 'generated'].includes(page.stability),
    status: page.status,
    contentStatus: page.contentStatus,
  })));
}

export function createRawMongoWarmList(options = {}) {
  validateRawMongoDocsCatalog();
  const allowed = statuses(options, ['published']);
  return deepFreeze(RAWMONGO_DOCS_PAGES
    .filter((page) => allowed.has(page.contentStatus))
    .map((page) => page.view));
}

export function createRawMongoSourceList(options = {}) {
  validateRawMongoDocsCatalog();
  const allowed = statuses(options);
  return deepFreeze(RAWMONGO_DOCS_PAGES
    .filter((page) => allowed.has(page.contentStatus))
    .map((page) => page.source));
}

export function createRawMongoPrevNextMap(options = {}) {
  validateRawMongoDocsCatalog();
  const output = Object.create(null);
  for (let index = 0; index < RAWMONGO_DOCS_PAGES.length; index += 1) {
    const page = RAWMONGO_DOCS_PAGES[index];
    const previous = RAWMONGO_DOCS_PAGES[index - 1] || null;
    const next = RAWMONGO_DOCS_PAGES[index + 1] || null;
    output[page.id] = {
      page: { id: page.id, title: page.title, url: pageUrl(page, options) },
      previous: previous ? { id: previous.id, title: previous.title, url: pageUrl(previous, options) } : null,
      next: next ? { id: next.id, title: next.title, url: pageUrl(next, options) } : null,
    };
  }
  return deepFreeze(output);
}

export function createRawMongoBreadcrumbs(pageOrKey, options = {}) {
  const page = typeof pageOrKey === 'object' && pageOrKey ? pageOrKey : rawMongoDocsPage(pageOrKey);
  if (!page) return deepFreeze([]);
  const book = RAWMONGO_DOCS_BOOKS.find((entry) => entry.key === page.book) || null;
  const group = RAWMONGO_DOCS_GROUPS.find((entry) => entry.key === page.group) || null;
  const items = [
    { label: 'RawNode Docs', url: docsRoot(options) },
    { label: 'RawMongo', url: rawMongoRoot(options) },
  ];
  if (book) items.push({ label: book.shortLabel || book.label, url: null });
  if (group) items.push({ label: group.label, url: null });
  if (page.chapter !== 1) items.push({ label: page.title, url: pageUrl(page, options) });
  return deepFreeze(items);
}

export function createRawMongoModuleRecords(options = {}) {
  return deepFreeze(RAWMONGO_SUBMODULES.map((module) => ({
    ...module,
    url: `${rawMongoRoot(options).replace(/\/+$/g, '')}/${module.slug}`,
    page: rawMongoDocsPage(module.slug),
  })));
}

export function createRawMongoCoverageLedger(options = {}) {
  return deepFreeze(RAWMONGO_DOCS_PAGES.map((page) => ({
    id: `rawmongo-topic-${page.id.replace(/^rawmongo-/, '')}`,
    title: page.title,
    layer: page.layer,
    page: page.docPath,
    section: page.title,
    sourceFiles: page.sourceRefs,
    status: page.contentStatus,
    examples: page.exampleIds,
    tests: page.testRefs,
    topology: page.topology,
    capabilities: page.capabilities,
    sourceRevision: page.sourceRevision,
    url: pageUrl(page, options),
  })));
}

export function createRawMongoCoverageReport() {
  validateRawMongoDocsCatalog();
  const countBy = (key) => Object.fromEntries(
    [...new Set(RAWMONGO_DOCS_PAGES.map((page) => page[key]))]
      .sort()
      .map((value) => [value, RAWMONGO_DOCS_PAGES.filter((page) => page[key] === value).length]),
  );
  const countArrayValues = (key) => {
    const values = new Map();
    for (const page of RAWMONGO_DOCS_PAGES) {
      for (const value of page[key] || []) values.set(value, (values.get(value) || 0) + 1);
    }
    return Object.fromEntries([...values].sort(([left], [right]) => left.localeCompare(right)));
  };
  return deepFreeze({
    schemaVersion: RAWMONGO_DOCS_SCHEMA_VERSION,
    sourceRevision: RAWMONGO_DOCS_SOURCE_REVISION,
    blueprintRevision: RAWMONGO_DOCS_BLUEPRINT_REVISION,
    pages: RAWMONGO_DOCS_PAGES.length,
    books: RAWMONGO_DOCS_BOOKS.length,
    groups: RAWMONGO_DOCS_GROUPS.length,
    modules: RAWMONGO_SUBMODULES.length,
    byBook: countBy('book'),
    byGroup: countBy('group'),
    byLayer: countBy('layer'),
    byPageType: countBy('pageType'),
    byStatus: countBy('status'),
    byContentStatus: countBy('contentStatus'),
    byPhase: countBy('publicationPhase'),
    byTopology: countArrayValues('topology'),
    byCapability: countArrayValues('capabilities'),
    missingSourceRefs: RAWMONGO_DOCS_PAGES.filter((page) => !page.sourceRefs.length).map((page) => page.id),
    missingDescriptions: RAWMONGO_DOCS_PAGES.filter((page) => !page.description).map((page) => page.id),
    missingExamples: RAWMONGO_DOCS_PAGES.filter((page) => !page.exampleIds.length).map((page) => page.id),
    missingTests: RAWMONGO_DOCS_PAGES.filter((page) => !page.testRefs.length).map((page) => page.id),
  });
}

export function createRawMongoDocumentationManifest(options = {}) {
  const version = currentVersion(options);
  const basePath = rawMongoRoot(options);
  return deepFreeze({
    schemaVersion: RAWMONGO_DOCS_SCHEMA_VERSION,
    product: 'rawnode-rawmongo',
    version,
    basePath,
    sourceRevision: RAWMONGO_DOCS_SOURCE_REVISION,
    blueprintRevision: RAWMONGO_DOCS_BLUEPRINT_REVISION,
    counts: {
      pages: RAWMONGO_DOCS_PAGES.length,
      books: RAWMONGO_DOCS_BOOKS.length,
      groups: RAWMONGO_DOCS_GROUPS.length,
      modules: RAWMONGO_SUBMODULES.length,
    },
    modules: createRawMongoModuleRecords(options),
    routes: createRawMongoRouteRecords(options),
    search: createRawMongoSearchRecords(options),
    sitemap: createRawMongoSitemapEntries(options),
    warm: createRawMongoWarmList(options),
    sources: createRawMongoSourceList(options),
    prevNext: createRawMongoPrevNextMap(options),
    coverage: createRawMongoCoverageReport(),
    ledger: createRawMongoCoverageLedger(options),
  });
}

export const RAWMONGO_DOCS_ROUTE_RECORDS = createRawMongoRouteRecords();
export const RAWMONGO_DOCS_CONTROLLER_MAP = createRawMongoControllerMap();
export const RAWMONGO_DOCS_SEARCH_RECORDS = createRawMongoSearchRecords();
export const RAWMONGO_DOCS_SITEMAP_ENTRIES = createRawMongoSitemapEntries();
export const RAWMONGO_DOCS_WARM_VIEWS = createRawMongoWarmList();
export const RAWMONGO_DOCS_SOURCE_FILES = createRawMongoSourceList();
export const RAWMONGO_DOCS_PREV_NEXT = createRawMongoPrevNextMap();
export const RAWMONGO_DOCS_MODULE_RECORDS = createRawMongoModuleRecords();
export const RAWMONGO_DOCS_COVERAGE_LEDGER = createRawMongoCoverageLedger();
export const RAWMONGO_DOCS_COVERAGE = createRawMongoCoverageReport();
export const RAWMONGO_DOCS_DOCUMENTATION_MANIFEST = createRawMongoDocumentationManifest();

export default RAWMONGO_DOCS_DOCUMENTATION_MANIFEST;
