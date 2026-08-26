'use strict';
// src/redis/observability/RedisContext.js
import { AsyncLocalStorage } from 'node:async_hooks';

export class RedisContext {
  constructor() {
    this.storage = new AsyncLocalStorage();
  }

  run(context, fn, ...args) {
    if (typeof fn !== 'function') throw new TypeError('RedisContext.run(context, fn) requires a function.');
    const parent = this.storage.getStore() || null;
    const value = Object.freeze({ ...(parent || {}), ...(context || {}) });
    return this.storage.run(value, fn, ...args);
  }

  enter(context) {
    const parent = this.storage.getStore() || null;
    const value = Object.freeze({ ...(parent || {}), ...(context || {}) });
    this.storage.enterWith(value);
    return value;
  }

  get() {
    return this.storage.getStore() || null;
  }

  bind(fn, context = this.get()) {
    if (typeof fn !== 'function') throw new TypeError('RedisContext.bind(fn) requires a function.');
    return (...args) => this.run(context || {}, fn, ...args);
  }
}

export const redisContext = new RedisContext();
export default redisContext;
