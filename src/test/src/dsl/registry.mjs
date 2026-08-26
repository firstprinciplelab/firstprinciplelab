'use strict';

import { DSLRegistry } from './DSLRegistry.mjs';
import { REGISTRY_SYMBOL } from './symbols.mjs';

export function getRegistry({ create = true } = {}) {
  let registry = globalThis[REGISTRY_SYMBOL];
  if (!registry && create) {
    registry = new DSLRegistry({ file: '<inline>' });
    Object.defineProperty(globalThis, REGISTRY_SYMBOL, { configurable: true, writable: true, value: registry });
  }
  return registry || null;
}

export function setRegistry(registry) {
  const previous = globalThis[REGISTRY_SYMBOL];
  Object.defineProperty(globalThis, REGISTRY_SYMBOL, { configurable: true, writable: true, value: registry });
  return () => {
    if (previous === undefined) delete globalThis[REGISTRY_SYMBOL];
    else globalThis[REGISTRY_SYMBOL] = previous;
  };
}
