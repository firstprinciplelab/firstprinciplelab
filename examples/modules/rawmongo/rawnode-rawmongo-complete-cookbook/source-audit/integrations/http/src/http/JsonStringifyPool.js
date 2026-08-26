'use strict';

import { JsonWorkerPool, getSharedJsonWorkerPool, closeSharedJsonWorkerPool } from '../workers/JsonWorkerPool.js';

/** Stringify-focused compatibility facade over the shared enterprise JSON pool. */
export class JsonStringifyPool extends JsonWorkerPool {
  parse() {
    throw new TypeError('JsonStringifyPool only exposes stringify(). Use JsonWorkerPool for mixed operations.');
  }
}

export function stringifyJsonAsync(value, options = {}) {
  const pool = options.pool instanceof JsonWorkerPool
    ? options.pool
    : getSharedJsonWorkerPool(options.pool || options);
  return pool.stringify(value, options);
}

export const closeJsonStringifyPool = closeSharedJsonWorkerPool;
