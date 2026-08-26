'use strict';

import { randomUUID } from 'node:crypto';
import {
  PaymentAbortError,
  QueueOverloadedError,
} from '../errors/PaymentError.mjs';
import { byteLength } from '../support/stable.mjs';

export class MemoryPaymentQueue {
  constructor(options = {}) {
    if (typeof options === 'number') options = { concurrency: options };
    this.concurrency = Math.max(1, Number(options.concurrency ?? 8));
    this.maxPending = Math.max(0, Number(options.maxPending ?? 10_000));
    this.maxPendingBytes = Math.max(1, Number(options.maxPendingBytes ?? 64 * 1024 * 1024));
    this.defaultTimeoutMs = Math.max(0, Number(options.defaultTimeoutMs ?? 60_000));
    this.overflow = options.overflow || 'reject';
    this.metrics = options.metrics || null;
    this.pending = [];
    this.pendingBytes = 0;
    this.active = 0;
    this.accepting = true;
    this.closed = false;
    this.drainWaiters = new Set();
    this.wakeTimer = null;
    this.stats = {
      enqueued: 0,
      completed: 0,
      failed: 0,
      rejected: 0,
      cancelled: 0,
      timedOut: 0,
      maxPendingSeen: 0,
      maxActiveSeen: 0,
    };
  }

  enqueue(job, options = {}) {
    if (typeof job !== 'function') return Promise.reject(new TypeError('Payment queue jobs must be functions.'));
    if (!this.accepting || this.closed) return Promise.reject(new QueueOverloadedError('Payment queue is closed.'));
    if (options.signal?.aborted) return Promise.reject(options.signal.reason || new PaymentAbortError());

    const size = Math.max(1, Number(options.bytes || byteLength(options.payload || options.metadata || {})));
    if (this.#capacityExceeded(size)) {
      if (this.overflow === 'drop-oldest' && this.pending.length) this.#dropOldest();
      else {
        this.stats.rejected++;
        this.#publishMetrics();
        return Promise.reject(new QueueOverloadedError(undefined, { details: this.snapshot() }));
      }
    }

    return new Promise((resolve, reject) => {
      const item = {
        id: options.id || randomUUID(),
        job,
        resolve,
        reject,
        size,
        priority: Number(options.priority || 0),
        createdAt: Date.now(),
        availableAt: Date.now() + Math.max(0, Number(options.delayMs || 0)),
        timeoutMs: options.timeoutMs ?? this.defaultTimeoutMs,
        signal: options.signal || null,
        onAbort: null,
        settled: false,
      };
      if (item.signal) {
        item.onAbort = () => {
          const index = this.pending.indexOf(item);
          if (index !== -1) {
            this.pending.splice(index, 1);
            this.pendingBytes -= item.size;
            this.stats.cancelled++;
            item.settled = true;
            item.reject(item.signal.reason || new PaymentAbortError());
            this.#publishMetrics();
            this.#notifyDrain();
          }
        };
        item.signal.addEventListener('abort', item.onAbort, { once: true });
      }

      this.pending.push(item);
      this.pending.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
      this.pendingBytes += size;
      this.stats.enqueued++;
      this.stats.maxPendingSeen = Math.max(this.stats.maxPendingSeen, this.pending.length);
      this.#publishMetrics();
      this.#schedule();
    });
  }

  drain(options = {}) {
    if (this.active === 0 && this.pending.length === 0) return Promise.resolve(true);
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null };
      const timeoutMs = Math.max(0, Number(options.timeoutMs || 0));
      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          this.drainWaiters.delete(waiter);
          reject(new QueueOverloadedError('Payment queue drain timed out.', {
            code: 'PAYMENT_QUEUE_DRAIN_TIMEOUT',
            details: this.snapshot(),
          }));
        }, timeoutMs);
      }
      this.drainWaiters.add(waiter);
    });
  }

  async close(options = {}) {
    if (this.closed) return;
    this.accepting = false;
    clearTimeout(this.wakeTimer);
    this.wakeTimer = null;

    if (options.drain === false) {
      for (const item of this.pending.splice(0)) {
        item.signal?.removeEventListener?.('abort', item.onAbort);
        item.settled = true;
        item.reject(new QueueOverloadedError('Payment queue closed before the job started.'));
      }
      this.pendingBytes = 0;
    } else {
      this.#schedule(true);
      await this.drain({ timeoutMs: options.timeoutMs || 0 });
    }

    this.closed = true;
    this.#publishMetrics();
  }

  snapshot() {
    return {
      driver: 'memory',
      active: this.active,
      pending: this.pending.length,
      pendingBytes: this.pendingBytes,
      concurrency: this.concurrency,
      maxPending: this.maxPending,
      maxPendingBytes: this.maxPendingBytes,
      accepting: this.accepting,
      closed: this.closed,
      stats: { ...this.stats },
    };
  }

  #capacityExceeded(size) {
    return this.pending.length >= this.maxPending || this.pendingBytes + size > this.maxPendingBytes;
  }

  #schedule(duringClose = false) {
    clearTimeout(this.wakeTimer);
    this.wakeTimer = null;
    while ((this.accepting || duringClose) && this.active < this.concurrency && this.pending.length) {
      const now = Date.now();
      const index = this.pending.findIndex((item) => item.availableAt <= now);
      if (index === -1) {
        const waitMs = Math.max(1, Math.min(...this.pending.map((item) => item.availableAt - now)));
        this.wakeTimer = setTimeout(() => this.#schedule(duringClose || !this.accepting), waitMs);
        return;
      }
      const [item] = this.pending.splice(index, 1);
      this.pendingBytes -= item.size;
      item.signal?.removeEventListener?.('abort', item.onAbort);
      this.#run(item, duringClose || !this.accepting);
    }
    this.#publishMetrics();
    this.#notifyDrain();
  }

  #run(item, duringClose) {
    this.active++;
    this.stats.maxActiveSeen = Math.max(this.stats.maxActiveSeen, this.active);
    const controller = new AbortController();
    const forwardAbort = () => controller.abort(item.signal?.reason || new PaymentAbortError());
    item.signal?.addEventListener?.('abort', forwardAbort, { once: true });
    let timeout;

    if (item.timeoutMs > 0) {
      timeout = setTimeout(() => {
        if (item.settled) return;
        item.settled = true;
        this.stats.timedOut++;
        controller.abort(new QueueOverloadedError('Payment queue job exceeded its deadline.', {
          code: 'PAYMENT_QUEUE_JOB_TIMEOUT',
          details: { jobId: item.id },
        }));
        item.reject(controller.signal.reason);
        this.#publishMetrics();
      }, item.timeoutMs);
    }

    Promise.resolve()
      .then(() => item.job({ id: item.id, signal: controller.signal }))
      .then((result) => {
        if (item.settled) return;
        item.settled = true;
        this.stats.completed++;
        item.resolve(result);
      }, (error) => {
        if (item.settled) return;
        item.settled = true;
        this.stats.failed++;
        item.reject(error);
      })
      .finally(() => {
        clearTimeout(timeout);
        item.signal?.removeEventListener?.('abort', forwardAbort);
        this.active--;
        this.#publishMetrics();
        queueMicrotask(() => this.#schedule(duringClose || !this.accepting));
      });
  }

  #dropOldest() {
    const item = this.pending.at(-1);
    if (!item) return;
    this.pending.pop();
    this.pendingBytes -= item.size;
    item.signal?.removeEventListener?.('abort', item.onAbort);
    item.settled = true;
    item.reject(new QueueOverloadedError('Payment queue dropped a pending job.'));
    this.stats.rejected++;
  }

  #notifyDrain() {
    if (this.active !== 0 || this.pending.length !== 0) return;
    for (const waiter of this.drainWaiters) {
      clearTimeout(waiter.timer);
      waiter.resolve(true);
    }
    this.drainWaiters.clear();
  }

  #publishMetrics() {
    this.metrics?.gauge?.('queue_active', this.active);
    this.metrics?.gauge?.('queue_pending', this.pending.length);
    this.metrics?.gauge?.('queue_pending_bytes', this.pendingBytes);
  }
}

export default MemoryPaymentQueue;
