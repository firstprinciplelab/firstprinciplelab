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

const BASE = deepFreeze({
  layout: env('DOCS_RAWMONGO_LAYOUT', env('DOCS_DEFAULT_LAYOUT', 'layouts/docs')),
  target: env('DOCS_RAWMONGO_TARGET', '#app'),
  layoutTarget: env('DOCS_RAWMONGO_LAYOUT_TARGET', '#rn-docs-layout'),
  layoutKey: env('DOCS_RAWMONGO_LAYOUT_KEY', 'rawnode.docs.rawmongo.enterprise'),
  layoutVersion: env('DOCS_RAWMONGO_LAYOUT_VERSION', '2'),
  shellBuildId: env('DOCS_SHELL_BUILD', 'rawnode-docs-vuexy-1.0.0'),
  importMapBuildId: env('APP_BUILD_ID', env('ASSET_VERSION', 'rawnode-importmap-development')),
  regions: deepFreeze(['#layout-menu']),
  pageModules: deepFreeze(['documentation-page']),
  morph: bool('DOCS_RAWMONGO_MORPH', false),
  preserveScroll: bool('DOCS_RAWMONGO_PRESERVE_SCROLL', true),
  titleStrategy: 'server',
});

function profile(key, overrides = {}) {
  return deepFreeze({
    ...BASE,
    ...overrides,
    layoutKey: overrides.layoutKey || `${BASE.layoutKey}.${key}`,
    regions: deepFreeze([...(overrides.regions || BASE.regions)]),
    pageModules: deepFreeze([...(overrides.pageModules || BASE.pageModules)]),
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
  studio: profile('studio', { pageModules: ['documentation-page', 'operations-dashboard'] }),
  integrations: profile('integrations'),
  production: profile('production', { pageModules: ['documentation-page', 'operations-dashboard'] }),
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
