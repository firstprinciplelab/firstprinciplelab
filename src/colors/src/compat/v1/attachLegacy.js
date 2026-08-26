'use strict';

const BLOCKED = new Set(['caller', 'callee', 'arguments']);

export function attachLegacySurface(target, source, runtime) {
  if (!source || (typeof source !== 'object' && typeof source !== 'function')) return target;
  const descriptors = Object.getOwnPropertyDescriptors(source);

  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key === 'string' && BLOCKED.has(key)) continue;
    if (Object.prototype.hasOwnProperty.call(target, key)) continue;
    const descriptor = descriptors[key];
    try { Object.defineProperty(target, key, descriptor); }
    catch (error) { runtime?.hooks?.emitSync?.('onError', error, { where: 'compat.attach', key: String(key) }); }
  }

  for (const symbol of Object.getOwnPropertySymbols(source)) {
    if (Object.prototype.hasOwnProperty.call(target, symbol)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, symbol);
    try { Object.defineProperty(target, symbol, descriptor); } catch {}
  }

  return target;
}

export default attachLegacySurface;
