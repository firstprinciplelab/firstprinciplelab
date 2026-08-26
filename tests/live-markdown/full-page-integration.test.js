'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import LivePageRenderer from '../../src/live/src/pages/LivePageRenderer.js';

class MarkdownDocsPage {
  static key = 'markdown-docs-page';
}

test('full-page Live consumes trusted Markdown view metadata without changing the canonical component renderer', async () => {
  const headers = new Map();
  let rendered = null;
  const live = {
    register() {},
    async renderComponent() { return '<div>compatibility</div>'; },
    async renderComponentResult() {
      return {
        html: '<div raw-live data-rn-component="markdown-docs-page"><h1>Docs</h1></div>',
        view: {
          format: 'docs',
          view: 'live.docs-search',
          trust: 'application',
          title: 'Markdown Docs Search',
          toc: [{ id: 'docs', level: 1, text: 'Docs' }],
          layout: 'layouts/docs',
          pageModules: ['/assets/js/pages/docs.js'],
          sdspaRegions: ['#layout-menu'],
          morph: false,
          sourceBytes: 128,
          htmlBytes: 64,
        },
      };
    },
  };
  const config = {
    get(key) {
      if (key === 'live') return {
        pages: {
          layout: 'layouts.live.app',
          spaLayout: 'layouts.live.spa',
          target: '#app',
          layoutTarget: '#rn-layout',
          morph: true,
          preserveScroll: true,
          titleStrategy: 'server',
        },
      };
      if (key === 'ws.path') return '/realtime';
      return undefined;
    },
  };
  const app = { resolve: (key) => key === 'live' ? live : key === 'config' ? config : null };
  const req = { app, url: '/docs/search', headers: { 'x-rawnode-sdspa': '1' } };
  const res = {
    app,
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    header(name, value) { headers.set(name, value); return this; },
    render(view, data) { rendered = { view, data, status: this.statusCode }; return rendered; },
  };

  const renderer = new LivePageRenderer(app);
  await renderer.renderLiveRoute({
    req,
    res,
    path: '/docs/search',
    componentName: 'markdown-docs-page',
    Component: MarkdownDocsPage,
    pageEnabled: true,
    viewName: false,
    options: { page: true, sdspa: true },
    title: 'Fallback title',
  });

  assert.equal(rendered.view, 'layouts.live.spa');
  assert.equal(rendered.data.page.title, 'Markdown Docs Search');
  assert.deepEqual(rendered.data.page.regions, ['#layout-menu']);
  assert.deepEqual(rendered.data.page.pageModules, ['/assets/js/pages/docs.js']);
  assert.equal(rendered.data.page.view.format, 'docs');
  assert.equal(rendered.data.livePage.morph, false);
  assert.deepEqual(rendered.data.livePage.pageModules, ['/assets/js/pages/docs.js']);
  assert.match(rendered.data.slot, /data-rn-page-module="\/assets\/js\/pages\/docs\.js"/);
  assert.equal(headers.get('X-RawNode-SDSPA-Morph'), '0');
  assert.equal(headers.get('X-RawNode-SDSPA-Title'), 'Markdown Docs Search');
  assert.equal(headers.get('X-RawNode-SDSPA-Regions'), '["#layout-menu"]');
  assert.equal(headers.get('X-RawNode-SDSPA-Page-Modules'), '["/assets/js/pages/docs.js"]');
});
