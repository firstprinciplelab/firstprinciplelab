'use strict';

// config/docs/menus/rawmongo/model/index.js

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../../menu-utils.js';

import {
  RAWMONGO_MODEL_GROUPS,
  RAWMONGO_MODEL_PAGES,
  rawMongoModelPage,
  validateRawMongoModelCatalog,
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
    const url = new URL(
      String(value || '/'),
      'http://rawnode.local',
    );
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

function assertCompleteModelMenu(items) {
  const ids = collectIds(items);
  const missing = RAWMONGO_MODEL_PAGES
    .filter((page) => !ids.has(page.id))
    .map((page) => page.slug);

  if (missing.length > 0) {
    const error = new Error(
      `RawMongo Model sidebar is incomplete. Missing: ${missing.join(', ')}`,
    );
    error.code = 'RAWMONGO_MODEL_SIDEBAR_INCOMPLETE';
    error.details = { missing };
    throw error;
  }
}

/**
 * Build the dedicated RawMongo Model documentation sidebar.
 *
 * @param {object} [options]
 * @param {string} [options.version='1.x']
 * @param {string} [options.docsRoot='/docs/<version>']
 * @param {string} [options.rawMongoBase='/docs/<version>/rawmongo']
 * @param {string} [options.basePath='/docs/<version>/rawmongo/model']
 * @param {string} [options.currentPath]
 * @param {string} [options.apiUrl]
 * @param {string} [options.githubUrl]
 * @param {boolean} [options.showAll=false]
 * @param {boolean} [options.respectEnvironment=true]
 * @param {string[]|string} [options.hiddenPages]
 * @param {string[]|string} [options.disabledPages]
 * @param {Record<string, object>} [options.pageOverrides]
 * @returns {ReadonlyArray<object>}
 */
export function createRawMongoModelSidebar(options = {}) {
  validateRawMongoModelCatalog();

  const version = clean(
    options.version || process.env.DOCS_VERSION || '1.x',
  ) || '1.x';

  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );

  const rawMongoBase = normalizeBasePath(
    options.rawMongoBase || `${docsRoot}/rawmongo`,
  );

  const basePath = normalizeBasePath(
    options.basePath || `${rawMongoBase}/model`,
  );

  const apiUrl = clean(
    options.apiUrl
      || process.env.DOCS_RAWMONGO_MODEL_API_URL
      || `${docsRoot}/api/rawmongo/model`,
  );

  const githubUrl = clean(
    options.githubUrl
      || process.env.DOCS_RAWMONGO_GITHUB_URL
      || 'https://github.com/rawnode',
  );

  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;

  const hiddenPages = showAll
    ? new Set()
    : stringSet(
        options.hiddenPages ?? (
          respectEnvironment
            ? process.env.DOCS_RAWMONGO_MODEL_HIDDEN_PAGES
            : []
        ),
      );

  const disabledPages = showAll
    ? new Set()
    : stringSet(
        options.disabledPages ?? (
          respectEnvironment
            ? process.env.DOCS_RAWMONGO_MODEL_DISABLED_PAGES
            : []
        ),
      );

  const showDeepDive = showAll
    ? true
    : options.showDeepDive ?? (
      respectEnvironment
        ? envBool('DOCS_RAWMONGO_MODEL_SHOW_DEEP_DIVE', true)
        : true
    );

  const pageOverrides = options.pageOverrides || Object.create(null);
  const { header, divider, link } = createDocsMenuBuilder({ basePath });
  const menu = [];

  for (const group of RAWMONGO_MODEL_GROUPS) {
    if (group.key === 'deep-dive' && !showDeepDive) continue;

    const pages = RAWMONGO_MODEL_PAGES.filter(
      (page) => page.group === group.key,
    );

    if (!pages.length) continue;
    menu.push(header(group.id, group.label));

    for (const baseEntry of pages) {
      const entry = mergeEntry(baseEntry, pageOverrides);
      const hidden = showAll
        ? false
        : hiddenPages.has(entry.slug) || entry.hidden === true;
      const disabled = showAll
        ? false
        : disabledPages.has(entry.slug) || entry.disabled === true;
      const targetPath = entry.path === '' ? basePath : entry.path;

      menu.push(
        link(entry.id, entry.label, targetPath, {
          icon: entry.icon,
          description: entry.description,
          badge: entry.badge,
          badgeTone: entry.badgeTone,
          keywords: entry.keywords,
          hidden,
          disabled,
          matchDescendants: false,
        }),
      );
    }
  }

  menu.push(
    divider('rawmongo-model-context-divider'),

    link(
      'rawmongo-model-back-to-rawmongo',
      'Back to RawMongo',
      rawMongoBase,
      {
        icon: 'tabler-arrow-left',
        description:
          'Return to the RawMongo overview and complete submodule catalogue.',
      },
    ),

    link(
      'rawmongo-model-open-collection',
      'RawMongo Collection',
      `${rawMongoBase}/collection`,
      {
        icon: 'tabler-folders',
        description:
          'Open the dedicated Collection documentation context.',
      },
    ),

    link(
      'rawmongo-model-open-mongo',
      'RawMongo Mongo',
      `${rawMongoBase}/mongo`,
      {
        icon: 'tabler-database-cog',
        description:
          'Open the dedicated Mongo documentation context.',
      },
    ),

    link(
      'rawmongo-model-api-reference',
      'Model API Reference',
      apiUrl,
      {
        icon: 'tabler-braces',
        description:
          'Generated signatures, methods, source contracts, and compatibility details.',
      },
    ),

    link(
      'rawmongo-model-github',
      'RawNode on GitHub',
      githubUrl,
      {
        icon: 'tabler-brand-github',
        description:
          'Source code, issues, releases, and contribution workflow.',
      },
    ),
  );

  const annotated = options.currentPath
    ? annotateCurrent(menu, options.currentPath)
    : menu;

  const finalized = finalizeDocsMenu(annotated, { maxDepth: 8 });

  if (showAll) assertCompleteModelMenu(finalized);
  return finalized;
}

export function getRawMongoModelPage(slugOrAlias) {
  return rawMongoModelPage(slugOrAlias);
}

export const RAWMONGO_MODEL_SIDEBAR = createRawMongoModelSidebar();

export const RAWMONGO_MODEL_COMPLETE_SIDEBAR =
  createRawMongoModelSidebar({
    showAll: true,
    respectEnvironment: false,
  });

export default RAWMONGO_MODEL_SIDEBAR;
