import type { Faker, FakerOptions } from '../index.js';
export function createTestFaker(seed?: unknown, options?: FakerOptions): Faker;
export function withTestFaker<T>(callback: (faker: Faker) => T | Promise<T>, options?: FakerOptions & { seed?: unknown }): Promise<T>;
export function assertDeterministic<T>(generator: (faker: Faker) => T, seed?: unknown): T;
export { MemoryPersistenceAdapter, BloomUniqueAdapter, CacheUniqueAdapter, RedisUniqueAdapter } from '../index.js';
