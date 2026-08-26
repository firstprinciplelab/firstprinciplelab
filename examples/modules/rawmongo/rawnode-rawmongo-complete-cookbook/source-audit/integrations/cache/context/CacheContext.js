'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

function plain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function freezeContext(value = {}) {
  const source = plain(value) ? value : {};
  return Object.freeze({
    tenant: source.tenant ?? source.tenantId ?? null,
    requestId: source.requestId ?? source.correlationId ?? null,
    namespace: source.namespace ?? null,
    tags: Object.freeze(Array.from(new Set((Array.isArray(source.tags) ? source.tags : source.tags == null ? [] : [source.tags]).map(String).filter(Boolean)))),
    signal: source.signal ?? null,
    deadlineAt: source.deadlineAt ?? null,
    metadata: Object.freeze(plain(source.metadata) ? { ...source.metadata } : {}),
  });
}

/**
 * Request-safe cache context built on Node's AsyncLocalStorage. It never mutates
 * the default repository; callers explicitly opt into the current tenant or
 * namespace through repository.forCurrentContext().
 */
export class CacheContext {
  constructor(options = {}) {
    this.storage = options.storage instanceof AsyncLocalStorage ? options.storage : new AsyncLocalStorage();
    this.defaultValue = freezeContext(options.defaultValue || {});
  }

  current() { return this.storage.getStore() || this.defaultValue; }
  tenant() { return this.current().tenant; }
  requestId() { return this.current().requestId; }
  signal() { return this.current().signal; }

  run(value, callback, ...args) {
    if (typeof callback !== 'function') throw new TypeError('CacheContext.run() requires a callback.');
    return this.storage.run(freezeContext({ ...this.current(), ...(plain(value) ? value : {}) }), callback, ...args);
  }

  enter(value) {
    this.storage.enterWith(freezeContext({ ...this.current(), ...(plain(value) ? value : {}) }));
    return this.current();
  }

  bind(callback, value = null) {
    if (typeof callback !== 'function') throw new TypeError('CacheContext.bind() requires a function.');
    const captured = freezeContext(value || this.current());
    return (...args) => this.storage.run(captured, callback, ...args);
  }

  snapshot() { return { ...this.current(), tags: [...this.current().tags], metadata: { ...this.current().metadata } }; }
  disable() { this.storage.disable(); }
}

export default CacheContext;
