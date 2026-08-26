'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  findDisallowedScriptElement,
  inspectScriptElements,
} from '../../src/sdspa/security/SdspaScriptClassifier.js';

import {
  SdspaSecurityPolicy,
} from '../../src/sdspa/security/SdspaSecurityPolicy.js';

import {
  SdspaSecurityScanner,
} from '../../src/sdspa/studio/analysis/SdspaSecurityScanner.js';

function page(html) {
  return {
    url: '/docs/1.x/introduction',
    redirect: null,
    assets: [],
    modules: [],
    html,
  };
}

test(
  'text/plain docs-code payload is inert',
  () => {
    const html = [
      '<docs-code>',
      '<pre><code>const popular = () => {}</code></pre>',
      '<script type="text/plain">',
      'const popular = () => {}',
      '</script>',
      '</docs-code>',
    ].join('');

    assert.equal(
      findDisallowedScriptElement(html),
      null,
    );

    assert.equal(
      inspectScriptElements(html)[0]?.kind,
      'inert-data',
    );
  },
);

test(
  'script markup inside a text/plain code payload is not rescanned',
  () => {
    const html = [
      '<docs-code>',
      '<script type="text/plain">',
      '<script>alert("display only")<\\/script>',
      '</script>',
      '</docs-code>',
    ].join('');

    assert.equal(
      findDisallowedScriptElement(html),
      null,
    );
  },
);

test(
  'approved JSON data blocks remain inert',
  () => {
    assert.equal(
      findDisallowedScriptElement(
        '<script type="application/json">{}</script>',
      ),
      null,
    );

    assert.equal(
      findDisallowedScriptElement(
        [
          '<script ',
          'type="application/ld+json; charset=utf-8">',
          '{}',
          '</script>',
        ].join(''),
      ),
      null,
    );
  },
);

test(
  'real inline JavaScript is rejected',
  () => {
    const result =
      findDisallowedScriptElement(
        '<script>alert(1)</script>',
      );

    assert.equal(result?.kind, 'executable');
    assert.equal(result?.reason, 'missing-type');
  },
);

test(
  'module and browser-control scripts are rejected',
  () => {
    for (const type of [
      'module',
      'importmap',
      'speculationrules',
      'text/javascript',
      'application/javascript',
    ]) {
      const result =
        findDisallowedScriptElement(
          `<script type="${type}"></script>`,
        );

      assert.equal(
        result?.allowed,
        false,
        type,
      );
    }
  },
);

test(
  'src-bearing and unknown scripts are rejected fail-closed',
  () => {
    assert.equal(
      findDisallowedScriptElement(
        '<script src="/assets/js/page.js"></script>',
      )?.kind,
      'external',
    );

    assert.equal(
      findDisallowedScriptElement(
        '<script type="vendor/future-script"></script>',
      )?.kind,
      'unapproved',
    );
  },
);

test(
  'scripts inside HTML comments are ignored',
  () => {
    assert.equal(
      findDisallowedScriptElement(
        '<!-- <script>alert(1)</script> -->',
      ),
      null,
    );
  },
);

test(
  'runtime security policy allows docs code and rejects JavaScript',
  () => {
    const policy =
      new SdspaSecurityPolicy({
        rejectInlineScripts: true,
      });

    assert.doesNotThrow(() => {
      policy.assertPage(
        page(
          [
            '<docs-code>',
            '<script type="text/plain">',
            'const example = true;',
            '</script>',
            '</docs-code>',
          ].join(''),
        ),

        {
          base: 'http://rawnode.local/',
        },
      );
    });

    assert.throws(
      () => {
        policy.assertPage(
          page('<script>alert(1)</script>'),
          {
            base: 'http://rawnode.local/',
          },
        );
      },

      (error) => (
        error?.code
        === 'SDSPA_INLINE_SCRIPT_REJECTED'
      ),
    );
  },
);

test(
  'Studio scanner uses the same script classification',
  () => {
    const scanner =
      new SdspaSecurityScanner();

    const safe = scanner.scan({
      pages: [
        {
          id: 'docs.introduction',
          modules: [],
          metadata: {
            staticHtml:
              '<script type="text/plain">code</script>',
          },
        },
      ],
    });

    assert.equal(safe.ok, true);

    const unsafe = scanner.scan({
      pages: [
        {
          id: 'docs.unsafe',
          modules: [],
          metadata: {
            staticHtml:
              '<script type="module">alert(1)</script>',
          },
        },
      ],
    });

    assert.equal(unsafe.ok, false);

    assert.equal(
      unsafe.issues[0]?.code,
      'SDSPA_INLINE_SCRIPT_REJECTED',
    );
  },
);