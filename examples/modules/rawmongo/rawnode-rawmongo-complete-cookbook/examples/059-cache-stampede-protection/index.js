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
const loader = async () => { loads++; await new Promise((resolve) => setTimeout(resolve, 10)); return { value: 42 }; };
const values = await Promise.all(Array.from({ length: 20 }, () => cache.getOrFetch('answer', loader, { ttl: 60, tags: ['answers'] })));
assert.equal(loads, 1);
assert.equal(values.every((value) => value.value === 42), true);
print('cache-stampede-protection', { loads, callers: values.length });
await cache.close();
  }

  if (isMain(import.meta.url)) await main();
