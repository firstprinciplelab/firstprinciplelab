'use strict';
// routes/official-docs.js

import OfficialDocsController from '#controllers/Docs/OfficialDocsController.js';
import DocsSearchController from '#controllers/Docs/DocsSearchController.js';
import DocsManifestController from '#controllers/Docs/DocsManifestController.js';
import InteractiveDocsPage from '#Live/Docs/InteractiveDocsPage.js';
import { getDocsRuntime } from '#services/Docs/DocsRuntime.js';
import { createDocsPageData } from '#services/Docs/DocsPageData.js';

async function interactivePageData(req, res) {
  const root = req?.app?.rootPath || res?.app?.rootPath || process.cwd();
  const runtime = await getDocsRuntime({ root }).ready();
  const entry = runtime.catalog.resolvePath('/docs/1.x/live/interactive-example');
  return createDocsPageData(runtime, entry, { currentPath: req?.url || entry.route });
}

export function registerOfficialDocsRoutes(Router) {
  Router.live('/docs/1.x/live/interactive-example', InteractiveDocsPage, {
    name: 'docs.live.interactive-example',
    page: true,
    sdspa: true,
    title: 'Interactive RawNode Live Documentation',
    layout: 'layouts.live.docs',
    target: '#app',
    layoutTarget: '#rn-docs-layout',
    pageModules: ['docs'],
    regions: ['#layout-menu'],
    morph: false,
    pageData: interactivePageData,
  });

  Router.get('/docs', [OfficialDocsController, 'redirectToCurrent'])
    .name('docs.redirect');

  Router.get('/docs/:version/search', [DocsSearchController, 'index'])
    .name('docs.search');

  Router.get('/docs/:version/sitemap.xml', [DocsManifestController, 'sitemap'])
    .name('docs.sitemap');

  Router.get('/docs/:version/manifest.json', [DocsManifestController, 'manifest'])
    .name('docs.manifest');

  Router.get('/docs/:version/_health', [DocsManifestController, 'health'])
    .name('docs.health');

  Router.get('/docs/:version', [OfficialDocsController, 'versionPage'])
    .name('docs.version');

  Router.get('/docs/:version/:section', [OfficialDocsController, 'section'])
    .name('docs.section');

  Router.get('/docs/:version/:section/:page', [OfficialDocsController, 'page'])
    .name('docs.page');

  return Router;
}

export default registerOfficialDocsRoutes;
