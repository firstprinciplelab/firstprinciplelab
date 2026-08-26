'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';

test('compat profile preserves callable namespaces, merge precedence, and return shapes', async () => {
  const config = createConfig({ profile: 'compat' });
  try {
    assert.equal(config.loadSnapshot({ app: { name: 'RawNode', list: [1, 2], nested: { one: 1 } } }, { allowSet: true }), true);
    assert.equal(config.profileName, 'compat');
    assert.equal(config('app').get('name'), 'RawNode');
    assert.equal(config('app').has('nested.one'), true);
    assert.deepEqual(config('app').keys().sort(), ['list', 'name', 'nested']);

    assert.equal(config.merge({ app: { list: [3], nested: { two: 2 } } }), true);
    assert.deepEqual(config.get('app.list'), [3]);
    assert.deepEqual(config.get('app.nested'), { one: 1, two: 2 });
    assert.equal(config.set('app.name', 'RawNode Enterprise'), true);
    assert.equal(config.get('app.name'), 'RawNode Enterprise');
  } finally { await config.close(); }
});

test('namespace has uses token-aware lookup and distinguishes absent keys', async () => {
  const config = createConfig();
  try {
    config.loadSnapshot({ a: { b: { c: false }, empty: null } }, { allowSet: true });
    assert.equal(config('a').has('b.c'), true);
    assert.equal(config('a').has('empty'), true);
    assert.equal(config('a').has('missing'), false);
  } finally { await config.close(); }
});
