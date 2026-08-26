'use strict';

// config/docs/menus/view/index.js

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../menu-utils.js';

import {
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
  VIEW_DOCS_PAGES,
  viewDocsPage,
  viewDocsPagesByBook,
  viewDocsPagesByGroup,
  validateViewDocsCatalog,
} from './catalog.js';

export * from './projections.js';

function clean(value) {
  return String(value ?? '').trim();
}

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(clean(value).toLowerCase());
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

function mergeEntry(entry, overrides = {}) {
  const selected = overrides?.[entry.id] || overrides?.[entry.slug] || overrides?.[entry.path];
  if (!selected || typeof selected !== 'object') return entry;
  return {
    ...entry,
    ...selected,
    keywords: Array.isArray(selected.keywords) ? selected.keywords : entry.keywords,
    aliases: Array.isArray(selected.aliases) ? selected.aliases : entry.aliases,
  };
}

function pageUrl(page, basePath) {
  return page.path ? `${basePath}/${page.path}` : basePath;
}

function collectPageIds(items, output = new Set()) {
  for (const item of items || []) {
    if (item?.pageId) output.add(String(item.pageId));
    if (Array.isArray(item?.children)) collectPageIds(item.children, output);
  }
  return output;
}

function assertCompleteViewMenu(items, pages = VIEW_DOCS_PAGES) {
  const found = collectPageIds(items);
  const missing = pages.filter((page) => !found.has(page.id)).map((page) => page.slug);
  if (missing.length) {
    const error = new Error(`RawNode View sidebar is incomplete. Missing: ${missing.join(', ')}`);
    error.code = 'VIEW_DOCS_SIDEBAR_INCOMPLETE';
    error.details = { missing };
    throw error;
  }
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
      matchDescendants: false,
    }),
    pageId: page.id,
    pageNumber: page.chapter,
    book: page.book,
    group: page.group,
    status: page.status,
    contentStatus: page.contentStatus,
  };
}

function publicationFilter(options = {}, showAll = false, respectEnvironment = true) {
  if (showAll) return null;
  const configured = options.contentStatuses ?? (
    respectEnvironment ? process.env.DOCS_VIEW_CONTENT_STATUSES : null
  );
  if (configured == null || configured === '') return null;
  return stringSet(configured);
}

/** Build the complete 150-page RawNode View documentation sidebar. */
export function createViewSidebar(options = {}) {
  validateViewDocsCatalog();

  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const basePath = normalizeBasePath(options.basePath || `${docsRoot}/view`);
  const githubUrl = clean(
    options.githubUrl || process.env.DOCS_VIEW_GITHUB_URL || 'https://github.com/rawnode',
  );
  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;
  const hiddenPages = showAll
    ? new Set()
    : stringSet(options.hiddenPages ?? (respectEnvironment ? process.env.DOCS_VIEW_HIDDEN_PAGES : []));
  const disabledPages = showAll
    ? new Set()
    : stringSet(options.disabledPages ?? (respectEnvironment ? process.env.DOCS_VIEW_DISABLED_PAGES : []));
  const allowedContentStatuses = publicationFilter(options, showAll, respectEnvironment);
  const pageOverrides = options.pageOverrides || Object.create(null);
  const groupOverrides = options.groupOverrides || Object.create(null);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [];

  for (const book of VIEW_DOCS_BOOKS) {
    const bookGroups = VIEW_DOCS_GROUPS
      .filter((entry) => entry.book === book.key)
      .sort((left, right) => left.order - right.order);
    const renderedGroups = [];

    for (const baseGroup of bookGroups) {
      const groupMeta = { ...baseGroup, ...(groupOverrides[baseGroup.key] || {}) };
      const children = VIEW_DOCS_PAGES
        .filter((page) => page.group === baseGroup.key)
        .filter((page) => !allowedContentStatuses || allowedContentStatuses.has(page.contentStatus))
        .sort((left, right) => left.order - right.order)
        .map((basePage) => {
          const page = mergeEntry(basePage, pageOverrides);
          const hidden = showAll
            ? false
            : hiddenPages.has(page.id.toLowerCase())
              || hiddenPages.has(page.slug.toLowerCase())
              || page.hidden === true;
          const disabled = showAll
            ? false
            : disabledPages.has(page.id.toLowerCase())
              || disabledPages.has(page.slug.toLowerCase())
              || page.disabled === true;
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

  menu.push(
    divider('view-context-divider'),
    link('view-back-to-framework', 'Back to RawNode Docs', docsRoot, {
      icon: 'tabler-arrow-left',
      description: 'Return to the complete RawNode framework documentation.',
    }),
    link('view-github', 'RawNode on GitHub', githubUrl, {
      icon: 'tabler-brand-github',
      description: 'Source code, issues, releases, and contribution workflow.',
    }),
  );

  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  const finalized = finalizeDocsMenu(annotated, { maxDepth: 8 });
  if (showAll && !allowedContentStatuses) assertCompleteViewMenu(finalized);
  return finalized;
}

const FOCUSED_CONTEXTS = Object.freeze({
  universal: Object.freeze({
    title: 'RawNode Universal View',
    groups: ['universal'],
    icon: 'tabler-browser-check',
  }),
  studio: Object.freeze({
    title: 'View Studio',
    groups: ['studio', 'studio-operations'],
    icon: 'tabler-tools',
  }),
  operations: Object.freeze({
    title: 'View Operations & Production',
    groups: ['studio-operations', 'production'],
    icon: 'tabler-building-factory-2',
  }),
  integrations: Object.freeze({
    title: 'RawNode View Integrations',
    groups: ['integrations'],
    icon: 'tabler-plug-connected',
  }),
  tutorials: Object.freeze({
    title: 'RawNode View Tutorials',
    groups: ['tutorials'],
    icon: 'tabler-school',
  }),
  reference: Object.freeze({
    title: 'RawNode View Reference',
    groups: ['reference'],
    icon: 'tabler-braces',
  }),
  internals: Object.freeze({
    title: 'RawNode View Internals',
    groups: ['internals'],
    icon: 'tabler-hierarchy-3',
  }),
});

function createFocusedSidebar(context, options = {}) {
  validateViewDocsCatalog();
  const key = clean(context).toLowerCase();
  const definition = FOCUSED_CONTEXTS[key];
  if (!definition) throw new Error(`Unknown RawNode View documentation context '${context}'.`);

  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const viewBase = normalizeBasePath(options.viewBase || `${docsRoot}/view`);
  const basePath = normalizeBasePath(options.basePath || `${viewBase}/${key}`);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [header(`view-${key}-header`, definition.title)];
  const focusedPages = VIEW_DOCS_PAGES.filter((page) => definition.groups.includes(page.group));

  for (const groupKey of definition.groups) {
    const groupMeta = VIEW_DOCS_GROUPS.find((entry) => entry.key === groupKey);
    const pages = focusedPages.filter((page) => page.group === groupKey);
    if (!groupMeta || !pages.length) continue;
    menu.push(group(`view-${key}-${groupMeta.id}`, groupMeta.label, {
      icon: groupMeta.icon,
      description: groupMeta.description,
      children: pages.map((page) => buildPageLink(link, page, viewBase)),
      matchDescendants: true,
    }));
  }

  menu.push(
    divider(`view-${key}-context-divider`),
    link(`view-${key}-back`, 'Back to RawNode View', viewBase, { icon: 'tabler-arrow-left' }),
    link(`view-${key}-framework`, 'Back to RawNode Docs', docsRoot, { icon: 'tabler-home' }),
  );

  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  const finalized = finalizeDocsMenu(annotated, { maxDepth: 8 });
  if (options.showAll === true) assertCompleteViewMenu(finalized, focusedPages);
  return finalized;
}

export function createViewUniversalSidebar(options = {}) { return createFocusedSidebar('universal', options); }
export function createViewStudioSidebar(options = {}) { return createFocusedSidebar('studio', options); }
export function createViewOperationsSidebar(options = {}) { return createFocusedSidebar('operations', options); }
export function createViewIntegrationsSidebar(options = {}) { return createFocusedSidebar('integrations', options); }
export function createViewTutorialsSidebar(options = {}) { return createFocusedSidebar('tutorials', options); }
export function createViewReferenceSidebar(options = {}) { return createFocusedSidebar('reference', options); }
export function createViewInternalsSidebar(options = {}) { return createFocusedSidebar('internals', options); }

export function getViewPage(value) { return viewDocsPage(value); }
export function getViewPagesByGroup(value) { return viewDocsPagesByGroup(value); }
export function getViewPagesByBook(value) { return viewDocsPagesByBook(value); }

export const VIEW_SIDEBAR = createViewSidebar();
export const VIEW_COMPLETE_SIDEBAR = createViewSidebar({ showAll: true, respectEnvironment: false });
export const VIEW_UNIVERSAL_SIDEBAR = createViewUniversalSidebar();
export const VIEW_STUDIO_SIDEBAR = createViewStudioSidebar();
export const VIEW_OPERATIONS_SIDEBAR = createViewOperationsSidebar();
export const VIEW_INTEGRATIONS_SIDEBAR = createViewIntegrationsSidebar();
export const VIEW_TUTORIALS_SIDEBAR = createViewTutorialsSidebar();
export const VIEW_REFERENCE_SIDEBAR = createViewReferenceSidebar();
export const VIEW_INTERNALS_SIDEBAR = createViewInternalsSidebar();

export {
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
  VIEW_DOCS_PAGES,
};

export default VIEW_SIDEBAR;
