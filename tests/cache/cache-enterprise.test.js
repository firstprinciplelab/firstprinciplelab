'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawNodeCache, CacheManager } from '../../src/cache/index.js';

test('heap expiry timer re-arms when earlier key is inserted', async () => {
  const cache = new RawNodeCache({ checkperiod: 0, ttlEngine: 'heap' });
  try {
    cache.set('slow', 'a', '5s');
    const firstDue = cache._expiryTimerDueAt;
    cache.set('fast', 'b', '1s');
    assert.ok(cache._expiryTimerDueAt < firstDue);
  } finally {
    await cache.close();
  }
});

test('cloneOnGet prevents caller mutation from corrupting cached object', async () => {
  const cache = new RawNodeCache({ checkperiod: 0, ttlEngine: 'heap', cloneOnGet: true, cloneOnSet: true });
  try {
    cache.set('profile', { name: 'Ada', roles: ['admin'] }, '1m');
    const value = cache.get('profile');
    value.roles.push('mutated');
    assert.deepEqual(cache.get('profile').roles, ['admin']);
  } finally {
    await cache.close();
  }
});

test('repository generational tags invalidate without scanning keys', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const users = manager.repository().tags(['users']).ttl('1m');
    await users.put('active', ['u1']);
    assert.deepEqual(await users.get('active'), ['u1']);

    await users.flushTags(['users']);
    assert.equal(await users.get('active'), undefined);

    await users.put('active', ['u2']);
    assert.deepEqual(await users.get('active'), ['u2']);
  } finally {
    await manager.close();
  }
});

test('bulk putMany/many/delMany works through the enterprise repository', async () => {
  const manager = new CacheManager(null, { config: { default: 'app', stores: { app: { checkperiod: 0, redis: false } } } });
  try {
    const repo = manager.repository().namespace('bulk').ttl('1m');
    assert.equal(await repo.putMany({ a: 1, b: 2 }), 2);
    assert.deepEqual(await repo.many(['a', 'b', 'c']), { a: 1, b: 2, c: undefined });
    assert.equal(await repo.delMany(['a', 'b']), 2);
    assert.deepEqual(await repo.many(['a', 'b']), { a: undefined, b: undefined });
  } finally {
    await manager.close();
  }
});
