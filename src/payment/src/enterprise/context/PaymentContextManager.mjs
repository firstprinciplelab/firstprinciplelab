'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { PaymentContext } from './PaymentContext.mjs';

export class PaymentContextManager {
  constructor(options = {}) {
    this.storage = options.storage || new AsyncLocalStorage();
    this.nodeId = options.nodeId || process.env.NODE_ID || `pid-${process.pid}`;
  }

  current() {
    return this.storage.getStore() || null;
  }

  create(values = {}) {
    if (values instanceof PaymentContext) return values;
    const parent = this.current();
    return new PaymentContext({
      ...(parent ? parent.toJSON() : {}),
      ...(values || {}),
      nodeId: values?.nodeId || parent?.nodeId || this.nodeId,
      metadata: { ...(parent?.metadata || {}), ...(values?.metadata || {}) },
    });
  }

  run(context, callback, ...args) {
    if (typeof callback !== 'function') throw new TypeError('Payment context run() requires a callback.');
    return this.storage.run(this.create(context), callback, ...args);
  }

  enter(context) {
    const normalized = this.create(context);
    this.storage.enterWith(normalized);
    return normalized;
  }

  bind(callback, context = this.current()) {
    if (typeof callback !== 'function') throw new TypeError('Payment context bind() requires a function.');
    return (...args) => this.run(context || {}, callback, ...args);
  }

  disable() {
    this.storage.disable();
  }
}

export default PaymentContextManager;
