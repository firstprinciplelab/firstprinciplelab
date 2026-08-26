'use strict';

// config/docs/index.js

import frameworkDefinition from './framework.js';
import httpDefinition from './http.js';
import sdspaDefinition from './sdspa.js';
/* RAWNODE_VIEW_DOCS:DEFINITION_IMPORT_BEGIN */
import viewDefinition from './view.js';
/* RAWNODE_VIEW_DOCS:DEFINITION_IMPORT_END */
import rawmongoDefinition from './rawmongo.js';

import HOME_SIDEBAR from './menus/home.js';
import {
  SDSPA_SIDEBAR,
  SDSPA_COMPLETE_SIDEBAR,
  SDSPA_COOKBOOK_SIDEBAR,
  SDSPA_TROUBLESHOOTING_SIDEBAR,
  SDSPA_API_SIDEBAR,
} from './menus/sdspa/index.js';
/* RAWNODE_VIEW_DOCS:SIDEBAR_IMPORTS_BEGIN */
import {
  VIEW_SIDEBAR,
  VIEW_COMPLETE_SIDEBAR,
  VIEW_UNIVERSAL_SIDEBAR,
  VIEW_STUDIO_SIDEBAR,
  VIEW_OPERATIONS_SIDEBAR,
  VIEW_INTEGRATIONS_SIDEBAR,
  VIEW_TUTORIALS_SIDEBAR,
  VIEW_REFERENCE_SIDEBAR,
  VIEW_INTERNALS_SIDEBAR,
} from './menus/view/index.js';
/* RAWNODE_VIEW_DOCS:SIDEBAR_IMPORTS_END */
import {
  RAWMONGO_SIDEBAR,
} from './menus/rawmongo/index.js';
import {
  RAWMONGO_MODEL_SIDEBAR,
  RAWMONGO_MODEL_COMPLETE_SIDEBAR,
} from './menus/rawmongo/model/index.js';
import {
  RAWMONGO_ADMIN_SIDEBAR,
  RAWMONGO_ADMIN_COMPLETE_SIDEBAR,
} from './menus/rawmongo/admin/index.js';
import {
  SDSPA_HANDBOOK_GROUPS,
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_GROUPS,
  SDSPA_COMPANION_PAGES,
} from './menus/sdspa/catalog.js';
/* RAWNODE_VIEW_DOCS:CATALOG_IMPORTS_BEGIN */
import {
  VIEW_DOCS_BOOKS,
  VIEW_DOCS_GROUPS,
  VIEW_DOCS_PAGES,
} from './menus/view/catalog.js';
import {
  VIEW_DOCS_ROUTE_RECORDS,
  VIEW_DOCS_CONTROLLER_MAP,
  VIEW_DOCS_SEARCH_RECORDS,
  VIEW_DOCS_SITEMAP_ENTRIES,
  VIEW_DOCS_WARM_VIEWS,
  VIEW_DOCS_SOURCE_FILES,
  VIEW_DOCS_PREV_NEXT,
  VIEW_DOCS_COVERAGE,
  VIEW_DOCS_DOCUMENTATION_MANIFEST,
} from './menus/view/projections.js';
/* RAWNODE_VIEW_DOCS:CATALOG_IMPORTS_END */
import {
  RAWMONGO_GROUPS,
  RAWMONGO_SUBMODULES,
} from './menus/rawmongo/catalog.js';
import {
  RAWMONGO_MODEL_GROUPS,
  RAWMONGO_MODEL_PAGES,
} from './menus/rawmongo/model/catalog.js';
import {
  RAWMONGO_ADMIN_GROUPS,
  RAWMONGO_ADMIN_PAGES,
} from './menus/rawmongo/admin/catalog.js';
import {
  deepFreeze,
  normalizeBasePath,
} from './menus/menu-utils.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const LEGACY_BASE_PATH = '/docs/1.x';

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;

  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envString(name, fallback) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Rebase only internal absolute documentation URLs. Doc keys such as
 * `rawmongo/admin` are intentionally left untouched.
 */
function rebaseInternalDocsPaths(value, basePath) {
  if (typeof value === 'string') {
    if (value === LEGACY_BASE_PATH) return basePath;
    if (value.startsWith(`${LEGACY_BASE_PATH}/`)) {
      return `${basePath}${value.slice(LEGACY_BASE_PATH.length)}`;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => rebaseInternalDocsPaths(entry, basePath));
  }

  if (!isPlainObject(value)) return value;

  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = rebaseInternalDocsPaths(entry, basePath);
  }
  return output;
}

function childSectionKey(parentKey, childName, child) {
  const explicit = String(child?.key || '').trim();
  if (explicit && explicit !== childName) return explicit;
  return `${parentKey}-${childName}`;
}

/**
 * RawNode View resolves only entries directly inside `docs.sections`.
 * Keep the original nested `children` metadata for compatibility, but publish
 * flattened child aliases so their more-specific match rules can win.
 */
function flattenChildSections(parent, output = {}) {
  const children = isPlainObject(parent?.children) ? parent.children : {};

  for (const [childName, child] of Object.entries(children)) {
    if (!isPlainObject(child)) continue;

    const key = childSectionKey(parent.key, childName, child);
    const normalized = {
      ...child,
      key,
      parent: parent.key,
    };

    output[key] = normalized;
    flattenChildSections(normalized, output);
  }

  return output;
}

function buildVersionNavigation(entries, version, basePath) {
  const source = Array.isArray(entries) ? entries : [];
  const output = source.map((entry) => ({
    ...entry,
    current: String(entry?.value || '').trim() === version,
    href: String(entry?.value || '').trim() === version
      ? basePath
      : entry?.href,
  }));

  if (!output.some((entry) => entry.current === true)) {
    output.unshift({
      value: version,
      label: `${version} Current`,
      href: basePath,
      current: true,
    });
  }

  return output;
}

function validateDocsRegistry(registry) {
  if (!isPlainObject(registry)) {
    throw new TypeError('Documentation configuration must be a plain object.');
  }

  if (!isPlainObject(registry.sections)) {
    throw new TypeError('Documentation configuration requires sections.');
  }

  if (!registry.sections[registry.defaultSection]) {
    throw new Error(
      `Unknown default documentation section: ${registry.defaultSection}`,
    );
  }

  for (const [key, section] of Object.entries(registry.sections)) {
    if (!isPlainObject(section)) {
      throw new TypeError(`Documentation section '${key}' must be an object.`);
    }
    if (String(section.key || '') !== key) {
      throw new Error(
        `Documentation section '${key}' must expose the same key value.`,
      );
    }
    if (!Array.isArray(section.nav)) {
      throw new TypeError(`Documentation section '${key}' requires a nav array.`);
    }
  }

  return registry;
}

const version = envString('DOCS_VERSION', '1.x');
const basePath = normalizeBasePath(
  envString('DOCS_BASE_PATH', `/docs/${version}`),
);

const frameworkBase = rebaseInternalDocsPaths(
  frameworkDefinition,
  basePath,
);

const framework = {
  ...frameworkBase,
  key: 'framework',
  nav: HOME_SIDEBAR,
  menuKey: 'home',
  chrome: {
    ...(frameworkBase.chrome || {}),
    logo: {
      ...(frameworkBase.chrome?.logo || {}),
      href: basePath,
    },
    versions: buildVersionNavigation(
      frameworkDefinition.chrome?.versions,
      version,
      basePath,
    ),
  },
};

const http = {
  ...rebaseInternalDocsPaths(httpDefinition, basePath),
  key: 'http',
};

const sdspaBase = rebaseInternalDocsPaths(sdspaDefinition, basePath);
const sdspa = {
  ...sdspaBase,
  key: 'sdspa',
  nav: SDSPA_SIDEBAR,
  menuKey: 'sdspa',
  children: {
    ...(sdspaBase.children || {}),
    cookbook: {
      ...(sdspaBase.children?.cookbook || {}),
      nav: SDSPA_COOKBOOK_SIDEBAR,
      menuKey: 'sdspaCookbook',
    },
    troubleshooting: {
      ...(sdspaBase.children?.troubleshooting || {}),
      nav: SDSPA_TROUBLESHOOTING_SIDEBAR,
      menuKey: 'sdspaTroubleshooting',
    },
    api: {
      ...(sdspaBase.children?.api || {}),
      nav: SDSPA_API_SIDEBAR,
      menuKey: 'sdspaApi',
    },
  },
};

/* RAWNODE_VIEW_DOCS:CONTEXT_BEGIN */
const viewBase = rebaseInternalDocsPaths(viewDefinition, basePath);
const view = {
  ...viewBase,
  key: 'view',
  nav: VIEW_SIDEBAR,
  menuKey: 'view',
  children: {
    ...(viewBase.children || {}),
    universal: {
      ...(viewBase.children?.universal || {}),
      nav: VIEW_UNIVERSAL_SIDEBAR,
      menuKey: 'viewUniversal',
    },
    studio: {
      ...(viewBase.children?.studio || {}),
      nav: VIEW_STUDIO_SIDEBAR,
      menuKey: 'viewStudio',
    },
    operations: {
      ...(viewBase.children?.operations || {}),
      nav: VIEW_OPERATIONS_SIDEBAR,
      menuKey: 'viewOperations',
    },
    integrations: {
      ...(viewBase.children?.integrations || {}),
      nav: VIEW_INTEGRATIONS_SIDEBAR,
      menuKey: 'viewIntegrations',
    },
    tutorials: {
      ...(viewBase.children?.tutorials || {}),
      nav: VIEW_TUTORIALS_SIDEBAR,
      menuKey: 'viewTutorials',
    },
    reference: {
      ...(viewBase.children?.reference || {}),
      nav: VIEW_REFERENCE_SIDEBAR,
      menuKey: 'viewReference',
    },
    internals: {
      ...(viewBase.children?.internals || {}),
      nav: VIEW_INTERNALS_SIDEBAR,
      menuKey: 'viewInternals',
    },
  },
};


/* RAWNODE_VIEW_DOCS:CONTEXT_END */
const rawmongoBase = rebaseInternalDocsPaths(rawmongoDefinition, basePath);
const rawmongo = {
  ...rawmongoBase,
  key: 'rawmongo',
  nav: RAWMONGO_SIDEBAR,
  menuKey: 'rawmongo',
  children: {
    ...(rawmongoBase.children || {}),
    model: {
      ...(rawmongoBase.children?.model || {}),
      nav: RAWMONGO_MODEL_SIDEBAR,
      menuKey: 'rawmongoModel',
    },
    admin: {
      ...(rawmongoBase.children?.admin || {}),
      nav: RAWMONGO_ADMIN_SIDEBAR,
      menuKey: 'rawmongoAdmin',
    },
  },
};

const sections = {
  framework,
  http,
  ...flattenChildSections(http),
  sdspa,
  ...flattenChildSections(sdspa),
/* RAWNODE_VIEW_DOCS:SECTIONS_BEGIN */
  view,
  ...flattenChildSections(view),
/* RAWNODE_VIEW_DOCS:SECTIONS_END */
  rawmongo,
  ...flattenChildSections(rawmongo),
};

const docs = validateDocsRegistry({
  schemaVersion: 1,
  enabled: envBool('DOCS_ENABLED', true),
  version,
  basePath,
  defaultSection: envString('DOCS_DEFAULT_SECTION', 'framework'),
  defaultLayout: envString('DOCS_DEFAULT_LAYOUT', 'layouts/docs'),

  defaults: {
    sidebar: {
      logo: 'components/partials/logo',
      meta: 'components/partials/meta',
      nav: 'components/docs/sidebar/shared/nav-tree',
      footer: 'components/partials/footer',
    },
  },

  menus: {
    home: HOME_SIDEBAR,
    framework: HOME_SIDEBAR,
    sdspa: SDSPA_SIDEBAR,
    sdspaComplete: SDSPA_COMPLETE_SIDEBAR,
    sdspaCookbook: SDSPA_COOKBOOK_SIDEBAR,
    sdspaTroubleshooting: SDSPA_TROUBLESHOOTING_SIDEBAR,
    sdspaApi: SDSPA_API_SIDEBAR,
/* RAWNODE_VIEW_DOCS:MENUS_BEGIN */
    view: VIEW_SIDEBAR,
    viewComplete: VIEW_COMPLETE_SIDEBAR,
    viewUniversal: VIEW_UNIVERSAL_SIDEBAR,
    viewStudio: VIEW_STUDIO_SIDEBAR,
    viewOperations: VIEW_OPERATIONS_SIDEBAR,
    viewIntegrations: VIEW_INTEGRATIONS_SIDEBAR,
    viewTutorials: VIEW_TUTORIALS_SIDEBAR,
    viewReference: VIEW_REFERENCE_SIDEBAR,
    viewInternals: VIEW_INTERNALS_SIDEBAR,
/* RAWNODE_VIEW_DOCS:MENUS_END */
    rawmongo: RAWMONGO_SIDEBAR,
    rawmongoModel: RAWMONGO_MODEL_SIDEBAR,
    rawmongoModelComplete: RAWMONGO_MODEL_COMPLETE_SIDEBAR,
    rawmongoAdmin: RAWMONGO_ADMIN_SIDEBAR,
    rawmongoAdminComplete: RAWMONGO_ADMIN_COMPLETE_SIDEBAR,
  },

  catalogs: {
    sdspa: {
      groups: SDSPA_HANDBOOK_GROUPS,
      pages: SDSPA_HANDBOOK_PAGES,
      companions: {
        groups: SDSPA_COMPANION_GROUPS,
        pages: SDSPA_COMPANION_PAGES,
      },
    },
/* RAWNODE_VIEW_DOCS:CATALOG_BEGIN */
    view: {
      books: VIEW_DOCS_BOOKS,
      groups: VIEW_DOCS_GROUPS,
      pages: VIEW_DOCS_PAGES,
      routes: VIEW_DOCS_ROUTE_RECORDS,
      controllers: VIEW_DOCS_CONTROLLER_MAP,
      search: VIEW_DOCS_SEARCH_RECORDS,
      sitemap: VIEW_DOCS_SITEMAP_ENTRIES,
      warm: VIEW_DOCS_WARM_VIEWS,
      sources: VIEW_DOCS_SOURCE_FILES,
      prevNext: VIEW_DOCS_PREV_NEXT,
      coverage: VIEW_DOCS_COVERAGE,
      manifest: VIEW_DOCS_DOCUMENTATION_MANIFEST,
    },

/* RAWNODE_VIEW_DOCS:CATALOG_END */
    rawmongo: {
      groups: RAWMONGO_GROUPS,
      modules: RAWMONGO_SUBMODULES,
      model: {
        groups: RAWMONGO_MODEL_GROUPS,
        pages: RAWMONGO_MODEL_PAGES,
      },
      admin: {
        groups: RAWMONGO_ADMIN_GROUPS,
        pages: RAWMONGO_ADMIN_PAGES,
      },
    },
  },

  sectionOrder: [
    'framework',
    'http',
    'http-routing',
    'sdspa',
    'sdspa-cookbook',
    'sdspa-troubleshooting',
    'sdspa-api',
/* RAWNODE_VIEW_DOCS:SECTION_ORDER_BEGIN */
    'view',
    'view-universal',
    'view-studio',
    'view-operations',
    'view-integrations',
    'view-tutorials',
    'view-reference',
    'view-internals',
/* RAWNODE_VIEW_DOCS:SECTION_ORDER_END */
    'rawmongo',
    'rawmongo-model',
    'rawmongo-admin',
  ],

  sections,
});

export default deepFreeze(docs);
