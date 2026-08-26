'use strict';

export function hashSeed(input) {
  const text = String(input ?? '0');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function createRandom(seed) {
  let state = hashSeed(seed) || 0x6d2b79f5;
  return function random() {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(values, seed) {
  const output = Array.from(values || []);
  const random = createRandom(seed);
  for (let index = output.length - 1; index > 0; index--) {
    const next = Math.floor(random() * (index + 1));
    [output[index], output[next]] = [output[next], output[index]];
  }
  return output;
}
