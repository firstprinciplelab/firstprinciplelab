
'use strict';

// config/docs/menus/rawmongo/index.js

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
  normalizeBasePath,
} from '../menu-utils.js';

import {
  RAWMONGO_GROUPS,
  RAWMONGO_SUBMODULES,
  rawMongoSubmodule,
  validateRawMongoCatalog,
} from './catalog.js';

function clean(value) {
  return String(value ?? '').trim();
}

function stringSet(value) {
  if (value == null || value === '') return new Set();
  const items = Array.isArray(value) ? value : String(value).split(',');
  return new Set(items.map((entry) => clean(entry).toLowerCase()).filter(Boolean));
}

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(clean(value).toLowerCase());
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

/**
 * Build the RawMongo module-level documentation sidebar.
 *
 * This menu intentionally shows RawMongo primitives/submodules only. When a
 * reader enters a substantial submodule (for example Admin or Model), the docs
 * registry may switch to that submodule's own dedicated navigation context.
 *
 * @param {object} [options]
 * @param {string} [options.version='1.x']
 * @param {string} [options.basePath='/docs/<version>/rawmongo']
 * @param {string} [options.docsRoot='/docs/<version>']
 * @param {string} [options.apiUrl]
 * @param {string} [options.githubUrl]
 * @param {boolean} [options.showMainFeatures=true]
 * @param {boolean} [options.showQuickStart=true]
 * @param {boolean} [options.showArchitecture=true]
 * @param {boolean} [options.showConfiguration=true]
 * @param {boolean} [options.showReference=true]
 * @param {boolean} [options.showAll=false] Force every root guide, reference link, and canonical submodule to be visible.
 * @param {boolean} [options.respectEnvironment=true] Read DOCS_RAWMONGO_* visibility flags.
 * @param {string[]|string} [options.hiddenModules]
 * @param {string[]|string} [options.disabledModules]
 * @param {Record<string, object>} [options.moduleOverrides]
 * @returns {ReadonlyArray<object>}
 */
export function createRawMongoSidebar(options = {}) {
  validateRawMongoCatalog();

  const version = clean(options.version || process.env.DOCS_VERSION || '1.x') || '1.x';
  const docsRoot = normalizeBasePath(
    options.docsRoot || process.env.DOCS_BASE_PATH || `/docs/${version}`,
  );

  const basePath = normalizeBasePath(
    options.basePath || `${docsRoot}/rawmongo`,
  );

  const apiUrl = clean(
    options.apiUrl || process.env.DOCS_RAWMONGO_API_URL || `${docsRoot}/api/rawmongo`,
  );

  const githubUrl = clean(
    options.githubUrl || process.env.DOCS_RAWMONGO_GITHUB_URL || 'https://github.com/rawnode',
  );

  const showAll = options.showAll === true;
  const respectEnvironment = options.respectEnvironment !== false;

  const readFlag = (optionValue, envName, fallback = true) => {
    if (showAll) return true;
    if (optionValue !== undefined && optionValue !== null) return Boolean(optionValue);
    return respectEnvironment ? envBool(envName, fallback) : fallback;
  };

  const showMainFeatures = readFlag(options.showMainFeatures, 'DOCS_RAWMONGO_SHOW_MAIN_FEATURES', true);
  const showQuickStart = readFlag(options.showQuickStart, 'DOCS_RAWMONGO_SHOW_QUICK_START', true);
  const showArchitecture = readFlag(options.showArchitecture, 'DOCS_RAWMONGO_SHOW_ARCHITECTURE', true);
  const showConfiguration = readFlag(options.showConfiguration, 'DOCS_RAWMONGO_SHOW_CONFIGURATION', true);
  const showReference = readFlag(options.showReference, 'DOCS_RAWMONGO_SHOW_REFERENCE', true);

  const hiddenModules = showAll
    ? new Set()
    : stringSet(
        options.hiddenModules ??
        (respectEnvironment ? process.env.DOCS_RAWMONGO_HIDDEN_MODULES : ''),
      );

  const disabledModules = showAll
    ? new Set()
    : stringSet(
        options.disabledModules ??
        (respectEnvironment ? process.env.DOCS_RAWMONGO_DISABLED_MODULES : ''),
      );
  const moduleOverrides = options.moduleOverrides || Object.create(null);

  const { header, divider, link } = createDocsMenuBuilder({ basePath });

  const menu = [
    header('rawmongo-start', 'RawMongo'),

    link('rawmongo-overview', 'Overview', basePath, {
      icon: 'tabler-database',
      description: 'RawMongo architecture, capabilities, and module map.',
      keywords: ['rawmongo', 'overview', 'mongodb', 'database'],
      matchDescendants: false,
    }),

    link('rawmongo-main-features', 'Main Features', 'main-features', {
      icon: 'tabler-sparkles',
      description: 'A concise capability map for the complete RawMongo primitive.',
      hidden: !showMainFeatures,
    }),

    link('rawmongo-quick-start', 'Quick Start', 'quick-start', {
      icon: 'tabler-bolt',
      badge: 'Start',
      badgeTone: 'success',
      description: 'Connect, query, model, and persist your first RawMongo data.',
      hidden: !showQuickStart,
    }),

    link('rawmongo-architecture', 'Architecture', 'architecture', {
      icon: 'tabler-topology-star-3',
      description: 'Driver layers, command paths, pooling, ORM, and lifecycle.',
      hidden: !showArchitecture,
    }),

    link('rawmongo-configuration', 'Configuration', 'configuration', {
      icon: 'tabler-settings',
      description: 'Connections, pools, timeouts, logging, metrics, and defaults.',
      hidden: !showConfiguration,
    }),
  ];

  for (const group of RAWMONGO_GROUPS) {
    menu.push(header(group.id, group.label));

    for (const baseEntry of RAWMONGO_SUBMODULES.filter((item) => item.group === group.key)) {
      const entry = mergeEntry(baseEntry, moduleOverrides);
      const hidden = hiddenModules.has(entry.slug) || entry.hidden === true;
      const disabled = disabledModules.has(entry.slug) || entry.disabled === true;

      menu.push(
        link(entry.id, entry.label, entry.slug, {
          icon: entry.icon,
          description: entry.description,
          badge: entry.badge,
          badgeTone: entry.badgeTone,
          keywords: entry.keywords,
          hidden,
          disabled,
          matchDescendants: true,
        }),
      );
    }
  }

  if (showReference) {
    menu.push(
      header('rawmongo-reference', 'Reference'),

      link('rawmongo-api-reference', 'RawMongo API Reference', apiUrl, {
        icon: 'tabler-braces',
        description: 'Classes, methods, arguments, return values, and source contracts.',
        keywords: ['api', 'reference', 'classes', 'methods'],
      }),

      link('rawmongo-error-reference', 'Errors & Diagnostics', 'reference/errors', {
        icon: 'tabler-alert-triangle',
        description: 'Error codes, diagnostics, health checks, and troubleshooting.',
        keywords: ['errors', 'diagnostics', 'troubleshooting', 'health'],
      }),

      link('rawmongo-configuration-reference', 'Configuration Reference', 'reference/configuration', {
        icon: 'tabler-adjustments-horizontal',
        description: 'Complete RawMongo configuration and environment reference.',
        keywords: ['configuration', 'environment', 'settings', 'reference'],
      }),
    );
  }

  menu.push(
    divider('rawmongo-external-divider'),

    link('rawmongo-back-to-framework', 'Back to RawNode Docs', docsRoot, {
      icon: 'tabler-arrow-left',
      description: 'Return to the complete RawNode framework documentation.',
    }),

    link('rawmongo-github', 'RawNode on GitHub', githubUrl, {
      icon: 'tabler-brand-github',
      description: 'Source code, issues, releases, and contribution workflow.',
    }),
  );

  const finalized = finalizeDocsMenu(menu, { maxDepth: 8 });

  if (showAll) {
    const hrefs = new Set(
      finalized
        .map((item) => clean(item?.href))
        .filter(Boolean),
    );

    const missing = RAWMONGO_SUBMODULES
      .filter((entry) => !hrefs.has(`${basePath}/${entry.slug}`))
      .map((entry) => entry.slug);

    if (missing.length > 0) {
      const error = new Error(
        `RawMongo sidebar is missing canonical modules: ${missing.join(', ')}`,
      );
      error.code = 'RAWMONGO_SIDEBAR_INCOMPLETE';
      error.details = {
        missing,
        expected: RAWMONGO_SUBMODULES.length,
      };
      throw error;
    }
  }

  return finalized;
}

/**
 * Return canonical metadata for a RawMongo submodule. Useful to build landing
 * cards, controller maps, route registries, or documentation search records.
 */
export function getRawMongoSubmodule(slug) {
  return rawMongoSubmodule(slug);
}

export const RAWMONGO_SIDEBAR = createRawMongoSidebar();

export default RAWMONGO_SIDEBAR;
