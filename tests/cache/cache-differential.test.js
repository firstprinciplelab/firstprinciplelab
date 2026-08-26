'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawNodeCache, FakeClock } from '../../src/cache/index.js';

function generator(seed = 0x5241574e) {
  let state = seed >>> 0;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 0x100000000);
}

function purge(reference, now) {
  for (const [key, record] of reference) if (record.expiry > 0 && now > record.expiry) reference.delete(key);
}

function snapshot(cache) {
  const output = {};
  for (const key of cache.keys()) output[key] = cache.get(key, { quiet: true });
  return output;
}

function referenceSnapshot(reference) {
  return Object.fromEntries(Array.from(reference, ([key, record]) => [key, record.value]));
}

test('compatibility profile matches a deterministic reference model across generated mutation sequences', async () => {
  const random = generator();
  const clock = new FakeClock(1_700_000_000_000);
  const cache = new RawNodeCache({ profile: 'compat', redis: false, checkperiod: 0, ttlEngine: 'heap', clock, maxItems: 10_000 });
  const reference = new Map();
  try {
    for (let operation = 0; operation < 10_000; operation++) {
      const key = `k${Math.floor(random() * 128)}`;
      const kind = Math.floor(random() * 8);
      purge(reference, clock.now());

      if (kind <= 2) {
        const value = Math.floor(random() * 1_000_000);
        const ttlSeconds = random() < 0.25 ? 0 : 1 + Math.floor(random() * 20);
        cache.set(key, value, ttlSeconds, { l2: false, emit: false });
        reference.set(key, { value, expiry: ttlSeconds ? clock.now() + ttlSeconds * 1000 : 0 });
      } else if (kind === 3) {
        assert.equal(cache.get(key, { quiet: true }), reference.get(key)?.value);
      } else if (kind === 4) {
        assert.equal(cache.del(key, { l2: false, emit: false }), reference.delete(key));
      } else if (kind === 5) {
        const ttlSeconds = 1 + Math.floor(random() * 20);
        const expected = reference.has(key);
        assert.equal(cache.touch(key, ttlSeconds), expected);
        if (expected) reference.get(key).expiry = clock.now() + ttlSeconds * 1000;
      } else if (kind === 6) {
        const expected = reference.has(key);
        assert.equal(cache.persist(key), expected);
        if (expected) reference.get(key).expiry = 0;
      } else {
        clock.advance(Math.floor(random() * 2_000));
        purge(reference, clock.now());
        cache._checkExpiryBudgeted();
      }

      if (operation % 100 === 0) {
        purge(reference, clock.now());
        cache._checkExpiryBudgeted();
        assert.deepEqual(snapshot(cache), referenceSnapshot(reference), `state drift at generated operation ${operation}`);
        assert.equal(cache.store.assertInvariants(), true);
      }
    }
    purge(reference, clock.now());
    cache._checkExpiryBudgeted();
    assert.deepEqual(snapshot(cache), referenceSnapshot(reference));
  } finally {
    await cache.close();
  }
});
