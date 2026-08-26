"use strict";

const { sleep } = require('../support/utilities.cjs');

class PhoneWorker {
  constructor(store, handler, options = {}) {
    if (!store || typeof handler !== 'function') throw new TypeError('PhoneWorker requires a queue store and handler.');
    this.store = store;
    this.handler = handler;
    this.options = { concurrency: 8, pollIntervalMs: 100, leaseMs: 30_000, owner: `phone-worker:${process.pid}`, ...options };
    this.running = false;
    this.controller = null;
    this.loopPromise = null;
  }

  start() {
    if (this.running) return this;
    this.running = true;
    this.controller = new AbortController();
    this.loopPromise = this._loop(this.controller.signal);
    return this;
  }

  async _loop(signal) {
    while (this.running && !signal.aborted) {
      const count = await this.runOnce({ signal });
      if (!count) {
        try { await sleep(this.options.pollIntervalMs, signal); } catch { break; }
      }
    }
  }

  async runOnce(options = {}) {
    const jobs = await this.store.claim({ limit: this.options.concurrency, owner: this.options.owner, leaseMs: this.options.leaseMs });
    await Promise.all(jobs.map((job) => this._handle(job, options.signal)));
    return jobs.length;
  }

  async _handle(job, signal) {
    try {
      await this.handler(job.payload, { job, signal });
      await this.store.ack(job.streamId || job.id, this.options.owner);
    } catch (error) {
      await this.store.fail(job.streamId || job.id, error, { delayMs: retryDelay(job.attempts || 0) });
    }
  }

  async stop() {
    if (!this.running) return;
    this.running = false;
    this.controller?.abort?.();
    try { await this.loopPromise; } catch {}
    this.loopPromise = null;
  }

  snapshot() { return { running: this.running, owner: this.options.owner, concurrency: this.options.concurrency, store: this.store.snapshot?.() || null }; }
}

function retryDelay(attempts) { return Math.min(60_000, 500 * Math.pow(2, Math.max(0, attempts))); }
module.exports = { PhoneWorker };
