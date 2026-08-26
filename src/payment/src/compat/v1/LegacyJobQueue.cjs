'use strict';

class LegacyJobQueue {
  constructor(concurrency = 1, options = {}) {
    if (typeof concurrency === 'object') { options = concurrency; concurrency = options.concurrency || 1; }
    this.queue = [];
    this.concurrency = Math.max(1, Number(concurrency) || 1);
    this.maxPending = Number.isInteger(options.maxPending) ? Math.max(0, options.maxPending) : 10_000;
    this.activeWorkers = 0;
    this.accepting = true;
    this.waiters = [];
    this.sequence = 0;
  }
  enqueue(job, options = {}) {
    if (!this.accepting) return Promise.reject(Object.assign(new Error('Payment queue is closed.'), { code: 'PAYMENT_QUEUE_CLOSED' }));
    if (this.queue.length >= this.maxPending) return Promise.reject(Object.assign(new Error('Payment queue is full.'), { code: 'PAYMENT_QUEUE_OVERLOADED' }));
    return new Promise((resolve, reject) => {
      this.queue.push({ job, resolve, reject, priority: Number(options.priority) || 0, sequence: this.sequence++ });
      this.queue.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
      this.process();
    });
  }
  process() {
    while (this.activeWorkers < this.concurrency && this.queue.length) {
      const item = this.queue.shift();
      this.activeWorkers++;
      Promise.resolve().then(item.job).then(item.resolve, item.reject).finally(() => {
        this.activeWorkers--;
        this.process();
        this.#notify();
      });
    }
  }
  drain() {
    if (!this.queue.length && !this.activeWorkers) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }
  async close() { this.accepting = false; await this.drain(); }
  snapshot() { return { concurrency: this.concurrency, activeWorkers: this.activeWorkers, pending: this.queue.length, maxPending: this.maxPending }; }
  #notify() { if (!this.queue.length && !this.activeWorkers) for (const resolve of this.waiters.splice(0)) resolve(); }
}
module.exports = LegacyJobQueue;
