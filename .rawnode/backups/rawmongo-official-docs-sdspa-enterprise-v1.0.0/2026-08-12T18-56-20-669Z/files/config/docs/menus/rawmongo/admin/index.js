
'use strict';
// config/docs/menus/rawmongo/admin/index.js
import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../../menu-utils.js';

import {
  RAWMONGO_ADMIN_GROUPS,
  RAWMONGO_ADMIN_PAGES,
  rawMongoAdminPage,
  validateRawMongoAdminCatalog,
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

function collectIds(items, output = new Set()) {
  for (const item of items || []) {
    if (item?.id) output.add(String(item.id));
    if (Array.isArray(item?.children)) collectIds(item.children, output);
  }
  return output;
}

function assertCompleteAdminMenu(items, { includeLanding }) {
  const ids = collectIds(items);
  const expected = RAWMONGO_ADMIN_PAGES.filter(
    (page) => includeLanding || page.slug !== 'landing',
  );

  const missing = expected
    .filter((page) => !ids.has(page.id))
    .map((page) => page.slug);

  if (missing.length > 0) {
    const error = new Error(
      `RawMongo Admin sidebar is incomplete. Missing: ${missing.join(', ')}`,
    );
    error.code = 'RAWMONGO_ADMIN_SIDEBAR_INCOMPLETE';
    error.details = { missing };
    throw error;
  }
}

/**
 * Build the focused RawMongo Admin documentation sidebar.
 *
 * `showAll: true` is intended for the canonical Admin documentation context.
 * It guarantees that every catalogued Admin page is visible and enabled,
 * including the optional landing alias, regardless of environment flags.
 *
 * @param {object} [options]
 * @param {string} [options.version='1.x']
 * @param {string} [options.docsRoot='/docs/<version>']
 * @param {string} [options.rawMongoBase='/docs/<version>/rawmongo']
 * @param {string} [options.basePath='/docs/<version>/rawmongo/admin']
 * @param {string} [options.apiUrl]
 * @param {string} [options.githubUrl]
 * @param {boolean} [options.showAll=false]
 * @param {boolean} [options.respectEnvironment=true]
 * @param {boolean} [options.showLanding=false]
 * @param {string[]|string} [options.hiddenPages]
 * @param {string[]|string} [options.disabledPages]
 * @param {Record<string, object>} [options.pageOverrides]
 * @returns {ReadonlyArray<object>}
 */
export function createRawMongoAdminSidebar(options = {}) {
  validateRawMongoAdminCatalog();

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
    options.basePath || `${rawMongoBase}/admin`,
  );

  const apiUrl = clean(
    options.apiUrl ||
      process.env.DOCS_RAWMONGO_ADMIN_API_URL ||
      `${docsRoot}/api/rawmongo/admin`,
  );

  const githubUrl = clean(
    options.githubUrl ||
      process.env.DOCS_RAWMONGO_GITHUB_URL ||
      'https://github.com/rawnode',
  );

  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;

  const showLanding = showAll
    ? true
    : options.showLanding ?? (
      respectEnvironment
        ? envBool('DOCS_RAWMONGO_ADMIN_SHOW_LANDING', false)
        : false
    );

  const hiddenPages = showAll
    ? new Set()
    : stringSet(
      options.hiddenPages ?? (
        respectEnvironment
          ? process.env.DOCS_RAWMONGO_ADMIN_HIDDEN_PAGES
          : []
      ),
    );

  const disabledPages = showAll
    ? new Set()
    : stringSet(
      options.disabledPages ?? (
        respectEnvironment
          ? process.env.DOCS_RAWMONGO_ADMIN_DISABLED_PAGES
          : []
      ),
    );

  const pageOverrides = options.pageOverrides || Object.create(null);
  const { header, divider, link } = createDocsMenuBuilder({ basePath });
  const menu = [];

  for (const group of RAWMONGO_ADMIN_GROUPS) {
    const pages = RAWMONGO_ADMIN_PAGES.filter(
      (page) => page.group === group.key,
    );

    if (!pages.length) continue;

    menu.push(header(group.id, group.label));

    for (const baseEntry of pages) {
      const entry = mergeEntry(baseEntry, pageOverrides);

      const hidden = showAll
        ? false
        : hiddenPages.has(entry.slug) ||
          entry.hidden === true ||
          (entry.slug === 'landing' && !showLanding);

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
          matchDescendants: entry.slug !== 'index',
        }),
      );
    }
  }

  menu.push(
    divider('rawmongo-admin-external-divider'),

    link(
      'rawmongo-admin-back-to-rawmongo',
      'Back to RawMongo',
      rawMongoBase,
      {
        icon: 'tabler-arrow-left',
        description:
          'Return to the RawMongo primitive-module overview and submodule catalogue.',
      },
    ),

    link(
      'rawmongo-admin-api-reference',
      'Admin API Reference',
      apiUrl,
      {
        icon: 'tabler-braces',
        description:
          'Generated API signatures, methods, source contracts, and compatibility information.',
      },
    ),

    link(
      'rawmongo-admin-github',
      'RawNode on GitHub',
      githubUrl,
      {
        icon: 'tabler-brand-github',
        description:
          'Source code, issues, releases, and contribution workflow.',
      },
    ),
  );

  const finalized = finalizeDocsMenu(menu, { maxDepth: 8 });

  if (showAll) {
    assertCompleteAdminMenu(finalized, { includeLanding: true });
  }

  return finalized;
}

export function getRawMongoAdminPage(slugOrAlias) {
  return rawMongoAdminPage(slugOrAlias);
}

// Environment-aware menu for contexts that intentionally stage publication.
export const RAWMONGO_ADMIN_SIDEBAR = createRawMongoAdminSidebar();

// Canonical complete menu for /docs/<version>/rawmongo/admin and its pages.
export const RAWMONGO_ADMIN_COMPLETE_SIDEBAR =
  createRawMongoAdminSidebar({
    showAll: true,
    respectEnvironment: false,
  });

export default RAWMONGO_ADMIN_SIDEBAR;
