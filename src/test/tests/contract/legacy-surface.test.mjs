'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const legacy = require('rawnode-test');

test('legacy callable mocks work outside a running test context', () => {
  const fn = legacy.mock((value) => value + 1);
  assert.equal(fn(2), 3);
  assert.deepEqual(fn.calls, [[2]]);
  fn.reset();
  assert.deepEqual(fn.calls, []);
});

test('legacy color facade always remains callable and strips to plain output at level zero', () => {
  assert.equal(typeof legacy.colors, 'function');
  assert.equal(legacy.colors.red('value', { forceLevel: 0 }), 'value');
  assert.equal(legacy.colors.bold.red('value', { forceLevel: 0 }), 'value');
});

test('legacy aliases retain function identity and modifiers', () => {
  assert.equal(legacy.suite, legacy.describe);
  assert.equal(legacy.it, legacy.test);
  assert.equal(typeof legacy.test.only, 'function');
  assert.equal(typeof legacy.test.skip, 'function');
  assert.equal(typeof legacy.test.each, 'function');
  assert.equal(typeof legacy.describe.only, 'function');
});
