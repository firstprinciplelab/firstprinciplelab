'use strict';

import { Faker, createFaker } from './core/Faker.js';

export const VERSION = '2.0.0';
export const faker = createFaker();

export function defineFactory(name, definition, options = {}) {
  const target = options.faker || faker;
  const { faker: _faker, ...factoryOptions } = options;
  return target.factory.define(name, definition, factoryOptions);
}

export { Faker, createFaker };
export { RandomEngine } from './core/RandomEngine.js';
export { DatasetRegistry } from './core/DatasetRegistry.js';
export { BoundedCache } from './core/BoundedCache.js';
export { FakerMemoizer } from './core/Memoizer.js';
export { UniqueRegistry } from './core/UniqueRegistry.js';
export { FakerMetrics } from './core/Metrics.js';
export { FakerEventHub } from './core/EventHub.js';
export { CustomGeneratorRegistry } from './core/CustomGeneratorRegistry.js';
export * from './core/errors.js';
export * from './schema/index.js';
export * from './factory/index.js';
export * from './scenario/index.js';
export * from './stream/index.js';
export * from './integration/index.js';
export { ProfileBuilder } from './domains/profile.js';
export { default as fakerConfig } from './config.js';

export default faker;
export { CacheUniqueAdapter, RedisUniqueAdapter, BloomUniqueAdapter } from './core/UniqueAdapters.js';
