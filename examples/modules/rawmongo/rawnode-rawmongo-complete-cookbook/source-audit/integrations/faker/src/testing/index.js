'use strict';

import { createFaker } from '../core/Faker.js';
import { MemoryPersistenceAdapter } from '../factory/PersistenceAdapter.js';

export function createTestFaker(seed = 'rawnode-test', options = {}) {
  return createFaker({ ...options, seed, mode: 'deterministic', locale: options.locale || 'en' });
}

export async function withTestFaker(callback, options = {}) {
  const faker = createTestFaker(options.seed || 'rawnode-test', options);
  try { return await callback(faker); }
  finally { faker.close(); }
}

export function assertDeterministic(generator, seed = 'determinism-check') {
  const first = createTestFaker(seed);
  const second = createTestFaker(seed);
  try {
    const a = generator(first);
    const b = generator(second);
    const left = JSON.stringify(a);
    const right = JSON.stringify(b);
    if (left !== right) throw new Error(`Generator is not deterministic for seed "${seed}".\nA: ${left}\nB: ${right}`);
    return a;
  } finally {
    first.close();
    second.close();
  }
}

export { MemoryPersistenceAdapter };
export { BloomUniqueAdapter, CacheUniqueAdapter, RedisUniqueAdapter } from '../core/UniqueAdapters.js';
