'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthCrypto, MemoryAtomicStore, OneTimeCredentialStore, MemoryRateLimitStore, RateLimiter } from '../index.js';

test('memory atomic increment is linearizable under concurrency', async () => {
  const store = new MemoryAtomicStore({ maxKeys: 100 });
  try {
    await Promise.all(Array.from({ length: 1_000 }, () => store.increment('counter', 1)));
    assert.equal(await store.get('counter'), 1_000);
  } finally { await store.close(); }
});

test('one-time credentials have exactly one concurrent winner', async () => {
  const hasher = new AuthCrypto({ secret: '0123456789abcdef0123456789abcdef' });
  const store = new MemoryAtomicStore();
  const credentials = new OneTimeCredentialStore({ hasher, store, ownsStore: false, ttl: '1m' });
  try {
    const issued = await credentials.issue('password-reset', 'user-1');
    const results = await Promise.all(Array.from({ length: 100 }, () => credentials.consume('password-reset', issued.token)));
    assert.equal(results.filter((result) => result.ok).length, 1);
    assert.equal(results.filter((result) => !result.ok).length, 99);
  } finally { await credentials.close(); await store.close(); }
});

test('atomic rate limiting never loses concurrent attempts', async () => {
  const store = new MemoryRateLimitStore({ maxKeys: 100 });
  const limiter = new RateLimiter({ store, maxAttempts: 25, decay: '1m', requireAtomic: true });
  try {
    const results = await Promise.all(Array.from({ length: 100 }, () => limiter.consume('login:user')));
    assert.equal(results.filter((result) => result.allowed).length, 25);
    assert.equal(results.filter((result) => !result.allowed).length, 75);
    const state = await store.get(limiter.key('login:user'));
    assert.equal(state.count, 100);
  } finally { await limiter.close(); }
});
