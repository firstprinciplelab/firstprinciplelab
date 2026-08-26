'use strict';

// config/docs/menus/rawmongo/index.js
// Source-driven navigation for the complete RawMongo documentation system.

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../menu-utils.js';

import {
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_GROUPS,
  RAWMONGO_DOCS_PAGES,
  RAWMONGO_GROUPS,
  RAWMONGO_SUBMODULES,
  rawMongoDocsPage,
  rawMongoDocsPagesByBook,
  rawMongoDocsPagesByGroup,
  rawMongoSubmodule,
  validateRawMongoCatalog,
  validateRawMongoDocsCatalog,
} from './catalog.js';

export * from './layouts.js';
export * from './projections.js';

function clean(value) {
  return String(value ?? '').trim();
}

function stringSet(value) {
  if (value == null || value === '') return new Set();
  const items = Array.isArray(value) ? value : String(value).split(',');
  return new Set(items.map((entry) => clean(entry).toLowerCase()).filter(Boolean));
}

function normalizePath(value) {
  try {
    const url = new URL(String(value || '/'), 'http://rawnode.local');
    return url.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return '/';
  }
}

function annotateCurrent(items, currentPath) {
  const current = normalizePath(currentPath);
  return (items || []).map((item) => {
    const children = annotateCurrent(item.children || [], current);
    const href = clean(item.href);
    const internal = href.startsWith('/') && !href.startsWith('//');
    const target = internal ? normalizePath(href) : null;
    const exact = Boolean(target && target === current);
    const descendant = Boolean(
      target && item.matchDescendants === true && current.startsWith(`${target}/`),
    );
    const childActive = children.some((child) => child.isActive === true || child.isOpen === true);

    return {
      ...item,
      children,
      isActive: item.isActive === true || exact || descendant,
      isOpen: item.isOpen === true || childActive || exact || descendant,
    };
  });
}

function pageUrl(page, basePath) {
  return page.path ? `${basePath}/${page.path}` : basePath;
}

function mergePage(page, overrides = {}) {
  const selected = overrides?.[page.id] || overrides?.[page.slug] || overrides?.[page.path];
  if (!selected || typeof selected !== 'object') return page;
  return {
    ...page,
    ...selected,
    aliases: Array.isArray(selected.aliases) ? selected.aliases : page.aliases,
    keywords: Array.isArray(selected.keywords) ? selected.keywords : page.keywords,
  };
}

function buildPageLink(link, page, basePath, options = {}) {
  return {
    ...link(page.id, page.label, pageUrl(page, basePath), {
      icon: page.icon,
      description: page.description,
      badge: page.badge,
      badgeTone: page.badgeTone,
      keywords: page.keywords,
      hidden: options.hidden === true,
      disabled: options.disabled === true,
      matchDescendants: options.matchDescendants === true,
    }),
    pageId: page.id,
    pageNumber: page.chapter,
    book: page.book,
    group: page.group,
    layer: page.layer,
    pageType: page.pageType,
    status: page.status,
    contentStatus: page.contentStatus,
    topology: page.topology,
    capabilities: page.capabilities,
  };
}

function collectPageIds(items, output = new Set()) {
  for (const item of items || []) {
    if (item?.pageId) output.add(String(item.pageId));
    if (Array.isArray(item?.children)) collectPageIds(item.children, output);
  }
  return output;
}

function assertCompleteRawMongoMenu(items, pages = RAWMONGO_DOCS_PAGES, code = 'RAWMONGO_DOCS_SIDEBAR_INCOMPLETE') {
  const found = collectPageIds(items);
  const missing = pages.filter((page) => !found.has(page.id)).map((page) => page.id);
  if (!missing.length) return true;

  const error = new Error(`RawMongo documentation sidebar is incomplete. Missing ${missing.length} pages.`);
  error.code = code;
  error.details = { missing, expected: pages.length, found: found.size };
  throw error;
}

function publicationFilter(options = {}, showAll = false, respectEnvironment = true) {
  if (showAll) return null;
  const configured = options.contentStatuses ?? (
    respectEnvironment ? process.env.DOCS_RAWMONGO_CONTENT_STATUSES : null
  );
  if (configured == null || configured === '') return null;
  return stringSet(configured);
}

function contextPaths(options = {}) {
  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const basePath = normalizeBasePath(options.basePath || `${docsRoot}/rawmongo`);
  return { version, docsRoot, basePath };
}

function renderBooks(bookKeys, options = {}) {
  validateRawMongoDocsCatalog();

  const { docsRoot, basePath } = contextPaths(options);
  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;
  const hiddenPages = showAll
    ? new Set()
    : stringSet(options.hiddenPages ?? (respectEnvironment ? process.env.DOCS_RAWMONGO_HIDDEN_PAGES : []));
  const disabledPages = showAll
    ? new Set()
    : stringSet(options.disabledPages ?? (respectEnvironment ? process.env.DOCS_RAWMONGO_DISABLED_PAGES : []));
  const allowedContentStatuses = publicationFilter(options, showAll, respectEnvironment);
  const pageOverrides = options.pageOverrides || Object.create(null);
  const groupOverrides = options.groupOverrides || Object.create(null);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [];

  const selectedBooks = RAWMONGO_DOCS_BOOKS
    .filter((book) => bookKeys.includes(book.key))
    .sort((left, right) => left.order - right.order);

  for (const book of selectedBooks) {
    const renderedGroups = [];
    const bookGroups = RAWMONGO_DOCS_GROUPS
      .filter((entry) => entry.book === book.key)
      .sort((left, right) => left.order - right.order);

    for (const baseGroup of bookGroups) {
      const groupMeta = { ...baseGroup, ...(groupOverrides[baseGroup.key] || {}) };
      const children = RAWMONGO_DOCS_PAGES
        .filter((page) => page.group === baseGroup.key)
        .filter((page) => !allowedContentStatuses || allowedContentStatuses.has(page.contentStatus))
        .sort((left, right) => left.order - right.order)
        .map((basePage) => {
          const page = mergePage(basePage, pageOverrides);
          const keys = [page.id, page.slug, page.path].map((value) => clean(value).toLowerCase());
          const hidden = !showAll && (keys.some((key) => hiddenPages.has(key)) || page.hidden === true);
          const disabled = !showAll && (keys.some((key) => disabledPages.has(key)) || page.disabled === true);
          return buildPageLink(link, page, basePath, { hidden, disabled });
        });

      if (!children.length) continue;
      renderedGroups.push(group(groupMeta.id, groupMeta.label, {
        icon: groupMeta.icon,
        description: groupMeta.description,
        badge: groupMeta.badge,
        badgeTone: groupMeta.badgeTone,
        children,
        matchDescendants: true,
      }));
    }

    if (!renderedGroups.length) continue;
    menu.push(header(book.id, book.label));
    menu.push(...renderedGroups);
  }

  if (options.includeFooter !== false) {
    menu.push(
      divider(`rawmongo-${bookKeys.join('-')}-context-divider`),
      link(`rawmongo-${bookKeys.join('-')}-framework`, 'Back to RawNode Docs', docsRoot, {
        icon: 'tabler-home',
        description: 'Return to the complete RawNode framework documentation.',
      }),
      link(`rawmongo-${bookKeys.join('-')}-github`, 'RawNode on GitHub', clean(
        options.githubUrl || process.env.DOCS_RAWMONGO_GITHUB_URL || 'https://github.com/rawnode',
      ), {
        icon: 'tabler-brand-github',
        description: 'Source code, issues, releases, and contribution workflow.',
      }),
    );
  }

  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  return finalizeDocsMenu(annotated, { maxDepth: 8 });
}

/**
 * Build the deliberately compact public RawMongo navigation.
 * The complete 829-page tree is available through createRawMongoCompleteSidebar().
 */
export function createRawMongoSidebar(options = {}) {
  validateRawMongoCatalog();
  validateRawMongoDocsCatalog();

  const { docsRoot, basePath } = contextPaths(options);
  const { header, divider, link } = createDocsMenuBuilder({ basePath });
  const page = (key) => {
    const result = rawMongoDocsPage(key);
    if (!result) throw new Error(`RawMongo documentation page '${key}' is missing.`);
    return result;
  };
  const pageLink = (id, label, key, config = {}) => link(id, label, pageUrl(page(key), basePath), config);

  const menu = [
    header('rawmongo-public-start', 'Start Here'),
    pageLink('rawmongo-public-introduction', 'Introduction', '', {
      icon: 'tabler-rocket',
      description: 'RawMongo’s purpose, layers, and production contract.',
      matchDescendants: false,
    }),
    pageLink('rawmongo-public-quick-start', '60-Second Quick Start', 'quick-start', {
      icon: 'tabler-bolt', badge: 'Start', badgeTone: 'success',
      description: 'Connect, query, model, and close correctly.',
    }),
    pageLink('rawmongo-public-installation', 'Installation & Configuration', 'installation-and-runtime-requirements', {
      icon: 'tabler-settings-code',
      description: 'Runtime requirements, connections, profiles, and application boot.',
    }),

    header('rawmongo-public-learn', 'Learn RawMongo'),
    pageLink('rawmongo-public-learn-path', 'Learn RawMongo', 'learn', {
      icon: 'tabler-school',
      description: 'Progressive tutorial, core concepts, and BSON foundations.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-driver', 'Native Driver', 'driver', {
      icon: 'tabler-database',
      description: 'MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, pools, and protocol.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-orm', 'ORM', 'orm', {
      icon: 'tabler-cube',
      description: 'Model, QueryBuilder, relations, validation, tenancy, caching, and types.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-reliability', 'Reliability', 'reliability', {
      icon: 'tabler-shield-check',
      description: 'Deadlines, admission, delivery semantics, retries, budgets, and post-acknowledgement work.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-schema', 'Schema & Migrations', 'schema-migrations', {
      icon: 'tabler-schema',
      description: 'Desired state, migrations, manifests, online evolution, and durable backfills.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-enterprise', 'Enterprise Persistence', 'enterprise', {
      icon: 'tabler-building-bank',
      description: 'Unit of Work, domain events, outbox, audit, and transactional recovery.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-studio', 'Data Studio', 'data-studio', {
      icon: 'tabler-tools',
      description: 'Contracts, analysis, manifests, previews, diagnostics, and local Studio.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-integrations', 'Framework Integration', 'integrations', {
      icon: 'tabler-plug-connected',
      description: 'Foundation, Config, Cache, Events, Redis, Validator, HTTP, Live, Security, Monitor, and Console.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-production', 'Production', 'production', {
      icon: 'tabler-building-factory-2', badge: 'Enterprise', badgeTone: 'danger',
      description: 'Topology, capacity, security, observability, deployment, failure injection, and recovery.',
      matchDescendants: true,
    }),

    header('rawmongo-public-use', 'Use & Explore'),
    pageLink('rawmongo-public-cookbook', 'Cookbook', 'cookbook', {
      icon: 'tabler-chef-hat',
      description: 'Task-oriented, topology-aware RawMongo recipes.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-applications', 'Complete Applications', 'applications', {
      icon: 'tabler-apps',
      description: 'Article, multi-tenant commerce, and enterprise operations applications.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-internals', 'Internals', 'internals', {
      icon: 'tabler-hierarchy-3',
      description: 'Implementation architecture with explicit public/internal boundaries.',
      matchDescendants: true,
    }),
    pageLink('rawmongo-public-reference', 'Reference', 'reference', {
      icon: 'tabler-braces',
      description: 'Source-derived imports, APIs, commands, configuration, events, metrics, errors, and compatibility.',
      matchDescendants: true,
    }),

    divider('rawmongo-public-external-divider'),
    link('rawmongo-public-framework', 'Back to RawNode Docs', docsRoot, {
      icon: 'tabler-arrow-left',
      description: 'Return to the complete RawNode framework documentation.',
    }),
    link('rawmongo-public-github', 'RawNode on GitHub', clean(
      options.githubUrl || process.env.DOCS_RAWMONGO_GITHUB_URL || 'https://github.com/rawnode',
    ), {
      icon: 'tabler-brand-github',
      description: 'Source code, issues, releases, and contribution workflow.',
    }),
  ];

  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  return finalizeDocsMenu(annotated, { maxDepth: 8 });
}

/** Build the complete source-driven RawMongo documentation tree. */
export function createRawMongoCompleteSidebar(options = {}) {
  const sidebar = renderBooks(RAWMONGO_DOCS_BOOKS.map((book) => book.key), {
    ...options,
    showAll: options.showAll !== false,
    respectEnvironment: options.respectEnvironment === true,
  });
  if (options.showAll !== false) assertCompleteRawMongoMenu(sidebar);
  return sidebar;
}

const FOCUSED_CONTEXTS = Object.freeze({
  start: Object.freeze({ title: 'Start Here', books: ['start'] }),
  learn: Object.freeze({ title: 'Learn RawMongo', books: ['tutorial', 'concepts', 'bson'] }),
  concepts: Object.freeze({ title: 'RawMongo Core Concepts', books: ['concepts'] }),
  bson: Object.freeze({ title: 'BSON for RawMongo Developers', books: ['bson'] }),
  driver: Object.freeze({ title: 'RawMongo Native Driver', books: ['driver'] }),
  reliability: Object.freeze({ title: 'RawMongo Reliability', books: ['reliability'] }),
  orm: Object.freeze({ title: 'RawMongo ORM', books: ['orm'] }),
  enterprise: Object.freeze({ title: 'RawMongo Enterprise Persistence', books: ['enterprise'] }),
  schema: Object.freeze({ title: 'RawMongo Schema & Migrations', books: ['schema'] }),
  studio: Object.freeze({ title: 'RawMongo Data Studio', books: ['studio'] }),
  integrations: Object.freeze({ title: 'RawMongo Framework Integration', books: ['integrations'] }),
  production: Object.freeze({ title: 'RawMongo Production & Operations', books: ['production'] }),
  cookbook: Object.freeze({ title: 'RawMongo Cookbook', books: ['cookbook'] }),
  applications: Object.freeze({ title: 'RawMongo Complete Applications', books: ['applications'] }),
  internals: Object.freeze({ title: 'RawMongo Internal Architecture', books: ['internals'] }),
  reference: Object.freeze({ title: 'RawMongo Generated Reference', books: ['reference'] }),
});

export function createRawMongoFocusedSidebar(context, options = {}) {
  const key = clean(context).toLowerCase();
  const definition = FOCUSED_CONTEXTS[key];
  if (!definition) {
    const error = new Error(`Unknown RawMongo documentation context '${context}'.`);
    error.code = 'RAWMONGO_DOCS_CONTEXT_UNKNOWN';
    error.details = { context, supported: Object.keys(FOCUSED_CONTEXTS) };
    throw error;
  }

  const sidebar = renderBooks(definition.books, options);
  if (options.showAll === true) {
    const pages = RAWMONGO_DOCS_PAGES.filter((page) => definition.books.includes(page.book));
    assertCompleteRawMongoMenu(sidebar, pages, 'RAWMONGO_DOCS_FOCUSED_SIDEBAR_INCOMPLETE');
  }
  return sidebar;
}

export function createRawMongoGroupSidebar(groupKey, options = {}) {
  validateRawMongoDocsCatalog();
  const key = clean(groupKey).toLowerCase();
  const groupMeta = RAWMONGO_DOCS_GROUPS.find((entry) => entry.key === key);
  if (!groupMeta) {
    const error = new Error(`Unknown RawMongo documentation group '${groupKey}'.`);
    error.code = 'RAWMONGO_DOCS_GROUP_UNKNOWN';
    throw error;
  }

  const { docsRoot, basePath } = contextPaths(options);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const pages = rawMongoDocsPagesByGroup(key);
  const menu = [
    header(`${groupMeta.id}-context`, groupMeta.label),
    group(`${groupMeta.id}-pages`, groupMeta.label, {
      icon: groupMeta.icon,
      description: groupMeta.description,
      children: pages.map((page) => buildPageLink(link, page, basePath)),
      matchDescendants: true,
    }),
    divider(`${groupMeta.id}-divider`),
    link(`${groupMeta.id}-rawmongo`, 'Back to RawMongo', basePath, { icon: 'tabler-arrow-left' }),
    link(`${groupMeta.id}-framework`, 'Back to RawNode Docs', docsRoot, { icon: 'tabler-home' }),
  ];
  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  const sidebar = finalizeDocsMenu(annotated, { maxDepth: 8 });
  if (options.showAll === true) assertCompleteRawMongoMenu(sidebar, pages, 'RAWMONGO_DOCS_GROUP_SIDEBAR_INCOMPLETE');
  return sidebar;
}

export function getRawMongoPage(value) { return rawMongoDocsPage(value); }
export function getRawMongoPagesByGroup(value) { return rawMongoDocsPagesByGroup(value); }
export function getRawMongoPagesByBook(value) { return rawMongoDocsPagesByBook(value); }
export function getRawMongoSubmodule(value) { return rawMongoSubmodule(value); }

export const RAWMONGO_SIDEBAR = createRawMongoSidebar();
export const RAWMONGO_COMPLETE_SIDEBAR = createRawMongoCompleteSidebar();
export const RAWMONGO_START_SIDEBAR = createRawMongoFocusedSidebar('start');
export const RAWMONGO_LEARN_SIDEBAR = createRawMongoFocusedSidebar('learn');
export const RAWMONGO_CONCEPTS_SIDEBAR = createRawMongoFocusedSidebar('concepts');
export const RAWMONGO_BSON_SIDEBAR = createRawMongoFocusedSidebar('bson');
export const RAWMONGO_DRIVER_SIDEBAR = createRawMongoFocusedSidebar('driver');
export const RAWMONGO_RELIABILITY_SIDEBAR = createRawMongoFocusedSidebar('reliability');
export const RAWMONGO_ORM_SIDEBAR = createRawMongoFocusedSidebar('orm');
export const RAWMONGO_ENTERPRISE_SIDEBAR = createRawMongoFocusedSidebar('enterprise');
export const RAWMONGO_SCHEMA_SIDEBAR = createRawMongoFocusedSidebar('schema');
export const RAWMONGO_STUDIO_SIDEBAR = createRawMongoFocusedSidebar('studio');
export const RAWMONGO_INTEGRATIONS_SIDEBAR = createRawMongoFocusedSidebar('integrations');
export const RAWMONGO_PRODUCTION_SIDEBAR = createRawMongoFocusedSidebar('production');
export const RAWMONGO_COOKBOOK_SIDEBAR = createRawMongoFocusedSidebar('cookbook');
export const RAWMONGO_APPLICATIONS_SIDEBAR = createRawMongoFocusedSidebar('applications');
export const RAWMONGO_INTERNALS_SIDEBAR = createRawMongoFocusedSidebar('internals');
export const RAWMONGO_REFERENCE_SIDEBAR = createRawMongoFocusedSidebar('reference');

export {
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_GROUPS,
  RAWMONGO_DOCS_PAGES,
  RAWMONGO_GROUPS,
  RAWMONGO_SUBMODULES,
  FOCUSED_CONTEXTS as RAWMONGO_DOCS_CONTEXTS,
};

export default RAWMONGO_SIDEBAR;
