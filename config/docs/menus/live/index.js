'use strict';

// config/docs/menus/live/index.js

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../menu-utils.js';

import {
  LIVE_DOCS_BOOKS,
  LIVE_DOCS_GROUPS,
  LIVE_DOCS_PAGES,
  liveDocsPage,
  liveDocsPagesByBook,
  liveDocsPagesByGroup,
  validateLiveDocsCatalog,
} from './catalog.js';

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

function assertCompleteLiveMenu(items, pages = LIVE_DOCS_PAGES) {
  const found = collectPageIds(items);
  const missing = pages.filter((page) => !found.has(page.id)).map((page) => page.slug);
  if (missing.length) {
    const error = new Error(`RawNode Live sidebar is incomplete. Missing: ${missing.join(', ')}`);
    error.code = 'LIVE_DOCS_SIDEBAR_INCOMPLETE';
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
    completion: page.completion,
  };
}

function publicationFilter(options = {}, showAll = false, respectEnvironment = true) {
  if (showAll) return null;
  const configured = options.contentStatuses ?? (
    respectEnvironment ? process.env.DOCS_LIVE_CONTENT_STATUSES : null
  );
  if (configured == null || configured === '') return null;
  return stringSet(configured);
}

/** Build the complete 150-page RawNode Live documentation sidebar. */
export function createLiveSidebar(options = {}) {
  validateLiveDocsCatalog();

  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const basePath = normalizeBasePath(options.basePath || `${docsRoot}/live`);
  const githubUrl = clean(
    options.githubUrl || process.env.DOCS_LIVE_GITHUB_URL || 'https://github.com/rawnode',
  );
  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;
  const hiddenPages = showAll
    ? new Set()
    : stringSet(options.hiddenPages ?? (respectEnvironment ? process.env.DOCS_LIVE_HIDDEN_PAGES : []));
  const disabledPages = showAll
    ? new Set()
    : stringSet(options.disabledPages ?? (respectEnvironment ? process.env.DOCS_LIVE_DISABLED_PAGES : []));
  const allowedContentStatuses = publicationFilter(options, showAll, respectEnvironment);
  const pageOverrides = options.pageOverrides || Object.create(null);
  const groupOverrides = options.groupOverrides || Object.create(null);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [];

  for (const book of LIVE_DOCS_BOOKS) {
    const bookGroups = LIVE_DOCS_GROUPS
      .filter((entry) => entry.book === book.key)
      .sort((left, right) => left.order - right.order);
    const renderedGroups = [];

    for (const baseGroup of bookGroups) {
      const groupMeta = { ...baseGroup, ...(groupOverrides[baseGroup.key] || {}) };
      const children = LIVE_DOCS_PAGES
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
    divider('live-context-divider'),
    link('live-back-to-framework', 'Back to RawNode Docs', docsRoot, {
      icon: 'tabler-arrow-left',
      description: 'Return to the complete RawNode framework documentation.',
    }),
    link('live-github', 'RawNode on GitHub', githubUrl, {
      icon: 'tabler-brand-github',
      description: 'Source code, issues, releases, and contribution workflow.',
    }),
  );

  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  const finalized = finalizeDocsMenu(annotated, { maxDepth: 8 });
  if (showAll && !allowedContentStatuses) assertCompleteLiveMenu(finalized);
  return finalized;
}

const FOCUSED_CONTEXTS = Object.freeze({
  browser: Object.freeze({
    title: 'RawNode Live Browser Platform',
    groups: ['browser-runtime', 'browser-advanced', 'reactive-foundations', 'reactive-patterns'],
    icon: 'tabler-browser-check',
  }),
  pages: Object.freeze({
    title: 'RawNode Live Pages & SDSPA',
    groups: ['view-foundations', 'markdown-rendering', 'full-page-live', 'sdspa-integration'],
    icon: 'tabler-app-window',
  }),
  realtime: Object.freeze({
    title: 'RawNode Live Realtime Runtime',
    groups: ['protocol-foundations', 'delivery-runtime', 'state-realtime', 'clustering'],
    icon: 'tabler-network',
  }),
  enterprise: Object.freeze({
    title: 'RawNode Live Security & Enterprise',
    groups: ['security-foundations', 'enterprise-integration'],
    icon: 'tabler-shield-lock',
  }),
  studio: Object.freeze({
    title: 'RawNode Live Studio',
    groups: ['studio-authoring', 'studio-governance'],
    icon: 'tabler-tools',
  }),
  operations: Object.freeze({
    title: 'RawNode Live Operations',
    groups: ['operations-foundations', 'reliability-deployment'],
    icon: 'tabler-building-factory-2',
  }),
  tutorials: Object.freeze({
    title: 'RawNode Live Tutorials & Cookbook',
    groups: ['essential-tutorials', 'enterprise-tutorials'],
    icon: 'tabler-school',
  }),
  reference: Object.freeze({
    title: 'RawNode Live Reference',
    groups: ['reference'],
    icon: 'tabler-braces',
  }),
  internals: Object.freeze({
    title: 'RawNode Live Internals',
    groups: ['internals'],
    icon: 'tabler-code-dots',
  }),
});

function createFocusedSidebar(context, options = {}) {
  validateLiveDocsCatalog();
  const key = clean(context).toLowerCase();
  const definition = FOCUSED_CONTEXTS[key];
  if (!definition) throw new Error(`Unknown RawNode Live documentation context '${context}'.`);

  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const liveBase = normalizeBasePath(options.liveBase || `${docsRoot}/live`);
  const basePath = normalizeBasePath(options.basePath || `${liveBase}/${key}`);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [header(`live-${key}-header`, definition.title)];
  const focusedPages = LIVE_DOCS_PAGES.filter((page) => definition.groups.includes(page.group));

  for (const groupKey of definition.groups) {
    const groupMeta = LIVE_DOCS_GROUPS.find((entry) => entry.key === groupKey);
    const pages = focusedPages.filter((page) => page.group === groupKey);
    if (!groupMeta || !pages.length) continue;
    menu.push(group(`live-${key}-${groupMeta.id}`, groupMeta.label, {
      icon: groupMeta.icon,
      description: groupMeta.description,
      children: pages.map((page) => buildPageLink(link, page, liveBase)),
      matchDescendants: true,
    }));
  }

  menu.push(
    divider(`live-${key}-context-divider`),
    link(`live-${key}-back`, 'Back to RawNode Live', liveBase, { icon: 'tabler-arrow-left' }),
    link(`live-${key}-framework`, 'Back to RawNode Docs', docsRoot, { icon: 'tabler-home' }),
  );

  const annotated = options.currentPath ? annotateCurrent(menu, options.currentPath) : menu;
  const finalized = finalizeDocsMenu(annotated, { maxDepth: 8 });
  if (options.showAll === true) assertCompleteLiveMenu(finalized, focusedPages);
  return finalized;
}

export function createLiveBrowserSidebar(options = {}) { return createFocusedSidebar('browser', options); }
export function createLivePagesSidebar(options = {}) { return createFocusedSidebar('pages', options); }
export function createLiveRealtimeSidebar(options = {}) { return createFocusedSidebar('realtime', options); }
export function createLiveEnterpriseSidebar(options = {}) { return createFocusedSidebar('enterprise', options); }
export function createLiveStudioSidebar(options = {}) { return createFocusedSidebar('studio', options); }
export function createLiveOperationsSidebar(options = {}) { return createFocusedSidebar('operations', options); }
export function createLiveTutorialsSidebar(options = {}) { return createFocusedSidebar('tutorials', options); }
export function createLiveReferenceSidebar(options = {}) { return createFocusedSidebar('reference', options); }
export function createLiveInternalsSidebar(options = {}) { return createFocusedSidebar('internals', options); }

export function getLivePage(value) { return liveDocsPage(value); }
export function getLivePagesByGroup(value) { return liveDocsPagesByGroup(value); }
export function getLivePagesByBook(value) { return liveDocsPagesByBook(value); }

export const LIVE_SIDEBAR = createLiveSidebar();
export const LIVE_COMPLETE_SIDEBAR = createLiveSidebar({ showAll: true, respectEnvironment: false });
export const LIVE_BROWSER_SIDEBAR = createLiveBrowserSidebar();
export const LIVE_PAGES_SIDEBAR = createLivePagesSidebar();
export const LIVE_REALTIME_SIDEBAR = createLiveRealtimeSidebar();
export const LIVE_ENTERPRISE_SIDEBAR = createLiveEnterpriseSidebar();
export const LIVE_STUDIO_SIDEBAR = createLiveStudioSidebar();
export const LIVE_OPERATIONS_SIDEBAR = createLiveOperationsSidebar();
export const LIVE_TUTORIALS_SIDEBAR = createLiveTutorialsSidebar();
export const LIVE_REFERENCE_SIDEBAR = createLiveReferenceSidebar();
export const LIVE_INTERNALS_SIDEBAR = createLiveInternalsSidebar();

export {
  LIVE_DOCS_BOOKS,
  LIVE_DOCS_GROUPS,
  LIVE_DOCS_PAGES,
};

export default LIVE_SIDEBAR;
