'use strict';

import { createHash } from 'node:crypto';

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function stableHash(value) {
  return sha256(stableStringify(value));
}

export function stableStringify(value) {
  const seen = new WeakSet();
  const normalize = (input) => {
    if (typeof input === 'bigint') return { $bigint: String(input) };
    if (typeof input === 'function') return { $function: input.name || 'anonymous' };
    if (typeof input === 'symbol') return { $symbol: input.description || '' };
    if (!input || typeof input !== 'object') return input;
    if (seen.has(input)) return { $circular: true };
    seen.add(input);
    if (Array.isArray(input)) return input.map(normalize);
    if (input instanceof Date) return { $date: input.toISOString() };
    if (input instanceof RegExp) return { $regexp: input.source, flags: input.flags };
    if (input instanceof Map) return { $map: Array.from(input.entries()).map(([key, item]) => [normalize(key), normalize(item)]) };
    if (input instanceof Set) return { $set: Array.from(input, normalize) };
    const output = Object.create(null);
    for (const key of Object.keys(input).sort()) output[key] = normalize(input[key]);
    return output;
  };
  return JSON.stringify(normalize(value));
}
