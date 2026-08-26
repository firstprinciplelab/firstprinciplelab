'use strict';

import { safeJson } from './DocsSecurity.js';

export function createDocsPageData(runtime, entry, options = {}) {
  if (!runtime || !entry) throw new TypeError('createDocsPageData requires a docs runtime and catalog entry.');
  const navigation = runtime.navigation;
  const currentPath = options.currentPath || entry.route;
  return {
    title: `${entry.title} — RawNode`,
    description: entry.description,
    canonicalUrl: entry.canonicalUrl,
    docsVersion: entry.version,
    docsLocale: entry.locale,
    docsBase: `/docs/${entry.version}`,
    docsBasePath: `/docs/${entry.version}`,
    docsPage: entry,
    page: entry,
    currentPath,
    sidebarHtml: navigation.renderSidebar(entry.route),
    breadcrumbsHtml: navigation.renderBreadcrumbs(entry),
    previousNextHtml: navigation.renderPreviousNext(entry),
    versionOptionsHtml: navigation.renderVersionOptions(entry.version),
    localeOptionsHtml: navigation.renderLocaleOptions(entry.locale),
    editLinkHtml: navigation.renderEditLink(entry),
    docsShellBuild: runtime.config.shellBuildId,
    importMapBuildId: runtime.config.importMapBuildId,
    docsLayoutKey: runtime.config.layoutKey,
    docsTarget: runtime.config.target,
    docsLayoutTarget: runtime.config.layoutTarget,
    docsPageModules: entry.pageModules.join(','),
    docsRegions: entry.regions,
    lastUpdated: entry.lastModified || 'Development source',
    runtimeConfigJson: safeJson(createRuntimeConfig(runtime, entry)),
  };
}

export function createRuntimeConfig(runtime, entry) {
  return {
    app: {
      name: 'RawNode Documentation',
      buildId: runtime.config.shellBuildId,
      importMapBuildId: runtime.config.importMapBuildId,
    },
    vuexy: {
      activeMenuSelector: '#layout-menu .menu-link[href]',
      appTarget: runtime.config.target,
      layoutTarget: runtime.config.layoutTarget,
      progressTarget: '#rn-sdspa-progress',
      announcerTarget: '#rn-sdspa-announcer',
    },
    docs: {
      pageId: entry.id,
      version: entry.version,
      locale: entry.locale,
      path: entry.route,
      buildId: runtime.config.shellBuildId,
    },
    sdspa: {
      enabled: true,
      target: runtime.config.target,
      layoutTarget: runtime.config.layoutTarget,
      morph: false,
      preserveScroll: true,
      titleStrategy: 'server',
      navigation: {
        interceptLinks: true,
        interceptForms: true,
        sameOrigin: true,
        allowedPrefixes: ['/docs'],
        deny: ['/admin/impersonate', '/__live', '/__internal', '/api'],
      },
      lifecycle: {
        modulesRequired: true,
        mountTimeoutMs: 15_000,
        unmountTimeoutMs: 5_000,
      },
      assets: {
        waitForStyles: true,
        waitForCriticalImages: true,
        failFast: true,
        allowInlineScripts: false,
      },
      client: { autoStart: true },
    },
    live: {
      path: process.env.LIVE_WS_PATH || process.env.WS_PATH || '/ws',
      debug: process.env.LIVE_DEBUG === 'true',
      protocol: { version: 3, supportedVersions: [3, 2, 1], envelope: false },
      spa: { enabled: false },
      browser: {
        enabled: true,
        ownership: { defaultOwner: 'live' },
        diagnostics: { enabled: process.env.NODE_ENV !== 'production' },
      },
    },
  };
}

export default createDocsPageData;
