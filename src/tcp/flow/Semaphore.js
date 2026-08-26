'use strict';
import { TcpCapacityError, TcpTimeoutError } from '../errors/TcpError.js';

export class Semaphore {
  constructor(options = {}) {
    this.name = options.name || 'semaphore';
    this.max = Math.max(1, Number(options.max) || 1);
    this.maxQueued = Math.max(0, Number(options.maxQueued) || 0);
    this.active = 0;
    this.queue = [];
  }
  acquire(options = {}) {
    if (options.signal?.aborted) return Promise.reject(options.signal.reason || new Error('ABORTED'));
    if (this.active < this.max) { this.active++; return Promise.resolve(this._release()); }
    if (this.maxQueued > 0 && this.queue.length >= this.maxQueued) {
      return Promise.reject(new TcpCapacityError(`${this.name} queue capacity exceeded`, { code: 'TCP_SEMAPHORE_CAPACITY' }));
    }
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, timer: null, signal: options.signal, onAbort: null };
      if (Number.isFinite(options.timeoutMs) && options.timeoutMs > 0) {
        entry.timer = setTimeout(() => {
          this._remove(entry);
          reject(new TcpTimeoutError(`${this.name} acquisition timed out`, { code: 'TCP_SEMAPHORE_TIMEOUT' }));
        }, options.timeoutMs);
        if (options.unrefTimers) entry.timer.unref?.();
      }
      if (options.signal) {
        entry.onAbort = () => { this._remove(entry); reject(options.signal.reason || new Error('ABORTED')); };
        options.signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      this.queue.push(entry);
    });
  }
  _remove(entry) {
    const index = this.queue.indexOf(entry);
    if (index >= 0) this.queue.splice(index, 1);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.onAbort) entry.signal?.removeEventListener('abort', entry.onAbort);
  }
  _release() {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.active = Math.max(0, this.active - 1);
      const entry = this.queue.shift();
      if (!entry) return;
      if (entry.timer) clearTimeout(entry.timer);
      if (entry.onAbort) entry.signal?.removeEventListener('abort', entry.onAbort);
      this.active++;
      entry.resolve(this._release());
    };
  }
  snapshot() { return { name: this.name, max: this.max, active: this.active, queued: this.queue.length, maxQueued: this.maxQueued }; }
}
