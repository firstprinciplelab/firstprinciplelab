'use strict';

// src/session/commit-queue.js
// Bounded global commit admission and graceful drain for after-response writes.

import { SessionBackpressureError } from './errors.js';

export class SessionCommitQueue {
  constructor(options = {}) {
    this.maxInFlight = positive(options.maxInFlight, 1024);
    this.maxQueued = nonNegative(options.maxQueued, 10_000);
    this.maxQueuedBytes = positive(options.maxQueuedBytes, 64 * 1024 * 1024);
    this.overflow = options.overflow || 'drop-touch';
    this.closed = false;
    this.inFlight = 0;
    this.queuedBytes = 0;
    this.queue = [];
    this.waiters = new Set();
    this.metrics = {
      submitted: 0,
      completed: 0,
      failed: 0,
      rejected: 0,
      dropped: 0,
      highWaterQueued: 0,
      highWaterBytes: 0,
      highWaterInFlight: 0,
    };
  }

  run(task, options = {}) { return this.submit(task, options); }

  submit(task, options = {}) {
    if (typeof task !== 'function') return Promise.reject(new TypeError('SessionCommitQueue.submit(task) requires a function.'));
    if (this.closed) return Promise.reject(new SessionBackpressureError('Session commit queue is closed.', { code: 'SESSION_COMMIT_QUEUE_CLOSED' }));

    const item = {
      task,
      bytes: Math.max(0, Number(options.bytes) || 0),
      essential: options.essential !== false,
      kind: options.kind || 'write',
      resolve: null,
      reject: null,
    };

    this.metrics.submitted++;
    if (this.inFlight < this.maxInFlight) return this._start(item);

    if (!this._admit(item)) {
      if (!item.essential && this.overflow === 'drop-touch') {
        this.metrics.dropped++;
        return Promise.resolve({ ok: false, dropped: true, reason: 'backpressure' });
      }
      this.metrics.rejected++;
      return Promise.reject(new SessionBackpressureError('Session commit queue is at capacity.', {
        details: this.stats(),
      }));
    }

    return new Promise((resolve, reject) => {
      item.resolve = resolve;
      item.reject = reject;
      this.queue.push(item);
      this.queuedBytes += item.bytes;
      this.metrics.highWaterQueued = Math.max(this.metrics.highWaterQueued, this.queue.length);
      this.metrics.highWaterBytes = Math.max(this.metrics.highWaterBytes, this.queuedBytes);
    });
  }

  _admit(item) {
    const fits = this.queue.length < this.maxQueued && this.queuedBytes + item.bytes <= this.maxQueuedBytes;
    if (fits) return true;
    if (this.overflow !== 'drop-oldest') return false;

    const index = this.queue.findIndex((queued) => queued.essential === false);
    if (index === -1) return false;
    const [dropped] = this.queue.splice(index, 1);
    this.queuedBytes -= dropped.bytes;
    this.metrics.dropped++;
    dropped.resolve?.({ ok: false, dropped: true, reason: 'drop-oldest' });
    return this.queue.length < this.maxQueued && this.queuedBytes + item.bytes <= this.maxQueuedBytes;
  }

  _start(item) {
    this.inFlight++;
    this.metrics.highWaterInFlight = Math.max(this.metrics.highWaterInFlight, this.inFlight);
    const promise = Promise.resolve().then(item.task);
    promise.then(
      (value) => { this.metrics.completed++; item.resolve?.(value); },
      (error) => { this.metrics.failed++; item.reject?.(error); },
    ).finally(() => {
      this.inFlight--;
      this._pump();
      this._notifyDrain();
    });
    return item.resolve ? promise : promise;
  }

  _pump() {
    while (this.inFlight < this.maxInFlight && this.queue.length) {
      const item = this.queue.shift();
      this.queuedBytes -= item.bytes;
      this._start(item).catch(() => {});
    }
  }

  _notifyDrain() {
    if (this.inFlight !== 0 || this.queue.length !== 0) return;
    for (const resolve of this.waiters) resolve(true);
    this.waiters.clear();
  }

  drain(options = {}) {
    if (this.inFlight === 0 && this.queue.length === 0) return Promise.resolve(true);
    const timeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
    return new Promise((resolve) => {
      let timer = null;
      const done = (value) => {
        if (timer) clearTimeout(timer);
        this.waiters.delete(done);
        resolve(value);
      };
      this.waiters.add(done);
      if (timeoutMs > 0) {
        timer = setTimeout(() => done(false), timeoutMs);
        timer.unref?.();
      }
    });
  }

  async close(options = {}) {
    this.closed = true;
    // Closing stops new admission, but all already-admitted work must still run.
    this._pump();
    const drained = await this.drain(options);
    if (!drained && options.rejectQueued !== false) {
      const error = new SessionBackpressureError('Session commit queue closed before all queued commits drained.', { code: 'SESSION_COMMIT_DRAIN_TIMEOUT' });
      for (const item of this.queue.splice(0)) item.reject?.(error);
      this.queuedBytes = 0;
    }
    return drained;
  }

  stats() {
    return {
      closed: this.closed,
      inFlight: this.inFlight,
      queued: this.queue.length,
      queuedBytes: this.queuedBytes,
      maxInFlight: this.maxInFlight,
      maxQueued: this.maxQueued,
      maxQueuedBytes: this.maxQueuedBytes,
      overflow: this.overflow,
      metrics: { ...this.metrics },
    };
  }
}

function positive(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}
function nonNegative(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

export default SessionCommitQueue;
