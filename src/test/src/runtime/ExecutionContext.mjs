'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { EXECUTION_SYMBOL } from '../dsl/symbols.mjs';

const storage = new AsyncLocalStorage();

export function runWithExecutionContext(context, callback) {
  return storage.run(context, callback);
}

export function currentExecutionContext() {
  return storage.getStore() || globalThis[EXECUTION_SYMBOL] || null;
}

export function setFallbackExecutionContext(context) {
  const previous = globalThis[EXECUTION_SYMBOL];
  globalThis[EXECUTION_SYMBOL] = context;
  return () => {
    if (previous === undefined) delete globalThis[EXECUTION_SYMBOL];
    else globalThis[EXECUTION_SYMBOL] = previous;
  };
}
