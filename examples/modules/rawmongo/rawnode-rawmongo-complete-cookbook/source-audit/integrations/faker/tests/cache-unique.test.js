'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { BoundedCache, UniqueRegistry, FakerUniqueError, createFaker } from '../src/index.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('bounded cache enforces LRU and TTL with inflight dedupe', async () => {
  const cache = new BoundedCache({ maxItems: 2, ttlMs: 10 });
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);
  assert.equal(cache.get('b'), undefined);

  let calls = 0;
  const one = cache.getOrSet('shared', async () => { calls++; await sleep(5); return 42; });
  const two = cache.getOrSet('shared', async () => { calls++; return 99; });
  assert.equal(await one, 42);
  assert.equal(await two, 42);
  assert.equal(calls, 1);
  await sleep(15);
  assert.equal(cache.get('shared'), undefined);
  assert.ok(cache.metrics().expirations >= 1);
});

test('unique registry scopes values, reports collisions, and resets', () => {
  const unique = new UniqueRegistry({ maxRetries: 3 });
  assert.equal(unique.generate(() => 'a', { scope: 'one' }), 'a');
  assert.throws(() => unique.generate(() => 'a', { scope: 'one' }), FakerUniqueError);
  assert.equal(unique.generate(() => 'a', { scope: 'two' }), 'a');
  unique.reset('one');
  assert.equal(unique.generate(() => 'a', { scope: 'one' }), 'a');
  assert.ok(unique.stats().collisions >= 3);
});

test('async unique registry supports atomic reserve adapters', async () => {
  const reserved = new Set();
  const adapter = {
    async reserve(scope, key) {
      const compound = `${scope}:${key}`;
      if (reserved.has(compound)) return false;
      reserved.add(compound);
      return true;
    },
  };
  const unique = new UniqueRegistry({ maxRetries: 2, adapter });
  assert.equal(await unique.generateAsync(async () => 'distributed', { scope: 'cluster' }), 'distributed');
  await assert.rejects(() => unique.generateAsync(async () => 'distributed', { scope: 'cluster' }), FakerUniqueError);
});

test('two-level memoizer is seed and tenant aware with external cache dedupe', async () => {
  const external = new Map();
  const store = {
    async get(key) { return external.get(key); },
    async set(key, value) { external.set(key, value); },
    async delete(key) { return external.delete(key); },
  };

  const faker = createFaker({ seed: 'memo-seed', tenant: 'acme', externalCache: store });
  let calls = 0;
  try {
    const [one, two] = await Promise.all([
      faker.remember('dashboard', async () => { calls++; return { value: faker.random.string(8) }; }),
      faker.remember('dashboard', async () => { calls++; return { value: faker.random.string(8) }; }),
    ]);
    assert.deepEqual(one, two);
    assert.equal(calls, 1);

    const scoped = faker.scope('other');
    const other = await scoped.remember('dashboard', async () => ({ value: 'other' }));
    assert.equal(other.value, 'other');
    scoped.close();

    await faker.forget('dashboard');
    assert.equal(external.size >= 1, true); // other tenant remains isolated
  } finally { faker.close(); }
});
