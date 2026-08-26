
'use strict';

import { createId, sleep } from '../support/utilities.mjs';

export class PhoneWorker {
  constructor(options = {}) {
    this.id = options.id || createId('phone_worker');
    this.queue = options.queue;
    this.dispatch = options.dispatch;
    this.concurrency = Math.max(1, Number(options.concurrency || 4));
    this.leaseMs = Math.max(1000, Number(options.leaseMs || 60_000));
    this.pollMs = Math.max(10, Number(options.pollMs || 250));
    this.retryDelayMs = Math.max(0, Number(options.retryDelayMs || 1000));
    this.running = false;
    this.controller = null;
    this.tasks = new Set();
    this.stats = { reserved: 0, completed: 0, failed: 0, startedAt: null, stoppedAt: null };
  }

  async start() {
    if (this.running) return this;
    this.running = true; this.controller = new AbortController(); this.stats.startedAt = Date.now();
    for (let index = 0; index < this.concurrency; index++) {
      const task = this._loop(index).finally(() => this.tasks.delete(task)); this.tasks.add(task);
    }
    return this;
  }

  async _loop(index) {
    while (this.running && !this.controller.signal.aborted) {
      const jobs = await this.queue.reserve({ limit: 1, leaseMs: this.leaseMs, workerId: `${this.id}:${index}`, blockMs: this.pollMs });
      const job = jobs?.[0];
      if (!job) { await this.queue.store.wait?.(this.pollMs, this.controller.signal) || await sleep(this.pollMs, { signal: this.controller.signal }).catch(() => {}); continue; }
      this.stats.reserved += 1;
      try {
        const result = await this.dispatch(job.message, { signal: this.controller.signal, queuedJob: job });
        await this.queue.ack(job.streamId || job.id, result?.toJSON?.({ includeRaw: true }) || result);
        this.stats.completed += 1;
      } catch (error) {
        await this.queue.fail(job, error, { maxAttempts: job.maxAttempts || job.max_attempts, retryAt: Date.now() + this.retryDelayMs * Math.max(1, job.attempts || 1) });
        this.stats.failed += 1;
      }
    }
  }

  async stop(options = {}) {
    if (!this.running) return;
    this.running = false; this.controller?.abort(new Error('Phone worker stopping'));
    const timeoutMs = Math.max(0, Number(options.timeoutMs || 10_000));
    await Promise.race([Promise.allSettled([...this.tasks]), new Promise((resolve) => { const timer = setTimeout(resolve, timeoutMs); timer.unref?.(); })]);
    this.stats.stoppedAt = Date.now(); this.tasks.clear();
  }
  snapshot() { return { id: this.id, running: this.running, concurrency: this.concurrency, activeLoops: this.tasks.size, stats: { ...this.stats } }; }
}

export default PhoneWorker;
