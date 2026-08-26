'use strict';

import { DocsNavigation } from '../../../Services/Docs/DocsNavigation.js';

const SAFE_DOC_PATH = /^[a-z0-9][a-z0-9/_-]*$/i;

export class DocsController {
  static dependencies = ['app'];

  constructor(app = null) {
    this.app = app;
    this.navigation = null;
  }

  resolve(key, fallback = null) {
    try { return this.app?.resolve?.(key) ?? this.app?.container?.resolve?.(key) ?? fallback; }
    catch { return fallback; }
  }

  docsNavigation() {
    if (this.navigation) return this.navigation;
    this.navigation = this.resolve('docs.navigation') || new DocsNavigation(this.resolve('config.docsNavigation'));
    return this.navigation;
  }

  async show(req, res) {
    const context = this.docsNavigation().forRequest(req);
    const slug = context.currentDocSlug || 'introduction';
    if (!SAFE_DOC_PATH.test(slug) || slug.includes('..')) {
      return res.status(404).send('Documentation page not found.');
    }

    return await res.docs(`docs/${context.docsVersion}/${slug}`, {
      ...context,
      title: titleFromSlug(slug),
      description: `RawNode documentation for ${slug}.`,
    }, {
      layout: 'layouts.docs',
      sdspa: true,
      sdspaTarget: '#app',
      sdspaLayoutTarget: '#rn-docs-layout',
      titleStrategy: 'server',
      morph: false,
      preserveScroll: true,
      sdspaRegions: ['#layout-menu', '#layout-navbar', '#page-toolbar', '#docs-toc'],
      assets: [
        {
          id: 'rawnode-docs-css',
          type: 'style',
          url: '/assets/css/rawnode-docs.css',
          scope: 'layout',
          required: true,
          critical: true,
        },
      ],
      modules: [
        {
          id: 'rawnode-docs-page',
          specifier: '/assets/js/docs/page.js',
          required: true,
          timeoutMs: 15000,
        },
      ],
      pageModules: [
        {
          id: 'rawnode-docs-page',
          specifier: '/assets/js/docs/page.js',
          required: true,
        },
      ],
      cache: {
        enabled: true,
        ttlMs: 30000,
        private: false,
      },
      prefetch: {
        enabled: true,
        mode: 'intent',
      },
      focus: {
        target: '#app h1, #app',
        announce: true,
      },
      scroll: {
        preserve: false,
        restore: true,
        topOnNavigate: true,
        anchor: true,
      },
    });
  }
}

function titleFromSlug(slug) {
  const leaf = String(slug || 'introduction').split('/').pop() || 'introduction';
  return leaf.replace(/[-_]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export default DocsController;
