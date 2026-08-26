'use strict';

export const SDSPA_PROTOCOL_VERSION = 3;
export const SDSPA_MIN_PROTOCOL_VERSION = 2;
export const SDSPA_SUPPORTED_VERSIONS = Object.freeze([3, 2]);
export const SDSPA_MEDIA_TYPE = 'application/vnd.rawnode.sdspa+json';
export const SDSPA_HTML_MEDIA_TYPE = 'text/vnd.rawnode.sdspa+html';

export const SDSPA_HEADERS = Object.freeze({
  ENABLED: 'X-RawNode-SDSPA',
  ACCEPTED: 'X-RawNode-SDSPA-Accepted',
  VERSION: 'X-RawNode-SDSPA-Version',
  NAVIGATION_ID: 'X-RawNode-SDSPA-Navigation',
  TARGET: 'X-RawNode-SDSPA-Target',
  LAYOUT_TARGET: 'X-RawNode-SDSPA-Layout-Target',
  LAYOUT: 'X-RawNode-SDSPA-Layout',
  LAYOUT_BUILD: 'X-RawNode-SDSPA-Layout-Build',
  IMPORT_MAP: 'X-RawNode-SDSPA-Import-Map',
  BUILD: 'X-RawNode-SDSPA-Build',
  COMPONENT: 'X-RawNode-SDSPA-Component',
  PAGE_MODULES: 'X-RawNode-SDSPA-Page-Modules',
  ASSETS: 'X-RawNode-SDSPA-Assets',
  REGIONS: 'X-RawNode-SDSPA-Regions',
  MORPH: 'X-RawNode-SDSPA-Morph',
  PRESERVE_SCROLL: 'X-RawNode-SDSPA-Preserve-Scroll',
  TITLE: 'X-RawNode-SDSPA-Title',
  TITLE_STRATEGY: 'X-RawNode-SDSPA-Title-Strategy',
  URL: 'X-RawNode-SDSPA-URL',
  TRACE: 'X-RawNode-SDSPA-Trace',
  CACHE: 'X-RawNode-SDSPA-Cache',
  RESPONSE: 'X-RawNode-SDSPA-Response',
  ERROR: 'X-RawNode-SDSPA-Error',
});

export const SDSPA_REQUEST_HEADERS = Object.freeze([
  SDSPA_HEADERS.ENABLED,
  'X-RawNode-SPA',
  'X-RawPress-SPA',
  'X-RN-SDSPA',
]);

export const SDSPA_QUERY_KEYS = Object.freeze([
  '__rawnode_sdspa',
  '__rawnode_spa',
  '__rn_sdspa',
  '__raw_spa_mode',
]);

export const SDSPA_VARY_HEADERS = Object.freeze([
  SDSPA_HEADERS.ENABLED,
  'X-RawNode-SPA',
  'X-RawPress-SPA',
  'Accept',
]);

export const SDSPA_PAYLOAD_ID = '__RAWNODE_SDSPA_PAYLOAD__';
export const SDSPA_MANIFEST_ID = '__RAWNODE_SDSPA_MANIFEST__';
export const SDSPA_INITIAL_PAGE_ID = '__RAWNODE_SDSPA_INITIAL_PAGE__';
export const SDSPA_HEAD_TEMPLATE_ID = '__RAWNODE_SDSPA_HEAD__';
export const SDSPA_LEGACY_HEAD_TEMPLATE_ID = '__RAWPRESS_SPA_HEAD__';

export const SDSPA_ASSET_TYPES = Object.freeze(new Set([
  'style', 'module', 'script', 'image', 'font', 'preload',
  'module-preload', 'preconnect', 'fetch', 'json', 'media',
]));

export const SDSPA_ASSET_SCOPES = Object.freeze(new Set([
  'application', 'core', 'shell', 'layout', 'page', 'region', 'component', 'transient', 'prefetch-only',
]));

export const SDSPA_OWNERS = Object.freeze({
  NAVIGATION: 'sdspa',
  LAYOUT: 'sdspa:layout',
  PAGE: 'sdspa:page',
  REGION: 'sdspa:region',
  HEAD: 'sdspa:head',
  REACTIVE: 'reactive',
  LIVE: 'live',
  EDITOR: 'editor',
  APPLICATION: 'application',
});

export const SDSPA_NAVIGATION_STATES = Object.freeze([
  'idle', 'intercepted', 'fetching', 'validated', 'preparing',
  'leaving', 'committing', 'activating', 'ready', 'failed', 'cancelled',
]);

export const SDSPA_EVENTS = Object.freeze({
  BEFORE: 'sdspa:navigation:before',
  STARTED: 'sdspa:navigation:started',
  FETCHED: 'sdspa:navigation:fetched',
  VALIDATED: 'sdspa:navigation:validated',
  ASSETS_PREPARED: 'sdspa:assets:prepared',
  LEAVING: 'sdspa:page:leaving',
  COMMITTED: 'sdspa:dom:committed',
  ACTIVATING: 'sdspa:page:activating',
  READY: 'sdspa:navigation:ready',
  CANCELLED: 'sdspa:navigation:cancelled',
  ERROR: 'sdspa:navigation:error',
  PREFETCHED: 'sdspa:navigation:prefetched',
});
