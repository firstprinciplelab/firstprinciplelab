'use strict';

// config/docs/menus/rawmongo/layouts.js

import { deepFreeze } from '../menu-utils.js';

function clean(value) { return String(value ?? '').trim(); }
function env(name, fallback) {
  const value = process.env[name];
  return value == null || value === '' ? fallback : String(value).trim();
}
function bool(name, fallback = false) {
  const value = clean(process.env[name]).toLowerCase();
  if (!value) return fallback;
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(value)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(value)) return false;
  return fallback;
}

const DOCUMENTATION_PAGE_MODULE =
  '/assets/js/sdspa/app/modules/documentation-page.js';
const OPERATIONS_DASHBOARD_MODULE =
  '/assets/js/sdspa/app/modules/operations-dashboard.js';

/*
 * The complete RawMongo navigation is a persistent layout-shell concern.
 * It must not be declared as an SDSPA synchronized region: materializing
 * #layout-menu would place the rendered 829-page menu inside every page
 * manifest and exceed the bounded protocol envelope.
 */
const BASE = deepFreeze({
  layout: env('DOCS_RAWMONGO_LAYOUT', env('DOCS_DEFAULT_LAYOUT', 'layouts/docs')),
  target: env('DOCS_RAWMONGO_TARGET', '#app'),
  layoutTarget: env('DOCS_RAWMONGO_LAYOUT_TARGET', '#rn-docs-layout'),
  layoutKey: env('DOCS_RAWMONGO_LAYOUT_KEY', 'rawnode.docs.rawmongo.enterprise'),
  layoutVersion: env('DOCS_RAWMONGO_LAYOUT_VERSION', '2'),
  shellBuildId: env('DOCS_SHELL_BUILD', 'rawnode-docs-vuexy-1.0.0'),
  importMapBuildId: env('APP_BUILD_ID', env('ASSET_VERSION', 'rawnode-importmap-development')),
  regions: deepFreeze([]),
  pageModules: deepFreeze([DOCUMENTATION_PAGE_MODULE]),
  morph: bool('DOCS_RAWMONGO_MORPH', false),
  preserveScroll: bool('DOCS_RAWMONGO_PRESERVE_SCROLL', true),
  titleStrategy: 'server',
});

function profile(key, overrides = {}) {
  return deepFreeze({
    ...BASE,
    ...overrides,

    // All RawMongo books share one persistent shell. Profile-specific keys
    // would force a document-shell transition when moving between books.
    layoutKey: overrides.layoutKey || BASE.layoutKey,
    regions: deepFreeze([...(overrides.regions ?? BASE.regions)]),
    pageModules: deepFreeze([...(overrides.pageModules ?? BASE.pageModules)]),
  });
}

export const RAWMONGO_DOCS_LAYOUTS = deepFreeze({
  default: profile('default'),
  start: profile('start'),
  learn: profile('learn'),
  driver: profile('driver'),
  reliability: profile('reliability'),
  orm: profile('orm'),
  enterprise: profile('enterprise'),
  schema: profile('schema'),
  studio: profile('studio', {
    pageModules: [
      DOCUMENTATION_PAGE_MODULE,
      OPERATIONS_DASHBOARD_MODULE,
    ],
  }),
  integrations: profile('integrations'),
  production: profile('production', {
    pageModules: [
      DOCUMENTATION_PAGE_MODULE,
      OPERATIONS_DASHBOARD_MODULE,
    ],
  }),
  cookbook: profile('cookbook'),
  applications: profile('applications'),
  internals: profile('internals'),
  reference: profile('reference'),
});

export function rawMongoDocsLayout(key = 'default') {
  const normalized = clean(key).toLowerCase();
  return RAWMONGO_DOCS_LAYOUTS[normalized] || RAWMONGO_DOCS_LAYOUTS.default;
}

export default RAWMONGO_DOCS_LAYOUTS;
