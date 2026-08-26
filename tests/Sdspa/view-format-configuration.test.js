'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { SdspaConfiguration } from '../../src/sdspa/core/SdspaConfiguration.js';
import { resolveSdspaViewFormat } from '../../src/sdspa/core/SdspaViewFormat.js';
import { SdspaViewAdapter } from '../../src/sdspa/server/SdspaViewAdapter.js';

test('SDSPA configuration canonicalizes supported view-format aliases at boot', () => {
  const configuration = new SdspaConfiguration({
    view: {
      defaultFormat: 'md',
      allowedFormats: ['rnv', 'md', 'documentation'],
    },
  });

  assert.equal(configuration.get('view.defaultFormat'), 'markdown');
  assert.deepEqual(
    configuration.get('view.allowedFormats'),
    ['rnv', 'markdown', 'docs'],
  );
});

test('unsupported formats fail during configuration boot', () => {
  assert.throws(
    () => new SdspaConfiguration({
      view: {
        defaultFormat: 'pdf',
        allowedFormats: ['rnv', 'pdf'],
      },
    }),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_UNSUPPORTED',
  );
});

test('alias acceptance can be disabled for strict deployments', () => {
  assert.throws(
    () => new SdspaConfiguration({
      view: {
        acceptAliases: false,
        defaultFormat: 'md',
        allowedFormats: ['rnv', 'markdown'],
      },
    }),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_UNSUPPORTED',
  );
});

test('view.allowedFormats is bounded before normalization', () => {
  assert.throws(
    () => new SdspaConfiguration({
      view: {
        maxFormats: 2,
        defaultFormat: 'rnv',
        allowedFormats: ['rnv', 'markdown', 'docs'],
      },
    }),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_LIMIT_EXCEEDED',
  );
});

test('a route cannot select a format disabled by configuration', () => {
  const configuration = new SdspaConfiguration({
    view: {
      defaultFormat: 'rnv',
      allowedFormats: ['rnv'],
    },
  });

  assert.throws(
    () => resolveSdspaViewFormat(
      { format: 'markdown' },
      'pages.account',
      configuration.get('view'),
    ),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_NOT_ALLOWED',
  );
});

test('extension inference is configurable and format auto remains explicit', () => {
  const defaults = {
    defaultFormat: 'rnv',
    inferFromExtension: false,
    allowedFormats: ['rnv', 'markdown', 'docs'],
  };

  assert.equal(
    resolveSdspaViewFormat({}, 'pages.account.md', defaults).format,
    'rnv',
  );

  assert.equal(
    resolveSdspaViewFormat(
      { format: 'auto' },
      'pages.account.md',
      defaults,
    ).format,
    'markdown',
  );
});

test('configured Markdown defaults reach RawNode View compilation', async () => {
  let received = null;
  const configuration = new SdspaConfiguration({
    view: {
      markdown: {
        components: false,
        toc: false,
        tocDepth: 5,
      },
    },
  });

  const adapter = new SdspaViewAdapter({
    viewOptions: configuration.get('view'),
    view: {
      async compileMarkdown(_name, _data, options) {
        received = options;
        return {
          html: '<h1>Account</h1>',
          markdown: '# Account',
          meta: {},
          toc: [],
          title: 'Account',
        };
      },
    },
  });

  await adapter.renderResult(
    'pages.account',
    {},
    { format: 'markdown' },
  );

  assert.equal(received.components, false);
  assert.equal(received.toc, false);
  assert.equal(received.tocDepth, 5);
});


test('docs compilation inherits shared Markdown defaults before docs overrides', async () => {
  let received = null;
  const configuration = new SdspaConfiguration({
    view: {
      markdown: {
        components: false,
        toc: false,
        tocDepth: 4,
      },
      docs: {
        defaultLayout: 'layouts/docs',
        defaultLayoutTarget: '#rn-docs-layout',
      },
    },
  });

  const adapter = new SdspaViewAdapter({
    viewOptions: configuration.get('view'),
    view: {
      async compileMarkdown(_name, _data, options) {
        received = options;
        return {
          html: '<h1>Guide</h1>',
          markdown: '# Guide',
          meta: {},
          toc: [],
          title: 'Guide',
        };
      },
      async docsResolver() {
        return { docsSection: { key: 'guide' } };
      },
    },
  });

  await adapter.renderResult(
    'docs.guide',
    {},
    {
      format: 'docs',
      docsOptions: { tocDepth: 6 },
    },
  );

  assert.equal(received.components, false);
  assert.equal(received.toc, false);
  assert.equal(received.tocDepth, 6);
});
