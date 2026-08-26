'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CacheManifestCompiler } from '#cache/studio/index.js';

test('Cache manifests are content-addressed', () => {
  const compiler = new CacheManifestCompiler();
  const one = compiler.compile([], { profile: 'enterprise' });
  const two = compiler.compile([], { profile: 'enterprise' });
  assert.equal(one.buildId, two.buildId);
});
