'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { createTraceContext } from './TraceContext.js';
import { deepFreeze, randomId } from '../support/safe.js';

const STORAGE_SYMBOL = Symbol.for('rawnode.microservice.context.storage');
function storage() {
  if (globalThis[STORAGE_SYMBOL] instanceof AsyncLocalStorage) return globalThis[STORAGE_SYMBOL];
  const value = new AsyncLocalStorage();
  try { Object.defineProperty(globalThis, STORAGE_SYMBOL, { value, enumerable: false, configurable: false, writable: false }); }
  catch {}
  return globalThis[STORAGE_SYMBOL] instanceof AsyncLocalStorage ? globalThis[STORAGE_SYMBOL] : value;
}
const CONTEXT_STORAGE = storage();

export function createServiceContext(input = {}, parent = CONTEXT_STORAGE.getStore() || null) {
  const trace = createTraceContext(input.traceparent || parent?.trace?.traceparent || null, { tracestate: input.tracestate || parent?.trace?.tracestate, baggage: input.baggage || parent?.trace?.baggage });
  return deepFreeze({
    requestId: String(input.requestId || parent?.requestId || randomId('req')),
    messageId: String(input.messageId || randomId('msg')),
    correlationId: String(input.correlationId || parent?.correlationId || input.requestId || randomId('cor')),
    causationId: input.causationId || parent?.messageId || null,
    tenantId: input.tenantId ?? parent?.tenantId ?? null,
    principal: input.principal ?? parent?.principal ?? null,
    sourceService: input.sourceService ?? parent?.service ?? parent?.sourceService ?? null,
    service: input.service || null,
    operation: input.operation || null,
    attempt: Number(input.attempt || 1),
    deadlineAt: input.deadlineAt ?? parent?.deadlineAt ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    trace,
    metadata: Object.freeze({ ...(parent?.metadata || {}), ...(input.metadata || {}) }),
    startedAt: Number(input.startedAt || Date.now()),
  });
}

export function runWithServiceContext(context, callback) {
  if (typeof callback !== 'function') throw new TypeError('runWithServiceContext() requires a callback.');
  return CONTEXT_STORAGE.run(createServiceContext(context), callback);
}
export function currentServiceContext() { return CONTEXT_STORAGE.getStore() || null; }
export function bindServiceContext(callback, context = currentServiceContext()) { return (...args) => CONTEXT_STORAGE.run(context, () => callback(...args)); }
export class ServiceContext {
  static current() { return currentServiceContext(); }
  static create(input = {}, parent = currentServiceContext()) { return createServiceContext(input, parent); }
  static run(input, callback) { return runWithServiceContext(input, callback); }
  static bind(callback, context) { return bindServiceContext(callback, context); }
}
export default ServiceContext;
