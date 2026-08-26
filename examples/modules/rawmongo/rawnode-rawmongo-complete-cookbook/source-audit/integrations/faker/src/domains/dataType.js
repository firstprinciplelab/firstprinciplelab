'use strict';

export function createDataTypeDomain(faker) {
  const api = {
    null() { return null; },
    number(options = {}) { return faker.random.int(options.min ?? 0, (options.max ?? 1_000) + 1); },
    float(options = {}) { return faker.random.float(options.min ?? 0, options.max ?? 1_000, options.decimals ?? 6); },
    boolean(probability = 0.5) { return faker.random.boolean(probability); },
    string(length = 16) { return faker.random.string(length); },
    uuid() { return faker.uuid(); },
    datetime(options = {}) { return faker.date.between(options.start || new Date(2000, 0, 1), options.end || faker.now()); },
    array(generator = () => faker.lorem.word(), length = undefined) {
      const count = length ?? faker.random.int(1, 11);
      return Array.from({ length: count }, (_, index) => generator(index));
    },
    object(shape = {}) {
      const out = {};
      for (const [key, generator] of Object.entries(shape)) out[key] = typeof generator === 'function' ? generator({ key, faker }) : generator;
      return out;
    },
    json(shape = undefined) { return JSON.stringify(shape ? api.object(shape) : faker.profile.user()); },
  };
  return Object.freeze(api);
}

export default createDataTypeDomain;
