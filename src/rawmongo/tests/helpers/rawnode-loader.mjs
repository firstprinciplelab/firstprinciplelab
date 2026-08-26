'use strict';

const SHIMS = Object.freeze({
  '#bson': new URL('./bson-shim.mjs', import.meta.url).href,
  '#redis': new URL('./alias-shims/redis.mjs', import.meta.url).href,
  '#jwt': new URL('./alias-shims/jwt.mjs', import.meta.url).href,
  '#session': new URL('./alias-shims/session.mjs', import.meta.url).href,
  '#cache': new URL('./alias-shims/cache.mjs', import.meta.url).href,
});

export async function resolve(specifier, context, nextResolve) {
  const url = SHIMS[specifier];
  if (url) return { url, shortCircuit: true };
  return nextResolve(specifier, context);
}
