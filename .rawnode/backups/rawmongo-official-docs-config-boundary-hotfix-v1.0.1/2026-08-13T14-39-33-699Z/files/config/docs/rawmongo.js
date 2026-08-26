'use strict';

// config/docs/rawmongo.js
// Complete RawMongo handbook, tutorial, cookbook, Studio, operations, and reference context.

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
} from './menus/rawmongo/index.js';

import {
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_GROUPS,
  RAWMONGO_DOCS_PAGES,
  RAWMONGO_DOCS_SOURCE_REVISION,
  RAWMONGO_DOCS_BLUEPRINT_REVISION,
  RAWMONGO_SUBMODULES,
} from './menus/rawmongo/catalog.js';

import {
  RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
  RAWMONGO_DOCS_COVERAGE,
} from './menus/rawmongo/projections.js';

import { rawMongoDocsLayout } from './menus/rawmongo/layouts.js';

const BASE = '/docs/1.x/rawmongo';
const DOC = 'rawmongo';
const VIEW = 'docs/rawmongo';

function clean(value) { return String(value ?? '').trim(); }
function unique(values) { return [...new Set((values || []).map(clean).filter(Boolean))]; }

function pathCovered(path, prefix) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function minimalBookPrefixes(bookKeys) {
  const selected = new Set(Array.isArray(bookKeys) ? bookKeys : [bookKeys]);
  const values = RAWMONGO_DOCS_PAGES
    .filter((page) => selected.has(page.book))
    .map((page) => clean(page.path).replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .sort((left, right) => {
      const leftDepth = left.split('/').length;
      const rightDepth = right.split('/').length;
      return leftDepth - rightDepth || left.length - right.length || left.localeCompare(right);
    });

  const output = [];
  for (const value of values) {
    if (output.some((prefix) => pathCovered(value, prefix))) continue;
    output.push(value);
  }
  return unique(output);
}

const CONTEXTS = Object.freeze({
  start: Object.freeze({
    title: 'Start Here',
    subtitle: 'Installation, first CRUD, topology, profiles, and the correct next learning path',
    badge: 'Start', icon: 'tabler-rocket', tone: 'success', books: ['start'],
    nav: RAWMONGO_START_SIDEBAR, homePath: '', rootDoc: 'rawmongo', layout: 'start',
  }),
  learn: Object.freeze({
    title: 'Learn RawMongo',
    subtitle: 'Progressive tutorial, core concepts, and BSON foundations',
    badge: 'Learn', icon: 'tabler-school', tone: 'primary', books: ['tutorial', 'concepts', 'bson'],
    nav: RAWMONGO_LEARN_SIDEBAR, homePath: 'learn', rootDoc: 'rawmongo/learn', layout: 'learn',
  }),
  driver: Object.freeze({
    title: 'RawMongo Native Driver',
    subtitle: 'Direct MongoDB control through MongoClient, Db, Collection, cursors, sessions, streams, GridFS, pools, and protocol',
    badge: 'Driver', icon: 'tabler-database', tone: 'primary', books: ['driver'],
    nav: RAWMONGO_DRIVER_SIDEBAR, homePath: 'driver', rootDoc: 'rawmongo/driver', layout: 'driver',
  }),
  reliability: Object.freeze({
    title: 'RawMongo Reliability',
    subtitle: 'Operation phases, deadlines, admission, resource budgets, delivery semantics, retries, and post-acknowledgement work',
    badge: 'Correctness', icon: 'tabler-shield-check', tone: 'warning', books: ['reliability'],
    nav: RAWMONGO_RELIABILITY_SIDEBAR, homePath: 'reliability', rootDoc: 'rawmongo/reliability', layout: 'reliability',
  }),
  orm: Object.freeze({
    title: 'RawMongo ORM',
    subtitle: 'Models, fluent queries, relations, validation, repositories, factories, caching, tenancy, and generated types',
    badge: 'ORM', icon: 'tabler-cube', tone: 'success', books: ['orm'],
    nav: RAWMONGO_ORM_SIDEBAR, homePath: 'orm', rootDoc: 'rawmongo/orm', layout: 'orm',
  }),
  enterprise: Object.freeze({
    title: 'RawMongo Enterprise Persistence',
    subtitle: 'Unit of Work, identity maps, domain events, outbox, audit, commit boundaries, and recovery',
    badge: 'Enterprise', icon: 'tabler-building-bank', tone: 'danger', books: ['enterprise'],
    nav: RAWMONGO_ENTERPRISE_SIDEBAR, homePath: 'enterprise', rootDoc: 'rawmongo/enterprise', layout: 'enterprise',
  }),
  schema: Object.freeze({
    title: 'RawMongo Schema & Migrations',
    subtitle: 'Desired state, indexes, validators, migrations, manifests, online evolution, and durable backfills',
    badge: 'Evolution', icon: 'tabler-schema', tone: 'warning', books: ['schema'],
    nav: RAWMONGO_SCHEMA_SIDEBAR, homePath: 'schema-migrations', rootDoc: 'rawmongo/schema-migrations', layout: 'schema',
  }),
  studio: Object.freeze({
    title: 'RawMongo Data Studio',
    subtitle: 'Contracts, discovery, compilation, analysis, previews, diagnostics, guarded operations, and local Studio',
    badge: 'Control Plane', icon: 'tabler-tools', tone: 'primary', books: ['studio'],
    nav: RAWMONGO_STUDIO_SIDEBAR, homePath: 'data-studio', rootDoc: 'rawmongo/data-studio', layout: 'studio',
  }),
  integrations: Object.freeze({
    title: 'RawMongo Framework Integration',
    subtitle: 'Foundation, configuration, request context, Cache, Events, Redis, Validator, HTTP, Live, Security, Monitor, and Console',
    badge: 'RawNode', icon: 'tabler-plug-connected', tone: 'primary', books: ['integrations'],
    nav: RAWMONGO_INTEGRATIONS_SIDEBAR, homePath: 'integrations', rootDoc: 'rawmongo/integrations', layout: 'integrations',
  }),
  production: Object.freeze({
    title: 'RawMongo Production & Operations',
    subtitle: 'Profiles, topology, consistency, capacity, security, observability, deployment, failure injection, and recovery',
    badge: 'Production', icon: 'tabler-building-factory-2', tone: 'danger', books: ['production'],
    nav: RAWMONGO_PRODUCTION_SIDEBAR, homePath: 'production', rootDoc: 'rawmongo/production', layout: 'production',
  }),
  cookbook: Object.freeze({
    title: 'RawMongo Cookbook',
    subtitle: 'Topology-aware, task-oriented recipes with explicit cleanup and failure behavior',
    badge: 'Recipes', icon: 'tabler-chef-hat', tone: 'success', books: ['cookbook'],
    nav: RAWMONGO_COOKBOOK_SIDEBAR, homePath: 'cookbook', rootDoc: 'rawmongo/cookbook', layout: 'cookbook',
  }),
  applications: Object.freeze({
    title: 'RawMongo Complete Applications',
    subtitle: 'Article Platform, Multi-Tenant Commerce, and Enterprise Operations architectures',
    badge: 'Applications', icon: 'tabler-apps', tone: 'success', books: ['applications'],
    nav: RAWMONGO_APPLICATIONS_SIDEBAR, homePath: 'applications', rootDoc: 'rawmongo/applications', layout: 'applications',
  }),
  internals: Object.freeze({
    title: 'RawMongo Internal Architecture',
    subtitle: 'Wire, topology, pool, operation, ORM, migration, Studio, observability, and compatibility internals',
    badge: 'Internal', icon: 'tabler-hierarchy-3', tone: 'dark', books: ['internals'],
    nav: RAWMONGO_INTERNALS_SIDEBAR, homePath: 'internals', rootDoc: 'rawmongo/internals', layout: 'internals',
  }),
  reference: Object.freeze({
    title: 'RawMongo Generated Reference',
    subtitle: 'Source-derived imports, exports, APIs, configuration, commands, bindings, events, metrics, errors, topology, and compatibility',
    badge: 'Reference', icon: 'tabler-braces', tone: 'secondary', books: ['reference'],
    nav: RAWMONGO_REFERENCE_SIDEBAR, homePath: 'reference', rootDoc: 'rawmongo/reference', layout: 'reference',
  }),
});

function contextMatch(definition) {
  const keys = new Set(definition.books);
  const prefixes = unique([
    definition.homePath,
    ...RAWMONGO_DOCS_GROUPS
      .filter((group) => keys.has(group.book))
      .map((group) => group.root),
    ...(keys.has('start')
      ? RAWMONGO_DOCS_PAGES.filter((page) => page.book === 'start').map((page) => page.path)
      : []),
  ]).filter(Boolean);

  return Object.freeze({
    section: `rawmongo-${definition.layout}`,
    docPrefix: Object.freeze(prefixes.map((path) => `${DOC}/${path}`)),
    viewPrefix: Object.freeze(prefixes.map((path) => `${VIEW}/${path}`)),
    pathPrefix: Object.freeze(prefixes.map((path) => `${BASE}/${path}`)),
  });
}

function bookMetadata(definition) {
  const keys = new Set(definition.books);
  const books = RAWMONGO_DOCS_BOOKS.filter((book) => keys.has(book.key));
  const groups = RAWMONGO_DOCS_GROUPS.filter((group) => keys.has(group.book));
  const pages = RAWMONGO_DOCS_PAGES.filter((page) => keys.has(page.book));
  return Object.freeze({
    books: Object.freeze(books.map((book) => book.key)),
    groups: Object.freeze(groups.map((group) => group.key)),
    counts: Object.freeze({ books: books.length, groups: groups.length, pages: pages.length }),
  });
}

function createContext(key, definition) {
  const home = definition.homePath ? `${BASE}/${definition.homePath}` : BASE;
  return Object.freeze({
    key,
    title: definition.title,
    subtitle: definition.subtitle,
    brand: 'RawNode RawMongo',
    home,
    rootDoc: definition.rootDoc,
    bodyClass: `docs-section-rawmongo docs-section-rawmongo-${key}`,
    ...rawMongoDocsLayout(definition.layout),
    match: contextMatch(definition),
    chrome: Object.freeze({
      logo: Object.freeze({
        text: definition.title,
        badge: definition.badge,
        icon: definition.icon,
        tone: definition.tone,
        href: home,
      }),
      sidebarFooter: Object.freeze({
        links: Object.freeze([
          Object.freeze({ label: 'RawMongo', href: BASE, icon: 'tabler-arrow-left', variant: 'label-secondary' }),
          Object.freeze({ label: 'Generated Reference', href: `${BASE}/reference`, icon: 'tabler-braces', variant: 'text-secondary' }),
        ]),
      }),
    }),
    sidebar: Object.freeze({
      summary: 'components/docs/rawmongo/sidebar/section-summary',
    }),
    slots: Object.freeze({
      sidebarAfterMeta: 'components/docs/rawmongo/sidebar/context-meta',
    }),
    docs: Object.freeze({
      product: 'rawnode-rawmongo',
      sourceRevision: RAWMONGO_DOCS_SOURCE_REVISION,
      blueprintRevision: RAWMONGO_DOCS_BLUEPRINT_REVISION,
      ...bookMetadata(definition),
    }),
    nav: definition.nav,
  });
}

const BOOK_CONTEXTS = Object.freeze(Object.fromEntries(
  Object.entries(CONTEXTS).map(([key, definition]) => [key, createContext(key, definition)]),
));

const UNIFIED_DOC_KEYS = new Set(RAWMONGO_DOCS_PAGES.map((page) => page.docPath));
function legacyOnly(prefix) {
  return (context = {}) => {
    const value = clean(
      context.docKey
      || context?.data?.docPath
      || context?.compiled?.meta?.docPath,
    ).replace(/^\/+|\/+$/g, '');
    return (value === prefix || value.startsWith(`${prefix}/`)) && !UNIFIED_DOC_KEYS.has(value);
  };
}

const legacyModel = Object.freeze({
  key: 'model',
  title: 'RawMongo Model — Legacy Dedicated Context',
  subtitle: 'Compatibility context retained for existing Model routes and menu consumers',
  home: `${BASE}/model`,
  rootDoc: 'rawmongo/model',
  bodyClass: 'docs-section-rawmongo-model',
  ...rawMongoDocsLayout('orm'),
  match: Object.freeze({
    section: 'rawmongo-model',
    test: legacyOnly('rawmongo/model'),
    docPrefix: 'rawmongo/model',
    viewPrefix: 'docs/rawmongo/model',
    pathPrefix: `${BASE}/model`,
  }),
  chrome: Object.freeze({
    logo: Object.freeze({
      text: 'RawMongo Model', badge: 'ORM', icon: 'tabler-cube', tone: 'success', href: `${BASE}/model`,
    }),
  }),
  nav: RAWMONGO_ORM_SIDEBAR,
});

const legacyAdmin = Object.freeze({
  key: 'admin',
  title: 'RawMongo Admin — Legacy Dedicated Context',
  subtitle: 'Compatibility context retained for existing Admin routes and menu consumers',
  home: `${BASE}/admin`,
  rootDoc: 'rawmongo/admin',
  bodyClass: 'docs-section-rawmongo-admin',
  ...rawMongoDocsLayout('driver'),
  match: Object.freeze({
    section: 'rawmongo-admin',
    test: legacyOnly('rawmongo/admin'),
    docPrefix: 'rawmongo/admin',
    viewPrefix: 'docs/rawmongo/admin',
    pathPrefix: `${BASE}/admin`,
  }),
  chrome: Object.freeze({
    logo: Object.freeze({
      text: 'RawMongo Admin', badge: 'Driver', icon: 'tabler-user-shield', tone: 'danger', href: `${BASE}/admin`,
    }),
  }),
  sidebar: Object.freeze({ footer: 'components/docs/rawmongo/admin/sidebar/footer' }),
  slots: Object.freeze({ sidebarAfterMeta: 'components/docs/rawmongo/admin/sidebar/quick-links' }),
  nav: RAWMONGO_DRIVER_SIDEBAR,
});

const rawmongo = {
  key: 'rawmongo',
  title: 'RawNode RawMongo',
  subtitle: 'Native MongoDB driver, reliability kernel, fluent ORM, enterprise persistence, schema evolution, and Data Studio',
  brand: 'RawNode RawMongo',
  home: BASE,
  rootDoc: 'rawmongo',
  bodyClass: 'docs-section-rawmongo',
  ...rawMongoDocsLayout('default'),

  match: Object.freeze({
    section: 'rawmongo',
    docPrefix: 'rawmongo',
    viewPrefix: 'docs/rawmongo',
    pathPrefix: BASE,
  }),

  chrome: Object.freeze({
    logo: Object.freeze({
      text: 'RawNode RawMongo',
      badge: 'Data Platform',
      icon: 'tabler-database',
      tone: 'success',
      href: BASE,
    }),
    versions: Object.freeze([
      Object.freeze({ value: '1.x', label: '1.x Stable', href: BASE, current: true }),
      Object.freeze({ value: 'next', label: 'Next', href: '/docs/next/rawmongo' }),
    ]),
    sidebarFooter: Object.freeze({
      links: Object.freeze([
        Object.freeze({ label: 'Framework Docs', href: '/docs/1.x', icon: 'tabler-arrow-left', variant: 'label-secondary' }),
        Object.freeze({ label: 'RawMongo Reference', href: `${BASE}/reference`, icon: 'tabler-braces', variant: 'text-secondary' }),
      ]),
    }),
  }),

  sidebar: Object.freeze({
    summary: 'components/docs/rawmongo/sidebar/section-summary',
  }),

  slots: Object.freeze({
    sidebarAfterMeta: 'components/docs/rawmongo/sidebar/context-meta',
  }),

  landing: Object.freeze({
    headline: 'Primitive MongoDB. Engineered into a complete RawNode data platform.',
    paths: Object.freeze([
      Object.freeze({ id: 'driver', label: 'Use the native driver', href: `${BASE}/driver`, icon: 'tabler-database' }),
      Object.freeze({ id: 'orm', label: 'Build with the ORM', href: `${BASE}/orm`, icon: 'tabler-cube' }),
      Object.freeze({ id: 'enterprise', label: 'Guarantee enterprise persistence', href: `${BASE}/enterprise`, icon: 'tabler-building-bank' }),
      Object.freeze({ id: 'studio', label: 'Operate through Data Studio', href: `${BASE}/data-studio`, icon: 'tabler-tools' }),
    ]),
    audiences: Object.freeze([
      Object.freeze({ id: 'developer', label: 'Application developers', href: `${BASE}/learn` }),
      Object.freeze({ id: 'architect', label: 'Architects', href: `${BASE}/concepts` }),
      Object.freeze({ id: 'operator', label: 'Operators', href: `${BASE}/production` }),
      Object.freeze({ id: 'maintainer', label: 'Maintainers', href: `${BASE}/internals` }),
    ]),
  }),

  docs: Object.freeze({
    schemaVersion: 2,
    product: 'rawnode-rawmongo',
    mode: 'source-driven-multi-book',
    sourceRevision: RAWMONGO_DOCS_SOURCE_REVISION,
    blueprintRevision: RAWMONGO_DOCS_BLUEPRINT_REVISION,
    counts: Object.freeze({
      pages: RAWMONGO_DOCS_PAGES.length,
      books: RAWMONGO_DOCS_BOOKS.length,
      groups: RAWMONGO_DOCS_GROUPS.length,
      modules: RAWMONGO_SUBMODULES.length,
    }),
    modules: Object.freeze({
      catalog: 'config/docs/menus/rawmongo/catalog.js',
      navigation: 'config/docs/menus/rawmongo/index.js',
      layouts: 'config/docs/menus/rawmongo/layouts.js',
      projections: 'config/docs/menus/rawmongo/projections.js',
    }),
    artifacts: Object.freeze({
      manifest: 'storage/framework/docs/rawmongo/manifest.json',
      coverage: 'storage/framework/docs/rawmongo/coverage.json',
      search: 'storage/framework/docs/rawmongo/search-index.json',
      sitemap: 'storage/framework/docs/rawmongo/sitemap.json',
    }),
  }),

  catalog: RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
  coverage: RAWMONGO_DOCS_COVERAGE,
  nav: RAWMONGO_SIDEBAR,

  // Book contexts are intentionally listed before the compatibility contexts.
  // Their broader, source-driven navigation wins equal-prefix matches, while
  // the legacy contexts remain addressable explicitly and are still safe for
  // the existing config/docs/index.js Model/Admin menu overrides.
  children: Object.freeze({
    ...BOOK_CONTEXTS,
    model: legacyModel,
    admin: legacyAdmin,
  }),
};

export {
  BASE as RAWMONGO_DOCS_BASE_PATH,
  CONTEXTS as RAWMONGO_DOCS_CONTEXT_DEFINITIONS,
  BOOK_CONTEXTS as RAWMONGO_DOCS_BOOK_CONTEXTS,
};

export default Object.freeze(rawmongo);
