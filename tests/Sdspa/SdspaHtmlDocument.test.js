'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractElementInner,
} from '../../src/sdspa/server/SdspaHtmlDocument.js';

import {
  findDisallowedScriptElement,
} from '../../src/sdspa/security/SdspaScriptClassifier.js';

import {
  injectInitialSdspaDocument,
} from '../../src/sdspa/protocol/SdspaResponse.js';

const example = `<!doctype html>
<html data-rn-sdspa data-rn-sdspa-target="#app" data-rn-sdspa-layout-target="#rn-layout">
  <head>
    @importmap
    <script type="module" src="/assets/js/rawnode-sdspa.js"></script>
  </head>
  <body>
    <div id="rn-layout">
      <nav><a href="/about">About</a></nav>
      <main id="app">{!! slot || content || '' !!}</main>
    </div>
  </body>
</html>`;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

test(
  'extractElementInner preserves a fenced SDSPA document example',

  () => {
    const inertPayload =
      example.replace(
        /<\/script/gi,
        '<\\/script',
      );

    const rendered = [
      '<!doctype html>',
      '<html>',
      '<body>',
      '<div id="rn-layout">',
      '<main id="app">',
      '<article>',
      '<docs-code lang="html">',
      `<pre><code>${escapeHtml(example)}</code></pre>`,
      `<script type="text/plain">${inertPayload}</script>`,
      '</docs-code>',
      '</article>',
      '</main>',
      '</div>',
      '</body>',
      '</html>',
    ].join('');

    const pageHtml =
      extractElementInner(
        rendered,
        '#app',
      );

    assert.match(
      pageHtml,
      /<\/docs-code><\/article>$/,
    );

    assert.equal(
      findDisallowedScriptElement(
        pageHtml,
      ),
      null,
    );
  },
);

test(
  'extractElementInner balances nested elements with the same name',

  () => {
    assert.equal(
      extractElementInner(
        [
          '<main id="app">',
          '<main>nested</main>',
          '<p>after</p>',
          '</main>',
        ].join(''),

        '#app',
      ),

      [
        '<main>nested</main>',
        '<p>after</p>',
      ].join(''),
    );
  },
);

test(
  'real executable page scripts remain rejected',

  () => {
    const pageHtml =
      extractElementInner(
        [
          '<main id="app">',
          '<script ',
          'type="module" ',
          'src="/assets/js/app.js">',
          '</script>',
          '</main>',
        ].join(''),

        '#app',
      );

    const rejected =
      findDisallowedScriptElement(
        pageHtml,
      );

    assert.equal(
      rejected?.allowed,
      false,
    );

    assert.equal(
      rejected?.reason,
      'script-src-in-page-html',
    );
  },
);

test(
  'initial SDSPA metadata is injected before the real document body close',

  () => {
    const inertPayload =
      example.replace(
        /<\/script/gi,
        '<\\/script',
      );

    const rendered = [
      '<!doctype html>',
      '<html>',
      '<head>',
      '<title>SDSPA documentation</title>',
      '</head>',
      '<body>',
      '<div id="rn-docs-layout">',
      '<main id="app">',
      '<article>',
      '<docs-code lang="html" ssr>',
      `<pre><code>${escapeHtml(example)}</code></pre>`,
      `<script type="text/plain">${inertPayload}</script>`,
      '</docs-code>',
      '<p>Content after the example.</p>',
      '</article>',
      '</main>',
      '</div>',
      '</body>',
      '</html>',
    ].join('');

    const pageHtml =
      extractElementInner(
        rendered,
        '#app',
      );

    const output =
      injectInitialSdspaDocument(
        rendered,
        {
          protocol:
            3,

          protocolVersion:
            3,

          id:
            'docs.sdspa.quick-start',

          url:
            '/docs/1.x/sdspa/quick-start',

          target:
            '#app',

          layoutTarget:
            '#rn-docs-layout',

          layout: {
            id:
              'layouts/docs',

            key:
              'layouts/docs',

            target:
              '#rn-docs-layout',

            pageTarget:
              '#app',
          },

          html:
            pageHtml,

          head: {
            html:
              '<title>SDSPA documentation</title>',
          },

          regions:
            [],

          assets:
            [],

          modules:
            [],

          state:
            {},
        },
        {
          client:
            false,

          config:
            {},
        },
      );

    const inertOpen =
      output.indexOf(
        '<script type="text/plain">',
      );

    const inertContentStart =
      output.indexOf(
        '>',
        inertOpen,
      ) + 1;

    const inertClose =
      output.indexOf(
        '</script>',
        inertContentStart,
      );

    const bootstrap =
      output.indexOf(
        'id="__RAWNODE_SDSPA_INITIAL_PAGE__"',
      );

    const realBodyClose =
      output
        .toLowerCase()
        .lastIndexOf(
          '</body>',
        );

    assert.ok(
      inertOpen >= 0,
    );

    assert.ok(
      inertClose >
      inertContentStart,
    );

    /*
     * Nothing—including SDSPA bootstrap metadata—may be
     * injected into the code source payload.
     */
    assert.equal(
      output.slice(
        inertContentStart,
        inertClose,
      ),

      inertPayload,
    );

    /*
     * The metadata must appear after the complete DocsCode
     * component and before the real document body closes.
     */
    assert.ok(
      bootstrap >
      inertClose,
    );

    assert.ok(
      bootstrap <
      realBodyClose,
    );

    assert.match(
      output.slice(
        inertClose,
        bootstrap,
      ),

      /<\/docs-code><p>Content after the example\.<\/p>/,
    );
  },
);