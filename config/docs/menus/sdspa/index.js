'use strict';

// config/docs/menus/sdspa/index.js

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../menu-utils.js';

import {
  SDSPA_HANDBOOK_GROUPS,
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_GROUPS,
  SDSPA_COMPANION_PAGES,
  sdspaHandbookPage,
  sdspaCompanionPage,
  validateSdspaDocsCatalog,
} from './catalog.js';

function clean(value) {
  return String(value ?? '').trim();
}

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(
    clean(value).toLowerCase(),
  );
}

function stringSet(value) {
  if (value == null || value === '') return new Set();
  const items = Array.isArray(value) ? value : String(value).split(',');
  return new Set(
    items
      .map((entry) => clean(entry).toLowerCase())
      .filter(Boolean),
  );
}

function normalizePath(value) {
  try {
    const url = new URL(String(value || '/'), 'http://rawnode.local');
    return url.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return '/';
  }
}

function mergeEntry(entry, overrides = {}) {
  const selected = overrides?.[entry.slug];
  if (!selected || typeof selected !== 'object') return entry;

  return {
    ...entry,
    ...selected,
    keywords: Array.isArray(selected.keywords)
      ? selected.keywords
      : entry.keywords,
    aliases: Array.isArray(selected.aliases)
      ? selected.aliases
      : entry.aliases,
  };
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
      target
      && item.matchDescendants === true
      && current.startsWith(`${target}/`),
    );
    const childActive = children.some(
      (child) => child.isActive === true || child.isOpen === true,
    );

    return {
      ...item,
      children,
      isActive: item.isActive === true || exact || descendant,
      isOpen: item.isOpen === true || childActive || exact || descendant,
    };
  });
}

function collectIds(items, output = new Set()) {
  for (const item of items || []) {
    if (item?.id) output.add(String(item.id));
    if (Array.isArray(item?.children)) collectIds(item.children, output);
  }
  return output;
}

function assertCompleteHandbookMenu(items) {
  const ids = collectIds(items);
  const missing = SDSPA_HANDBOOK_PAGES
    .filter((page) => !ids.has(page.id))
    .map((page) => page.slug);

  if (missing.length > 0) {
    const error = new Error(
      `RawNode SDSPA handbook sidebar is incomplete. Missing: ${missing.join(', ')}`,
    );
    error.code = 'SDSPA_DOCS_SIDEBAR_INCOMPLETE';
    error.details = { missing };
    throw error;
  }
}

function buildPageLink(link, entry, basePath, options = {}) {
  const targetPath = entry.path === '' ? basePath : entry.path;
  return link(entry.id, entry.label, targetPath, {
    icon: entry.icon,
    description: entry.description,
    badge: entry.badge,
    badgeTone: entry.badgeTone,
    keywords: entry.keywords,
    hidden: options.hidden === true,
    disabled: options.disabled === true,
    matchDescendants: false,
  });
}

/**
 * Build the canonical 50-page RawNode SDSPA handbook sidebar.
 *
 * @param {object} [options]
 * @param {string} [options.version='1.x']
 * @param {string} [options.docsRoot='/docs/<version>']
 * @param {string} [options.basePath='/docs/<version>/sdspa']
 * @param {string} [options.currentPath]
 * @param {string} [options.apiUrl]
 * @param {string} [options.githubUrl]
 * @param {boolean} [options.showAll=false]
 * @param {boolean} [options.respectEnvironment=true]
 * @param {boolean} [options.showCompanions=true]
 * @param {string[]|string} [options.hiddenPages]
 * @param {string[]|string} [options.disabledPages]
 * @param {Record<string, object>} [options.pageOverrides]
 * @returns {ReadonlyArray<object>}
 */
export function createSdspaSidebar(options = {}) {
  validateSdspaDocsCatalog();

  const version = clean(
    options.version || process.env.DOCS_VERSION || '1.x',
  ) || '1.x';

  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );

  const basePath = normalizeBasePath(
    options.basePath || `${docsRoot}/sdspa`,
  );

  const apiUrl = clean(
    options.apiUrl
      || process.env.DOCS_SDSPA_API_URL
      || `${basePath}/api`,
  );

  const githubUrl = clean(
    options.githubUrl
      || process.env.DOCS_SDSPA_GITHUB_URL
      || 'https://github.com/rawnode',
  );

  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;
  const showCompanions = options.showCompanions ?? (
    respectEnvironment
      ? envBool('DOCS_SDSPA_SHOW_COMPANIONS', true)
      : true
  );

  const hiddenPages = showAll
    ? new Set()
    : stringSet(
        options.hiddenPages ?? (
          respectEnvironment
            ? process.env.DOCS_SDSPA_HIDDEN_PAGES
            : []
        ),
      );

  const disabledPages = showAll
    ? new Set()
    : stringSet(
        options.disabledPages ?? (
          respectEnvironment
            ? process.env.DOCS_SDSPA_DISABLED_PAGES
            : []
        ),
      );

  const pageOverrides = options.pageOverrides || Object.create(null);
  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const menu = [
    header('sdspa-handbook', 'RawNode SDSPA'),
  ];

  for (const groupDefinition of SDSPA_HANDBOOK_GROUPS) {
    const children = SDSPA_HANDBOOK_PAGES
      .filter((page) => page.group === groupDefinition.key)
      .sort((left, right) => left.order - right.order)
      .map((baseEntry) => {
        const entry = mergeEntry(baseEntry, pageOverrides);
        return buildPageLink(link, entry, basePath, {
          hidden: showAll
            ? false
            : hiddenPages.has(entry.slug) || entry.hidden === true,
          disabled: showAll
            ? false
            : disabledPages.has(entry.slug) || entry.disabled === true,
        });
      });

    if (!children.length) continue;

    menu.push(
      group(groupDefinition.id, groupDefinition.label, {
        icon: groupDefinition.icon,
        description: groupDefinition.description,
        children,
        matchDescendants: true,
      }),
    );
  }

  if (showCompanions) {
    menu.push(
      divider('sdspa-companion-divider'),
      header('sdspa-companion-header', 'More SDSPA Documentation'),
      link('sdspa-cookbook', 'Cookbook', `${basePath}/cookbook`, {
        icon: 'tabler-chef-hat',
        description: 'Complete task-oriented recipes from minimal pages to enterprise applications.',
      }),
      link('sdspa-troubleshooting', 'Troubleshooting', `${basePath}/troubleshooting`, {
        icon: 'tabler-lifebuoy',
        description: 'Diagnose configuration, navigation, asset, module, region, and deployment failures.',
      }),
      link('sdspa-api-reference', 'API Reference', apiUrl, {
        icon: 'tabler-braces',
        description: 'Server, browser, definition, descriptor, protocol, configuration, and Studio APIs.',
      }),
    );
  }

  menu.push(
    divider('sdspa-context-divider'),
    link('sdspa-back-to-framework', 'Back to RawNode Docs', docsRoot, {
      icon: 'tabler-arrow-left',
      description: 'Return to the complete RawNode framework documentation.',
    }),
    link('sdspa-github', 'RawNode on GitHub', githubUrl, {
      icon: 'tabler-brand-github',
      description: 'Source code, issues, releases, and contribution workflow.',
    }),
  );

  const annotated = options.currentPath
    ? annotateCurrent(menu, options.currentPath)
    : menu;

  const finalized = finalizeDocsMenu(annotated, { maxDepth: 8 });
  if (showAll) assertCompleteHandbookMenu(finalized);
  return finalized;
}

function createCompanionSidebar(context, options = {}) {
  validateSdspaDocsCatalog();

  const key = clean(context).toLowerCase();
  const version = clean(
    options.version || process.env.DOCS_VERSION || '1.x',
  ) || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );
  const sdspaBase = normalizeBasePath(
    options.sdspaBase || `${docsRoot}/sdspa`,
  );
  const basePath = normalizeBasePath(
    options.basePath || `${sdspaBase}/${key}`,
  );

  const pages = SDSPA_COMPANION_PAGES[key];
  const groups = SDSPA_COMPANION_GROUPS[key];
  if (!Array.isArray(pages) || !Array.isArray(groups)) {
    throw new Error(`Unknown RawNode SDSPA companion context '${context}'.`);
  }

  const { header, divider, link, group } = createDocsMenuBuilder({ basePath });
  const title = {
    cookbook: 'SDSPA Cookbook',
    troubleshooting: 'SDSPA Troubleshooting',
    api: 'SDSPA API Reference',
  }[key] || `SDSPA ${key}`;

  const menu = [header(`sdspa-${key}-header`, title)];

  for (const groupDefinition of groups) {
    const children = pages
      .filter((page) => page.group === groupDefinition.key)
      .sort((left, right) => left.order - right.order)
      .map((entry) => buildPageLink(link, entry, basePath));

    if (!children.length) continue;
    menu.push(
      group(groupDefinition.id, groupDefinition.label, {
        icon: groupDefinition.icon,
        children,
        matchDescendants: true,
      }),
    );
  }

  menu.push(
    divider(`sdspa-${key}-context-divider`),
    link(`sdspa-${key}-back`, 'Back to SDSPA Handbook', sdspaBase, {
      icon: 'tabler-arrow-left',
    }),
    link(`sdspa-${key}-framework`, 'Back to RawNode Docs', docsRoot, {
      icon: 'tabler-home',
    }),
  );

  const annotated = options.currentPath
    ? annotateCurrent(menu, options.currentPath)
    : menu;

  return finalizeDocsMenu(annotated, { maxDepth: 8 });
}

export function createSdspaCookbookSidebar(options = {}) {
  return createCompanionSidebar('cookbook', options);
}

export function createSdspaTroubleshootingSidebar(options = {}) {
  return createCompanionSidebar('troubleshooting', options);
}

export function createSdspaApiSidebar(options = {}) {
  return createCompanionSidebar('api', options);
}

export function getSdspaPage(slugOrAlias) {
  return sdspaHandbookPage(slugOrAlias);
}

export function getSdspaCompanionPage(context, slugOrAlias) {
  return sdspaCompanionPage(context, slugOrAlias);
}

export const SDSPA_SIDEBAR = createSdspaSidebar();
export const SDSPA_COMPLETE_SIDEBAR = createSdspaSidebar({
  showAll: true,
  respectEnvironment: false,
});
export const SDSPA_COOKBOOK_SIDEBAR = createSdspaCookbookSidebar();
export const SDSPA_TROUBLESHOOTING_SIDEBAR = createSdspaTroubleshootingSidebar();
export const SDSPA_API_SIDEBAR = createSdspaApiSidebar();

export {
  SDSPA_HANDBOOK_GROUPS,
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_GROUPS,
  SDSPA_COMPANION_PAGES,
};

export default SDSPA_SIDEBAR;
