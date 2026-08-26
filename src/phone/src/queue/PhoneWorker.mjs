'use strict';

import { randomUUID } from 'node:crypto';
import { sleep } from '../support/utilities.mjs';

export class PhoneWorker {
  constructor(options = {}) {
    if (!options.queue) throw new TypeError('PhoneWorker requires a queue');
    if (typeof options.handler !== 'function') throw new TypeError('PhoneWorker requires a handler');
    this.queue = options.queue; this.handler = options.handler; this.id = options.id || `${process.pid}-${randomUUID()}`;
    this.concurrency = Math.max(1, Number(options.concurrency) || 4); this.pollMs = Math.max(10, Number(options.pollMs) || 250); this.leaseMs = Math.max(1000, Number(options.leaseMs) || 30_000);
    this.running = false; this.stopping = false; this.active = new Set(); this.loopPromise = null;
  }
  start() { if (this.running) return this; this.running = true; this.stopping = false; this.loopPromise = this._loop(); return this; }
  async _loop() {
    while (this.running) {
      const capacity = this.concurrency - this.active.size;
      if (capacity <= 0) { await Promise.race(this.active); continue; }
      const jobs = await this.queue.claim({ count: capacity, workerId: this.id, leaseMs: this.leaseMs });
      if (!jobs.length) { await sleep(this.pollMs); continue; }
      for (const job of jobs) {
        const task = this._process(job).finally(() => this.active.delete(task)); this.active.add(task);
      }
    }
    await Promise.allSettled(this.active);
  }
  async _process(job) {
    try { await this.handler(job.payload, { job, workerId: this.id }); await this.queue.ack(job.id); }
    catch (error) { await this.queue.fail(job.id, error); }
  }
  async runOnce(options = {}) {
    const jobs = await this.queue.claim({ count: options.count || this.concurrency, workerId: this.id, leaseMs: this.leaseMs });
    await Promise.all(jobs.map((job) => this._process(job))); return jobs.length;
  }
  async stop(options = {}) { this.running = false; this.stopping = true; if (options.drain !== false) await Promise.allSettled(this.active); return true; }
  snapshot() { return { id: this.id, running: this.running, active: this.active.size, concurrency: this.concurrency, queue: this.queue.stats() }; }
}
export default PhoneWorker;
