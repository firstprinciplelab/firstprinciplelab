'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SdspaSecurityPolicy,
} from '../../src/sdspa/security/SdspaSecurityPolicy.js';

function policy() {
  return new SdspaSecurityPolicy({
    sameOrigin: true,

    allowedModulePrefixes: [
      '#',
      '/assets/js/',
      './',
      '../',
    ],
  });
}

test(
  'SDSPA rejects unresolved RNV syntax in a module specifier',
  () => {
    const security = policy();

    assert.throws(
      () => {
        security.assertModule(
          {
            specifier:
              '/assets/js/rawnode-docs.js'
              + '?v=rawnode-docs-development'
              + '{{ meta?.pageModules ?',
          },
          'http://rawnode.local/',
        );
      },
      (error) => {
        assert.equal(
          error?.code,
          'SDSPA_MODULE_SPECIFIER_UNRESOLVED_VIEW',
        );

        assert.match(
          error?.message || '',
          /unresolved view syntax/i,
        );

        return true;
      },
    );
  },
);

test(
  'SDSPA accepts the canonical documentation page module',
  () => {
    const security = policy();

    assert.equal(
      security.assertModule(
        {
          specifier:
            '/assets/js/rawnode-docs.js'
            + '?v=rawnode-docs-development',
        },
        'http://rawnode.local/',
      ),
      true,
    );
  },
);