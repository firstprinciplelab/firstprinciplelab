'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { SdspaManager } from '../../src/sdspa/server/SdspaManager.js';

function viewService() {
  return {
    async render(name, data) {
      if (name === 'layouts.app') {
        return `<!doctype html><html><head><title>${data.title || data.page?.title || ''}</title></head><body><div id="rn-layout" data-rn-layout="layouts.app" data-rn-sdspa-shell><main id="app" data-rn-sdspa-target>${data.slot || ''}</main></div></body></html>`;
      }
      return `<p>${name}</p>`;
    },
    async compileMarkdown() {
      return {
        html: '<h1>Account</h1>',
        markdown: '# Account',
        title: 'Account',
        toc: [{ level: 1, id: 'account', text: 'Account' }],
        meta: { description: 'Account page' },
      };
    },
  };
}

test('SdspaManager carries Markdown layout data, metadata and manifest format', async () => {
  const view = viewService();
  const app = {
    resolve(key) {
      if (key === 'view') return view;
      if (key === 'view.importmap') return { snapshot: () => ({ buildId: 'test-build', hash: 'test-hash' }) };
      return null;
    },
  };
  const manager = new SdspaManager(app, {
    configuration: {
      enabled: true,
      profile: 'enterprise',
      layout: 'layouts.app',
      target: '#app',
      layoutTarget: '#rn-layout',
      middleware: [],
      regions: [],
    },
  });

  let renderedLayout = null;
  let renderedData = null;
  const req = {
    app,
    url: '/account',
    method: 'GET',
    headers: {},
    params: {},
    query: {},
  };
  const res = {
    app,
    locals: {},
    statusCode: 200,
    status(value) { this.statusCode = value; return this; },
    setHeader() {},
    render(layout, data) {
      renderedLayout = layout;
      renderedData = data;
      return 'rendered';
    },
  };

  const result = await manager.renderRoute({
    req,
    res,
    routePath: '/account',
    ComponentClass: 'pages.account',
    options: {
      name: 'account',
      format: 'markdown',
      layout: 'layouts.app',
      title: 'Account Settings',
      target: '#app',
      layoutTarget: '#rn-layout',
    },
  });

  assert.equal(result, 'rendered');
  assert.equal(renderedLayout, 'layouts.app');
  assert.equal(renderedData.toc.length, 1);
  assert.equal(renderedData.meta.description, 'Account page');
  assert.equal(renderedData.slot, '<h1>Account</h1>');
  assert.equal(renderedData.page.title, 'Account Settings');
  assert.equal(renderedData.title, 'Account Settings');
  assert.equal(renderedData.viewFormat, 'markdown');

  const manifestPage = manager.manifest.pages.get('/account');
  assert.equal(manifestPage.format, 'markdown');
  assert.equal(res.locals.__rnSdspaMeta.metadata.viewFormat, 'markdown');
  assert.equal(manager.metrics.snapshot().counters.view_format_markdown_total, 1);
  assert.equal(manager.snapshot().viewFormats.markdown, true);
});
