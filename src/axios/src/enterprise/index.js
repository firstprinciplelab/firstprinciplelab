'use strict';

export * from './errors/index.js';
export * from './foundation/profiles.js';
export * from './foundation/AxiosConfiguration.js';
export * from './support/headers.js';
export * from './operation/DeliveryState.js';
export * from './operation/Deadline.js';
export * from './security/index.js';
export * from './observability/index.js';
export * from './pipeline/InterceptorManager.js';
export * from './scheduler/RequestScheduler.js';
export * from './resilience/RetryPolicy.js';
export * from './resilience/RetryBudget.js';
export * from './resilience/CircuitBreaker.js';
export * from './cache/MemoryHttpCache.js';
export * from './cache/RawNodeCacheAdapter.js';
export * from './codecs/index.js';
export * from './workers/JsonWorkerPool.js';
export * from './transport/index.js';
export * from './client/index.js';
export * from './testing/index.js';
export * from './integrations/index.js';

import { HttpClient } from './client/HttpClient.js';
import { AxiosManager } from './client/AxiosManager.js';
import { HttpFacade } from './client/HttpFacade.js';

export function createHttpClient(options = {}) { return new HttpClient(options); }
export function createAxios(options = {}) { return new HttpClient(options); }
export function createHttp(options = {}) { const manager = options.manager || new AxiosManager(options); return new HttpFacade(manager); }
