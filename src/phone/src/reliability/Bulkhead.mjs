'use strict';

import { QueueOverflowError } from '../errors/index.mjs';

export class Bulkhead {
  constructor(options = {}) { this.concurrency = Math.max(1, Number(options.concurrency) || 32); this.maxQueue = Math.max(0, Number(options.maxQueue) || 1000); this.active = 0; this.queue = []; this.closed = false; }
  async run(operation, options = {}) { const release = await this.acquire(options.signal); try { return await operation(); } finally { release(); } }
  acquire(signal) {
    if (this.closed) return Promise.reject(new QueueOverflowError('Phone provider bulkhead is closed'));
    if (signal?.aborted) return Promise.reject(signal.reason || new Error('Operation aborted'));
    if (this.active < this.concurrency) { this.active += 1; return Promise.resolve(() => this.release()); }
    if (this.queue.length >= this.maxQueue) return Promise.reject(new QueueOverflowError('Phone provider concurrency queue is full'));
    return new Promise((resolve, reject) => {
      const item = { resolve, reject, signal, abort: null };
      item.abort = () => { const index = this.queue.indexOf(item); if (index >= 0) this.queue.splice(index, 1); reject(signal.reason || new Error('Operation aborted')); };
      signal?.addEventListener?.('abort', item.abort, { once: true });
      this.queue.push(item);
    });
  }
  release() {
    this.active = Math.max(0, this.active - 1);
    while (this.queue.length && this.active < this.concurrency) {
      const item = this.queue.shift(); item.signal?.removeEventListener?.('abort', item.abort);
      if (item.signal?.aborted) { item.reject(item.signal.reason || new Error('Operation aborted')); continue; }
      this.active += 1; item.resolve(() => this.release());
    }
  }
  close() { this.closed = true; for (const item of this.queue.splice(0)) item.reject(new QueueOverflowError('Phone provider bulkhead closed')); }
  snapshot() { return { active: this.active, queued: this.queue.length, concurrency: this.concurrency, maxQueue: this.maxQueue, closed: this.closed }; }
}

export default Bulkhead;
