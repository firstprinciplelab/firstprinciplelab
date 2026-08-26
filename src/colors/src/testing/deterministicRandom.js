'use strict';

export function createDeterministicRandom(seed = 0x9e3779b9) {
  let state = Number(seed) >>> 0;
  return function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

export default createDeterministicRandom;
