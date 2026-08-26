'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

export class MiddlewareContextManager {
  constructor() {
    this.storage = new AsyncLocalStorage();
  }

  run(context, callback) {
    return this.storage.run(context, callback);
  }

  current() {
    return this.storage.getStore() || null;
  }

  bind(callback) {
    const context = this.current();
    if (!context) return callback;
    return (...args) => this.storage.run(context, () => callback(...args));
  }
}

export default MiddlewareContextManager;
