'use strict';

export function createRandomDomain(faker) {
  const engine = faker.randomEngine;
  return Object.freeze({
    int: (...args) => engine.int(...args),
    number: (...args) => engine.int(...args),
    float: (...args) => engine.float(...args),
    boolean: (...args) => engine.boolean(...args),
    choice: (...args) => engine.pick(...args),
    arrayElement: (...args) => engine.pick(...args),
    sample: (...args) => engine.sample(...args),
    shuffle: (...args) => engine.shuffle(...args),
    weighted: (...args) => engine.weighted(...args),
    string: (...args) => engine.string(...args),
    bytes: (...args) => engine.bytes(...args),
    token: (...args) => engine.token(...args),
    uuid: (...args) => engine.uuid(...args),
    sequence: (...args) => engine.sequence(...args),
    objectElement(object) {
      const keys = Object.keys(object || {});
      if (!keys.length) return undefined;
      return object[engine.pick(keys)];
    },
    hexadecimal(length = 8) { return engine.string(length, '0123456789abcdef'); },
  });
}

export default createRandomDomain;
