'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { SdspaViewAdapter } from '../../src/sdspa/server/SdspaViewAdapter.js';
import { SdspaPageRenderer } from '../../src/sdspa/server/SdspaPageRenderer.js';

function fakeView() {
  return {
    async render(name, data, options) {
      return `<article data-view="${name}" data-compiler="${options?.compiler || ''}">${data.title || 'RNV'}</article>`;
    },

    async compileMarkdown(name, data, options) {
      return {
        filePath: `/private/resources/views/${name.replaceAll('.', '/')}.md`,
        markdown: '# Account Settings',
        html: '<h1 id="account-settings">Account Settings</h1>',
        title: 'Account Settings',
        toc: [{ level: 1, id: 'account-settings', text: 'Account Settings' }],
        meta: {
          title: 'Account Settings',
          description: 'Manage the account.',
          tocDepth: options.tocDepth || 3,
          modules: ['/assets/js/pages/account.js'],
          assets: ['/assets/css/pages/account.css'],
        },
      };
    },

    async docsResolver({ compiled }) {
      return {
        layout: 'layouts/docs',
        meta: { bodyClass: 'docs-context-account' },
        docsSection: { key: 'account' },
        docsNavTree: [{ label: 'Account', href: '/account' }],
        resolvedTitle: compiled.title,
      };
    },
  };
}

test('RNV remains the backward-compatible default', async () => {
  const adapter = new SdspaViewAdapter({ view: fakeView() });
  const result = await adapter.renderResult('pages.account', { title: 'Account' });
  assert.equal(result.format, 'rnv');
  assert.equal(result.integration, 'view');
  assert.match(result.html, /data-view="pages.account"/);
});


test('legacy View options remain backward compatible', async () => {
  const adapter = new SdspaViewAdapter({ view: fakeView() });
  const result = await adapter.renderResult(
    'pages.account',
    { title: 'Account' },
    { options: { compiler: 'legacy-compatible' } },
  );

  assert.match(result.html, /data-compiler="legacy-compatible"/);
  assert.equal(adapter.available(null, 'md'), true);
});

test('Markdown compiles through RawNode View and returns page lifecycle data', async () => {
  const adapter = new SdspaViewAdapter({ view: fakeView() });
  const result = await adapter.renderResult(
    'pages.account',
    {},
    {
      format: 'markdown',
      markdownOptions: { tocDepth: 4 },
    },
  );

  assert.equal(result.format, 'markdown');
  assert.equal(result.integration, 'markdown');
  assert.equal(result.title, 'Account Settings');
  assert.equal(result.layoutData.toc.length, 1);
  assert.equal(result.layoutData.meta.description, 'Manage the account.');
  assert.deepEqual(result.assets, ['/assets/css/pages/account.css']);
  assert.deepEqual(result.modules, ['/assets/js/pages/account.js']);
  assert.equal(result.metadata.markdown.frontMatter, undefined);
  assert.equal(result.metadata.markdown.frontMatterKeys.includes('description'), true);
  assert.equal(JSON.stringify(result.metadata).includes('/private/'), false);
});

test('Docs format resolves documentation context without nesting a second layout', async () => {
  const adapter = new SdspaViewAdapter({ view: fakeView() });
  const result = await adapter.renderResult(
    'docs.account',
    {},
    {
      format: 'docs',
      docsOptions: { tocDepth: 5 },
    },
  );

  assert.equal(result.format, 'docs');
  assert.equal(result.layoutData.docsSection.key, 'account');
  assert.equal(result.layoutData.docsNavTree.length, 1);
  assert.equal(result.layoutData.meta.bodyClass, 'docs-context-account');
  assert.equal(result.html.startsWith('<!doctype'), false);
});

test('SdspaPageRenderer dispatches a direct string shorthand by format', async () => {
  const adapter = new SdspaViewAdapter({ view: fakeView() });
  const renderer = new SdspaPageRenderer({ view: adapter });
  const result = await renderer.render({
    ComponentClass: 'pages.account',
    options: {
      format: 'markdown',
      props: { userId: '42' },
    },
    req: { url: '/account', headers: {} },
    res: {},
  });

  assert.equal(result.format, 'markdown');
  assert.equal(result.formatSource, 'format');
  assert.equal(result.view, 'pages.account');
  assert.equal(result.integration, 'markdown');
  assert.equal(result.layoutData.title, 'Account Settings');
});

test('view extension alone selects Markdown automatically', async () => {
  const adapter = new SdspaViewAdapter({ view: fakeView() });
  const renderer = new SdspaPageRenderer({ view: adapter });
  const result = await renderer.render({
    ComponentClass: 'pages.account.md',
    options: {},
  });

  assert.equal(result.format, 'markdown');
  assert.equal(result.formatSource, 'view-extension');
});
