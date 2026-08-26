'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { QueryCacheCoordinator } from '#rawmongo/orm';

export async function main() {
    const backend = new Map();
const cache = new QueryCacheCoordinator({
  async get(key) { return backend.get(key); },
  async set(key, value) { backend.set(key, value); return true; },
  async incr(key) { const next = Number(backend.get(key)?.value || 0) + 1; backend.set(key, { value: next }); return next; },
});
let loads = 0;
const first = await cache.remember('users:active', 60, async () => { loads++; return [{ id: 1 }]; }, { tags: ['collection:users'] });
const second = await cache.remember('users:active', 60, async () => { loads++; return [{ id: 2 }]; }, { tags: ['collection:users'] });
assert.deepEqual(first, second);
assert.equal(loads, 1);
await cache.invalidate(['collection:users']);
print('query-caching', cache.snapshot());
await cache.close();
  }

  if (isMain(import.meta.url)) await main();
