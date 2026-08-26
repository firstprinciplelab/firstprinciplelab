"use strict";

const { BulkheadRejectedError, DeliveryTimeoutError } = require('../errors/index.cjs');

class Bulkhead {
  constructor(provider, options = {}) {
    this.provider = provider;
    this.options = { maxConcurrent: 50, maxQueue: 2_000, queueTimeoutMs: 30_000, ...options };
    this.active = 0;
    this.queue = [];
    this.closed = false;
  }

  run(fn, options = {}) {
    if (this.closed) return Promise.reject(new BulkheadRejectedError(this.provider, { code: 'PHONE_BULKHEAD_CLOSED' }));
    if (this.active < this.options.maxConcurrent) return this._start(fn);
    if (this.queue.length >= this.options.maxQueue) return Promise.reject(new BulkheadRejectedError(this.provider));
    return new Promise((resolve, reject) => {
      const item = { fn, resolve, reject, signal: options.signal, timer: null, onAbort: null };
      const timeoutMs = Number(options.queueTimeoutMs || this.options.queueTimeoutMs);
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        item.timer = setTimeout(() => {
          this._remove(item);
          reject(new DeliveryTimeoutError(`Provider concurrency wait exceeded ${timeoutMs}ms.`, { provider: this.provider }));
        }, timeoutMs);
        item.timer.unref?.();
      }
      if (item.signal) {
        item.onAbort = () => { this._remove(item); reject(item.signal.reason || Object.assign(new Error('Operation aborted.'), { code: 'ABORT_ERR' })); };
        item.signal.addEventListener('abort', item.onAbort, { once: true });
      }
      this.queue.push(item);
    });
  }

  async _start(fn) {
    this.active++;
    try { return await fn(); }
    finally { this.active--; this._drain(); }
  }

  _drain() {
    while (!this.closed && this.active < this.options.maxConcurrent && this.queue.length) {
      const item = this.queue.shift();
      cleanup(item);
      this._start(item.fn).then(item.resolve, item.reject);
    }
  }

  _remove(item) {
    const index = this.queue.indexOf(item);
    if (index >= 0) this.queue.splice(index, 1);
    cleanup(item);
  }

  close(error = new BulkheadRejectedError(this.provider, { code: 'PHONE_BULKHEAD_CLOSED' })) {
    this.closed = true;
    for (const item of this.queue.splice(0)) { cleanup(item); item.reject(error); }
  }

  snapshot() { return { provider: this.provider, active: this.active, queued: this.queue.length, maxConcurrent: this.options.maxConcurrent, maxQueue: this.options.maxQueue }; }
}

function cleanup(item) {
  if (item.timer) clearTimeout(item.timer);
  if (item.signal && item.onAbort) item.signal.removeEventListener('abort', item.onAbort);
}

module.exports = { Bulkhead };
