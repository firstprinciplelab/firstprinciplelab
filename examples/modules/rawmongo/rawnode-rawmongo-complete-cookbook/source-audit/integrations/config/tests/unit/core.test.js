'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';

test('namespace views are cached, fluent, and preserve compat reads', async () => {
  const config = createConfig();
  try {
    assert.equal(config.loadSnapshot({ app: { name: 'RawNode', port: '3000', enabled: 'true', timeout: '5s', bytes: '2mb' } }), true);
    const first = config('app');
    const second = config.namespace('app');
    assert.equal(first, second);
    assert.equal(first.get('name'), 'RawNode');
    assert.equal(first.has('port'), true);
    assert.equal(first.has('missing'), false);
    assert.equal(config.get('missing', 'fallback'), 'fallback');
    assert.equal(config.getInteger('app.port'), 3000);
    assert.equal(config.getBoolean('app.enabled'), true);
    assert.equal(config.getDuration('app.timeout'), 5000);
    assert.equal(config.getBytes('app.bytes'), 2 * 1024 * 1024);
    assert.equal(first.require('name'), 'RawNode');
  } finally {
    await config.close();
  }
});

test('runtime mutation stays opt-in and transactions roll back failed candidates', async () => {
  const locked = createConfig();
  const mutable = createConfig();
  try {
    locked.loadSnapshot({ runtime: { value: 1 } });
    assert.equal(locked.set('runtime.value', 2), false);
    assert.equal(locked.get('runtime.value'), 1);

    mutable.loadSnapshot({ runtime: { value: 1 } }, {
      allowSet: true,
      schema: {
        type: 'object',
        properties: {
          runtime: { type: 'object', properties: { value: { type: 'integer', maximum: 10 } } }
        }
      },
      strict: true
    });
    const result = await mutable.transaction((tx) => tx.set('runtime.value', 5));
    assert.equal(result.ok, true);
    assert.equal(mutable.get('runtime.value'), 5);
    await assert.rejects(() => mutable.transaction((tx) => tx.set('runtime.value', 99)), /validation|maximum/i);
    assert.equal(mutable.get('runtime.value'), 5);
  } finally {
    await Promise.all([locked.close(), mutable.close()]);
  }
});

test('subscriptions report path changes without cloning on ordinary reads', async () => {
  const config = createConfig();
  try {
    config.loadSnapshot({ features: { alpha: false } }, { allowSet: true });
    const events = [];
    const unsubscribe = config.subscribe('features.alpha', (value, context) => events.push({ value, context }));
    assert.equal(config.set('features.alpha', true), true);
    unsubscribe();
    assert.equal(events.length, 1);
    assert.equal(events[0].value, true);
    assert.ok(events[0].context.changedPaths.includes('features.alpha'));
  } finally {
    await config.close();
  }
});
