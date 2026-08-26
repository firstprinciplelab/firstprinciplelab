'use strict';

// config/view.js
// RawNode View production configuration. All options are additive and safe.

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

const int = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

export default {
  root: process.env.VIEW_ROOT || 'resources/views',
  compiler: process.env.RAWNODE_VIEW_COMPILER || 'ir',
  hydrate: bool('RAWNODE_VIEW_HYDRATE', false),
  watch: bool('VIEW_WATCH', process.env.NODE_ENV !== 'production'),

  cache: {
    maxItems: int('VIEW_CACHE_MAX_ITEMS', 5000),
    stdTTL: 0,
    useBuffer: false,
  },

  manifest: {
    enabled: bool('VIEW_MANIFEST', process.env.NODE_ENV === 'production'),
    path: process.env.VIEW_MANIFEST_PATH || 'storage/framework/views/manifest.json',
    outDir: process.env.VIEW_CACHE_PATH || 'storage/framework/views',
  },

  security: {
    allowedProtocols: ['http:', 'https:', 'mailto:', 'tel:'],
    allowRelativeUrls: true,
    allowFragments: true,
    requireTrustedHtmlForRaw: process.env.NODE_ENV === 'production',
    markdownHtmlPolicy: 'escape',
  },

  observability: {
    enabled: process.env.VIEW_OBSERVABILITY !== 'false',
    slowMs: int('VIEW_SLOW_MS', 50),
    historyLimit: int('VIEW_HISTORY_LIMIT', 256),
    prefix: process.env.VIEW_METRICS_PREFIX || 'rawnode_view',
  },

  namespaces: {
    // admin: 'resources/views/admin',
    // mail: 'resources/views/mail',
  },

  themes: {
    // dark: 'resources/themes/dark/views',
  },

  tenants: {
    // acme: 'tenants/acme/views',
  },

  markdown: {
    extensions: ['admonitions', 'taskLists', 'codeTabs'],
  },
};
