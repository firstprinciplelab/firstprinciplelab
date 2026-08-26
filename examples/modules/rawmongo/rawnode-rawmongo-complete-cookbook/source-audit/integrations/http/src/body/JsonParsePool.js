'use strict';

import { JsonWorkerPool, getSharedJsonWorkerPool, closeSharedJsonWorkerPool } from '../workers/JsonWorkerPool.js';

/** Parse-focused compatibility facade over the shared enterprise JSON pool. */
export class JsonParsePool extends JsonWorkerPool {
  stringify() {
    throw new TypeError('JsonParsePool only exposes parse(). Use JsonWorkerPool for mixed operations.');
  }
}

export function parseJsonAsync(buffer, options = {}) {
  const pool = options.pool instanceof JsonWorkerPool
    ? options.pool
    : getSharedJsonWorkerPool(options.pool || options);
  return pool.parse(buffer, options);
}

export const closeJsonParsePool = closeSharedJsonWorkerPool;
