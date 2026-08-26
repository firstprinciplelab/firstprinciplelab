'use strict';

import { PaymentAbortError, QueueOverloadedError } from '../errors/PaymentError.mjs';

export class Bulkhead {
  constructor(options = {}) {
    this.concurrency = Math.max(1, Number(options.concurrency ?? 32));
    this.maxPending = Math.max(0, Number(options.maxPending ?? 10_000));
    this.queueTimeoutMs = Math.max(0, Number(options.queueTimeoutMs ?? 30_000));
    this.active = 0;
    this.pending = [];
    this.closed = false;
    this.drainWaiters = [];
  }

  run(callback, options = {}) { return this.execute(callback, options); }
  execute(callback, options = {}) {
    if (typeof callback !== 'function') return Promise.reject(new TypeError('Bulkhead requires a callback.'));
    if (this.closed) return Promise.reject(new QueueOverloadedError('Payment bulkhead is closed.'));
    if (options.signal?.aborted) return Promise.reject(options.signal.reason || new PaymentAbortError());
    if (this.active < this.concurrency) return this.#start(callback);
    if (this.pending.length >= this.maxPending) return Promise.reject(new QueueOverloadedError('Payment bulkhead pending queue is full.', { details: this.snapshot() }));
    return new Promise((resolve, reject) => {
      const item = { callback, resolve, reject, signal: options.signal, timer: null, onAbort: null };
      const timeoutMs = options.queueTimeoutMs ?? this.queueTimeoutMs;
      if (timeoutMs > 0) {
        item.timer = setTimeout(() => {
          const index = this.pending.indexOf(item);
          if (index >= 0) this.pending.splice(index, 1);
          reject(new QueueOverloadedError('Payment operation timed out waiting for concurrency.', { details: this.snapshot() }));
        }, timeoutMs);
      }
      if (item.signal) {
        item.onAbort = () => {
          const index = this.pending.indexOf(item);
          if (index >= 0) this.pending.splice(index, 1);
          clearTimeout(item.timer);
          reject(item.signal.reason || new PaymentAbortError());
        };
        item.signal.addEventListener('abort', item.onAbort, { once: true });
      }
      this.pending.push(item);
    });
  }

  async #start(callback) {
    this.active++;
    try { return await callback(); }
    finally { this.active--; queueMicrotask(() => this.#drain()); }
  }
  #drain() {
    while (!this.closed && this.active < this.concurrency && this.pending.length) {
      const item = this.pending.shift();
      clearTimeout(item.timer);
      item.signal?.removeEventListener?.('abort', item.onAbort);
      this.#start(item.callback).then(item.resolve, item.reject);
    }
    if (this.active === 0 && this.pending.length === 0) for (const resolve of this.drainWaiters.splice(0)) resolve();
  }
  drain() {
    if (this.active === 0 && this.pending.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.drainWaiters.push(resolve));
  }
  async close(options = {}) {
    this.closed = true;
    if (options.rejectPending !== false) {
      for (const item of this.pending.splice(0)) {
        clearTimeout(item.timer);
        item.signal?.removeEventListener?.('abort', item.onAbort);
        item.reject(new QueueOverloadedError('Payment bulkhead closed before the operation started.'));
      }
    }
    if (options.drain !== false) await this.drain();
  }
  snapshot() { return { concurrency: this.concurrency, maxPending: this.maxPending, active: this.active, pending: this.pending.length, closed: this.closed }; }
}
export default Bulkhead;
