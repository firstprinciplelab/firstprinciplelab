'use strict';

// config/docs/menus/rawmongo/registry.js
// Additive registry fragment for documentation control planes and custom hosts.

import { deepFreeze } from '../menu-utils.js';
import {
  RAWMONGO_SIDEBAR,
  RAWMONGO_COMPLETE_SIDEBAR,
  RAWMONGO_START_SIDEBAR,
  RAWMONGO_LEARN_SIDEBAR,
  RAWMONGO_CONCEPTS_SIDEBAR,
  RAWMONGO_BSON_SIDEBAR,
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
} from './index.js';
import {
  RAWMONGO_DOCS_SCHEMA_VERSION,
  RAWMONGO_DOCS_SOURCE_REVISION,
  RAWMONGO_DOCS_BLUEPRINT_REVISION,
  RAWMONGO_DOCS_BOOKS,
  RAWMONGO_DOCS_GROUPS,
  RAWMONGO_DOCS_PAGES,
  RAWMONGO_GROUPS,
  RAWMONGO_SUBMODULES,
} from './catalog.js';
import {
  RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
  RAWMONGO_DOCS_COVERAGE,
  RAWMONGO_DOCS_COVERAGE_LEDGER,
  RAWMONGO_DOCS_ROUTE_RECORDS,
  RAWMONGO_DOCS_SEARCH_RECORDS,
  RAWMONGO_DOCS_SITEMAP_ENTRIES,
  RAWMONGO_DOCS_WARM_VIEWS,
} from './projections.js';
import { RAWMONGO_DOCS_LAYOUTS } from './layouts.js';

export const RAWMONGO_DOCS_MENUS = deepFreeze({
  rawmongo: RAWMONGO_SIDEBAR,
  rawmongoComplete: RAWMONGO_COMPLETE_SIDEBAR,
  rawmongoStart: RAWMONGO_START_SIDEBAR,
  rawmongoLearn: RAWMONGO_LEARN_SIDEBAR,
  rawmongoConcepts: RAWMONGO_CONCEPTS_SIDEBAR,
  rawmongoBson: RAWMONGO_BSON_SIDEBAR,
  rawmongoDriver: RAWMONGO_DRIVER_SIDEBAR,
  rawmongoReliability: RAWMONGO_RELIABILITY_SIDEBAR,
  rawmongoOrm: RAWMONGO_ORM_SIDEBAR,
  rawmongoEnterprise: RAWMONGO_ENTERPRISE_SIDEBAR,
  rawmongoSchema: RAWMONGO_SCHEMA_SIDEBAR,
  rawmongoStudio: RAWMONGO_STUDIO_SIDEBAR,
  rawmongoIntegrations: RAWMONGO_INTEGRATIONS_SIDEBAR,
  rawmongoProduction: RAWMONGO_PRODUCTION_SIDEBAR,
  rawmongoCookbook: RAWMONGO_COOKBOOK_SIDEBAR,
  rawmongoApplications: RAWMONGO_APPLICATIONS_SIDEBAR,
  rawmongoInternals: RAWMONGO_INTERNALS_SIDEBAR,
  rawmongoReference: RAWMONGO_REFERENCE_SIDEBAR,
});

export const RAWMONGO_DOCS_CATALOG = deepFreeze({
  schemaVersion: RAWMONGO_DOCS_SCHEMA_VERSION,
  product: 'rawnode-rawmongo',
  sourceRevision: RAWMONGO_DOCS_SOURCE_REVISION,
  blueprintRevision: RAWMONGO_DOCS_BLUEPRINT_REVISION,
  books: RAWMONGO_DOCS_BOOKS,
  groups: RAWMONGO_DOCS_GROUPS,
  pages: RAWMONGO_DOCS_PAGES,
  legacyModuleGroups: RAWMONGO_GROUPS,
  modules: RAWMONGO_SUBMODULES,
  layouts: RAWMONGO_DOCS_LAYOUTS,
  manifest: RAWMONGO_DOCS_DOCUMENTATION_MANIFEST,
  coverage: RAWMONGO_DOCS_COVERAGE,
  ledger: RAWMONGO_DOCS_COVERAGE_LEDGER,
  routes: RAWMONGO_DOCS_ROUTE_RECORDS,
  search: RAWMONGO_DOCS_SEARCH_RECORDS,
  sitemap: RAWMONGO_DOCS_SITEMAP_ENTRIES,
  warm: RAWMONGO_DOCS_WARM_VIEWS,
});

export const RAWMONGO_DOCS_REGISTRY_FRAGMENT = deepFreeze({
  schemaVersion: RAWMONGO_DOCS_SCHEMA_VERSION,
  menus: RAWMONGO_DOCS_MENUS,
  catalogs: deepFreeze({ rawmongo: RAWMONGO_DOCS_CATALOG }),
  sectionOrder: deepFreeze([
    'rawmongo',
    'rawmongo-start',
    'rawmongo-learn',
    'rawmongo-driver',
    'rawmongo-reliability',
    'rawmongo-orm',
    'rawmongo-enterprise',
    'rawmongo-schema',
    'rawmongo-studio',
    'rawmongo-integrations',
    'rawmongo-production',
    'rawmongo-cookbook',
    'rawmongo-applications',
    'rawmongo-internals',
    'rawmongo-reference',
  ]),
});

export function mergeRawMongoDocsRegistry(registry = {}) {
  const source = registry && typeof registry === 'object' ? registry : {};
  const order = [...new Set([...(source.sectionOrder || []), ...RAWMONGO_DOCS_REGISTRY_FRAGMENT.sectionOrder])];
  return {
    ...source,
    menus: { ...(source.menus || {}), ...RAWMONGO_DOCS_MENUS },
    catalogs: { ...(source.catalogs || {}), rawmongo: RAWMONGO_DOCS_CATALOG },
    sectionOrder: order,
  };
}

export default RAWMONGO_DOCS_REGISTRY_FRAGMENT;
