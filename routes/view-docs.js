'use strict';

import { Router } from '#Router';
import ViewDocsController from '../app/Http/Controllers/Docs/View/ViewDocsController.js';
import { buildViewDocumentationContext } from '../app/Support/Docs/ViewDocumentationContext.js';
import { VIEW_DOCS_PAGES } from '../config/docs/menus/view/catalog.js';

const BASE = '/docs/1.x/view';
const BUILD = process.env.DOCS_VIEW_BUILD_ID || 'view-docs-1.0.0';

Router.get(`${BASE}/search-index.json`, [ViewDocsController, 'searchIndex'])
  .name('docs.view.search-index');
Router.get(`${BASE}/sitemap.json`, [ViewDocsController, 'sitemap'])
  .name('docs.view.sitemap');
Router.get(`${BASE}/manifest.json`, [ViewDocsController, 'manifest'])
  .name('docs.view.manifest');
Router.get(`${BASE}/health.json`, [ViewDocsController, 'health'])
  .name('docs.view.health');

for (const page of VIEW_DOCS_PAGES) {
  const path = page.path ? `${BASE}/${page.path}` : BASE;
  Router.docsSpa(path, page.view, {
    name: `docs.view.${page.routeName}`,
    title: page.title,
    layout: 'layouts.docs',
    layoutKey: 'rawnode.docs.vuexy.vertical',
    layoutVersion: '1',
    layoutBuild: BUILD,
    build: BUILD,
    target: '#app',
    layoutTarget: '#rn-layout',
    layoutOnSpa: true,
    preserveShell: true,
    morph: true,
    preserveScroll: true,
    titleStrategy: 'server',
    props: (req, res) => buildViewDocumentationContext(page, { req, res }),
    assets: [
      {
        id: 'rawnode-view-docs-css',
        type: 'style',
        url: '/assets/css/docs/view-docs.css',
        scope: 'layout',
        required: true,
      },
    ],
    modules: [
      {
        id: 'rawnode-view-docs-page',
        specifier: '/assets/js/docs/view/index.js',
        scope: 'page',
        required: true,
        timeoutMs: 15_000,
      },
    ],
    regions: ['#layout-menu', '#docs-toc-nav', '#docs-mobile-toc-nav'],
    cache: {
      policy: 'private',
      ttlMs: 60_000,
      staleWhileRevalidateMs: 300_000,
      vary: ['accept-language'],
    },
    prefetch: {
      enabled: true,
      strategy: 'intent',
    },
    meta: {
      product: 'rawnode-view',
      documentationPageId: page.id,
      documentationChapter: page.chapter,
      documentationStatus: page.status,
    },
  });
}

export default Router;
