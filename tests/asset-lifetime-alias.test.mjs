'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { SdspaAssetDescriptor } from '../src/sdspa/contracts/SdspaAssetDescriptor.js';

test('document discovery lifetime alias becomes canonical asset scope', () => {
  const descriptor = new SdspaAssetDescriptor({
    id: 'docs-core-css',
    type: 'style',
    url: '/assets/css/rawnode-docs.css',
    lifetime: 'core',
  });

  assert.equal(descriptor.scope, 'core');
  assert.equal(descriptor.lifetime, 'core');
  assert.equal(descriptor.toJSON().scope, 'core');
  assert.equal(descriptor.toJSON().lifetime, 'core');
});

test('canonical scope remains authoritative over lifetime alias', () => {
  const descriptor = new SdspaAssetDescriptor({
    id: 'docs-page-css',
    type: 'style',
    url: '/assets/css/page.css',
    scope: 'page',
    lifetime: 'core',
  });

  assert.equal(descriptor.scope, 'page');
  assert.equal(descriptor.lifetime, 'page');
});
