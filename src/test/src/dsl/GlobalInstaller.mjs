'use strict';

import * as api from './api.mjs';

const NAMES = ['describe', 'suite', 'test', 'it', 'beforeAll', 'afterAll', 'beforeEach', 'afterEach', 'fixture'];

export function installGlobals(extra = {}) {
  const previous = new Map();
  for (const name of NAMES) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: api[name] });
  }
  for (const [name, value] of Object.entries(extra)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  let active = true;
  return () => {
    if (!active) return false;
    active = false;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    return true;
  };
}
