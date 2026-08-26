'use strict';

// config/docs.js

import docsRegistry from './docs/index.js';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return fallback.slice();
  return Array.from(new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean)));
}

const version = process.env.DOCS_DEFAULT_VERSION || '1.x';
const locale = process.env.DOCS_DEFAULT_LOCALE || 'en';
const shellBuildId = process.env.DOCS_SHELL_BUILD || 'rawnode-docs-vuexy-1.0.0';
const importMapBuildId = process.env.APP_BUILD_ID || process.env.ASSET_VERSION || 'rawnode-importmap-development';
const buildTimestamp = process.env.DOCS_BUILD_TIMESTAMP || '2026-08-03T00:00:00.000Z';

// const page = (input) => Object.freeze({
//   locale,
//   visible: true,
//   pageModules: ['docs'],
//   regions: ['#layout-menu'],
//   keywords: [],
//   aliases: [],
//   ...input,
//   version,
// });

const page = (input) => Object.freeze({
  locale,
  visible: true,
  regions: ['#layout-menu'],
  keywords: [],
  aliases: [],
  ...input,
  version,
});

const pages = Object.freeze([
  page({ id: 'docs-home', route: `/docs/${version}`, view: 'docs.index', title: 'RawNode Documentation', description: 'Primitive Node.js. Engineered Beyond.', section: 'overview', sectionTitle: 'Overview', slug: 'index', order: 0, keywords: ['rawnode', 'documentation', 'node.js'] }),
  page({ id: 'installation', route: `/docs/${version}/getting-started/installation`, view: 'docs.getting-started.installation', title: 'Installation', description: 'Install and boot a RawNode application.', section: 'getting-started', sectionTitle: 'Getting Started', slug: 'installation', order: 10, keywords: ['install', 'setup', 'node'] }),
  page({ id: 'configuration', route: `/docs/${version}/getting-started/configuration`, view: 'docs.getting-started.configuration', title: 'Configuration', description: 'Configure RawNode through zero-dependency modules and environment policy.', section: 'getting-started', sectionTitle: 'Getting Started', slug: 'configuration', order: 20, keywords: ['config', 'environment', 'dotenv'] }),
  page({ id: 'first-application', route: `/docs/${version}/getting-started/first-application`, view: 'docs.getting-started.first-application', title: 'First Application', description: 'Create routes, controllers, views, and Live components.', section: 'getting-started', sectionTitle: 'Getting Started', slug: 'first-application', order: 30, keywords: ['quick start', 'application'] }),
  page({ id: 'routing', route: `/docs/${version}/fundamentals/routing`, view: 'docs.fundamentals.routing', title: 'Routing', description: 'HTTP, WebSocket, TCP, UDP, and Unified routing.', section: 'fundamentals', sectionTitle: 'Fundamentals', slug: 'routing', order: 40, keywords: ['router', 'radix', 'http'] }),
  page({ id: 'controllers', route: `/docs/${version}/fundamentals/controllers`, view: 'docs.fundamentals.controllers', title: 'Controllers', description: 'Protocol-aware application controllers and dependency injection.', section: 'fundamentals', sectionTitle: 'Fundamentals', slug: 'controllers', order: 50, keywords: ['controller', 'ioc', 'di'] }),
  page({ id: 'views', route: `/docs/${version}/fundamentals/views`, view: 'docs.fundamentals.views', title: 'Views', description: 'RNV layouts, Markdown, components, import maps, and safe HTML.', section: 'fundamentals', sectionTitle: 'Fundamentals', slug: 'views', order: 60, keywords: ['view', 'rnv', 'markdown'] }),
  page({ id: 'live', route: `/docs/${version}/live`, view: 'docs.live.index', title: 'RawNode Live', description: 'Build server-authoritative realtime interfaces.', section: 'live', sectionTitle: 'RawNode Live', slug: 'index', order: 70, keywords: ['live', 'realtime', 'components'] }),
  page({ id: 'live-components', route: `/docs/${version}/live/components`, view: 'docs.live.components', title: 'Live Components', description: 'State, typed props, nested trees, lifecycle, and rendering.', section: 'live', sectionTitle: 'RawNode Live', slug: 'components', order: 80, keywords: ['components', 'props', 'lifecycle'] }),
  page({ id: 'live-actions', route: `/docs/${version}/live/actions`, view: 'docs.live.actions', title: 'Live Actions', description: 'Explicit actions, middleware, acknowledgements, and idempotency.', section: 'live', sectionTitle: 'RawNode Live', slug: 'actions', order: 90, keywords: ['actions', 'middleware', 'ack'] }),
  page({ id: 'live-forms', route: `/docs/${version}/live/forms`, view: 'docs.live.forms', title: 'Live Forms', description: 'Model binding, validation, errors, loading, and submission.', section: 'live', sectionTitle: 'RawNode Live', slug: 'forms', order: 100, keywords: ['forms', 'model', 'validation'] }),
  page({ id: 'live-markdown', route: `/docs/${version}/live/markdown`, view: 'docs.live.markdown', title: 'Markdown-backed Live Views', description: 'Use RawNode View Markdown as a Live component view.', section: 'live', sectionTitle: 'RawNode Live', slug: 'markdown', order: 110, keywords: ['markdown', 'view', 'docs'] }),
  page({ id: 'live-sdspa', route: `/docs/${version}/live/sdspa`, view: 'docs.live.sdspa', title: 'Live and SDSPA', description: 'Combine HTTP page navigation with realtime Live interactions.', section: 'live', sectionTitle: 'RawNode Live', slug: 'sdspa', order: 120, keywords: ['sdspa', 'navigation', 'history'] }),
  page({ id: 'live-interactive-example', route: `/docs/${version}/live/interactive-example`, view: 'docs.live.interactive-example', title: 'Interactive Live Documentation', description: 'A full-page Markdown-backed Live component running inside the docs shell.', section: 'live', sectionTitle: 'RawNode Live', slug: 'interactive-example', order: 125, keywords: ['live', 'full-page', 'interactive'] }),
  page({ id: 'live-deployment', route: `/docs/${version}/live/deployment`, view: 'docs.live.deployment', title: 'Live Deployment', description: 'Production security, Redis, clustering, metrics, and shutdown.', section: 'live', sectionTitle: 'RawNode Live', slug: 'deployment', order: 130, keywords: ['production', 'redis', 'cluster'] }),
  page({ id: 'reactive', route: `/docs/${version}/reactive`, view: 'docs.reactive.index', title: 'RawNode Reactive', description: 'Fine-grained local browser reactivity.', section: 'ecosystem', sectionTitle: 'Ecosystem', slug: 'reactive', order: 140, keywords: ['reactive', 'signals', 'browser'] }),
  page({ id: 'rawmongo', route: `/docs/${version}/rawmongo`, view: 'docs.rawmongo.index', title: 'RawMongo', description: 'Zero-dependency MongoDB wire protocol and ORM.', section: 'ecosystem', sectionTitle: 'Ecosystem', slug: 'rawmongo', order: 150, keywords: ['mongodb', 'orm', 'database'] }),
  page({ id: 'redis', route: `/docs/${version}/redis`, view: 'docs.redis.index', title: 'RawNode Redis', description: 'High-performance Redis client, pub/sub, streams, and clustering.', section: 'ecosystem', sectionTitle: 'Ecosystem', slug: 'redis', order: 160, keywords: ['redis', 'cache', 'pubsub'] }),
  page({ id: 'websocket', route: `/docs/${version}/websocket`, view: 'docs.websocket.index', title: 'RawNode WebSocket', description: 'Realtime transport, routing, acknowledgements, and backpressure.', section: 'protocols', sectionTitle: 'Protocols', slug: 'websocket', order: 170, keywords: ['websocket', 'ws', 'realtime'] }),
  page({ id: 'tcp', route: `/docs/${version}/tcp`, view: 'docs.tcp.index', title: 'RawNode TCP', description: 'Framed TCP applications with routing and enterprise policy.', section: 'protocols', sectionTitle: 'Protocols', slug: 'tcp', order: 180, keywords: ['tcp', 'socket', 'rpc'] }),
  page({ id: 'udp', route: `/docs/${version}/udp`, view: 'docs.udp.index', title: 'RawNode UDP', description: 'Datagram applications, reliability, peers, and telemetry.', section: 'protocols', sectionTitle: 'Protocols', slug: 'udp', order: 190, keywords: ['udp', 'datagram', 'telemetry'] }),
  page({ id: 'unified', route: `/docs/${version}/unified`, view: 'docs.unified.index', title: 'RawNode Unified', description: 'HTTP, WebSocket, TCP, and UDP on one coordinated endpoint.', section: 'protocols', sectionTitle: 'Protocols', slug: 'unified', order: 200, keywords: ['unified', 'multiprotocol'] }),
  page({ id: 'editor', route: `/docs/${version}/editor`, view: 'docs.editor.index', title: 'RawNode Editor', description: 'Structured editing, collaboration, revisions, and operations.', section: 'platform', sectionTitle: 'Platform', slug: 'editor', order: 210, keywords: ['editor', 'collaboration'] }),
  page({ id: 'fs', route: `/docs/${version}/fs`, view: 'docs.fs.index', title: 'RawNode FS', description: 'Virtual filesystems, storage drivers, streams, and policies.', section: 'platform', sectionTitle: 'Platform', slug: 'fs', order: 220, keywords: ['filesystem', 'storage', 'streams'] }),
  page({ id: 'security', route: `/docs/${version}/security`, view: 'docs.security.index', title: 'Security', description: 'Trust boundaries, authentication, authorization, CSP, and tenancy.', section: 'platform', sectionTitle: 'Platform', slug: 'security', order: 230, keywords: ['security', 'auth', 'csp'] }),
]);

const legacyDocsConfig = Object.freeze({
  enabled: bool('DOCS_ENABLED', true),
  root: process.env.DOCS_ROOT || 'resources/views/docs',
  manifestPath: process.env.DOCS_MANIFEST_PATH || 'storage/framework/docs/manifest.json',
  searchIndexPath: process.env.DOCS_SEARCH_INDEX_PATH || 'storage/framework/docs/search-index.json',
  manifestMode: process.env.DOCS_MANIFEST_MODE || (process.env.NODE_ENV === 'production' ? 'production' : 'development'),
  manifestIntegrity: process.env.DOCS_MANIFEST_INTEGRITY || '',
  defaultVersion: version,
  versions: csv('DOCS_VERSIONS', [version]),
  defaultLocale: locale,
  locales: csv('DOCS_LOCALES', [locale]),


  // basePath: process.env.DOCS_BASE_PATH || '/docs',
  // layout: process.env.DOCS_LAYOUT || 'layouts.live.docs',
  // target: '#app',
  // layoutTarget: '#rn-docs-layout',
  // layoutKey: process.env.DOCS_LAYOUT_KEY || 'rawnode.docs.vuexy.vertical.v1',
  // shellBuildId,
  // importMapBuildId,
  // buildTimestamp,
  // pageModules: ['docs'],
  // regions: ['#layout-menu'],

    basePath: process.env.DOCS_BASE_PATH || '/docs',
  layout: process.env.DOCS_LAYOUT || 'layouts/docs',
  target: '#app',
  layoutTarget: '#rn-docs-layout',
  layoutKey:
    process.env.DOCS_LAYOUT_KEY
    || 'rawnode.docs.vuexy.vertical',
  layoutVersion:
    process.env.DOCS_LAYOUT_VERSION
    || '1',
  shellBuildId,
  importMapBuildId,
  buildTimestamp,
  regions: ['#layout-menu'],


  morph: false,
  preserveScroll: true,
  titleStrategy: 'server',
  cache: {
    maxAge: int('DOCS_CACHE_MAX_AGE', process.env.NODE_ENV === 'production' ? 300 : 0, 0, 86400),
    staleWhileRevalidate: int('DOCS_CACHE_STALE_WHILE_REVALIDATE', 60, 0, 86400),
  },
  search: {
    maxQueryBytes: int('DOCS_SEARCH_MAX_QUERY_BYTES', 256, 8, 4096),
    maxResults: int('DOCS_SEARCH_MAX_RESULTS', 20, 1, 100),
    maxIndexEntries: int('DOCS_SEARCH_MAX_INDEX_ENTRIES', 10_000, 1, 100_000),
  },

    security: {
    sameOrigin: true,
    allowedPrefixes: ['/docs'],
    deny: ['/admin/impersonate'],
    allowRawHtml: bool('DOCS_ALLOW_RAW_HTML', false),
    cspReportOnly: bool('DOCS_CSP_REPORT_ONLY', false),
  },
  // security: {
  //   sameOrigin: true,
  //   allowedPrefixes: ['/docs'],
  //   deny: ['/admin/impersonate'],
  //   trustedPageModules: ['docs'],
  //   allowRawHtml: bool('DOCS_ALLOW_RAW_HTML', false),
  //   cspReportOnly: bool('DOCS_CSP_REPORT_ONLY', false),
  // },
  vuexy: {
    assetsRoot: process.env.DOCS_VUEXY_ASSETS_ROOT || '/assets',
    shellModule: 'docs-vuexy-shell',
  },
  pages,
});

/**
 * Canonical documentation configuration.
 *
 * config/docs.js remains the top-level Config service entrypoint, while
 * config/docs/index.js owns the section/menu registry consumed by RawNode View.
 * The legacy page catalogue and operational options remain available additively.
 */
export default Object.freeze({
  ...legacyDocsConfig,
  ...docsRegistry,

  // Compatibility aliases retained for existing documentation services.
  defaultVersion:
    docsRegistry.version
    || legacyDocsConfig.defaultVersion,

  layout:
    docsRegistry.defaultLayout
    || legacyDocsConfig.layout,

  pages: legacyDocsConfig.pages,
});
