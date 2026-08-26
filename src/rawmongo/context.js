
'use strict';

// src/rawmongo/context.js

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runMongoContext(context, callback) {
  if (typeof callback !== 'function') throw new TypeError('runMongoContext(context, callback) requires a callback.');
  return storage.run({ ...(context || {}) }, callback);
}

export function getMongoContext() {
  return storage.getStore() || null;
}

export function setMongoContextValue(key, value) {
  const ctx = storage.getStore();
  if (ctx) ctx[key] = value;
  return ctx;
}

export const MongoContext = Object.freeze({
  run: runMongoContext,
  get: getMongoContext,
  set: setMongoContextValue,
});
