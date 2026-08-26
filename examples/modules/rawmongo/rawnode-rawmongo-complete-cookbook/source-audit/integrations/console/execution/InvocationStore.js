'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runWithInvocation(context, callback) {
  return storage.run(context, callback);
}

export function currentInvocation() { return storage.getStore() || null; }
export function currentArgv(fallback = process.argv.slice(2)) { return currentInvocation()?.argv || fallback; }
export function currentCommandContext() { return currentInvocation()?.context || null; }
export function currentCommandInput() { return currentInvocation()?.input || null; }

export function runOutsideInvocation(callback) {
  if (typeof callback !== 'function') throw new TypeError('runOutsideInvocation() requires a callback.');
  return storage.run(null, callback);
}

export default storage;
