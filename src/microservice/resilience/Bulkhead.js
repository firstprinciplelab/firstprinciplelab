'use strict';

import { BulkheadRejectedError } from '../errors/MicroserviceError.js';

/**
 * Bounded concurrency gate with an O(1) removable FIFO wait queue.
 *
 * Queue entries are intrusive doubly linked nodes. Timeout and AbortSignal
 * cancellation therefore never scan or splice a request-volume array.
 */
export class Bulkhead {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent ?? 256));
    this.maxQueued = Math.max(0, Number(options.maxQueued ?? 1_024));
    this.queueTimeoutMs = Math.max(0, Number(options.queueTimeoutMs ?? 5_000));
    this.active = 0;
    this.head = null;
    this.tail = null;
    this.queueLength = 0;
    this.closed = false;
    this.stats = { admitted: 0, queued: 0, rejected: 0, timedOut: 0, completed: 0, aborted: 0 };
  }

  async execute(work, options = {}) {
    if (!this.enabled) return await work();
    if (this.closed) throw new BulkheadRejectedError('Microservice bulkhead is closed.');
    const release = await this.acquire(options);
    try { return await work(); }
    finally { release(); }
  }

  acquire(options = {}) {
    if (this.closed) return Promise.reject(new BulkheadRejectedError('Microservice bulkhead is closed.'));
    if (this.active < this.maxConcurrent) {
      this.active++;
      this.stats.admitted++;
      return Promise.resolve(this.releaseHandle());
    }
    if (this.queueLength >= this.maxQueued) {
      this.stats.rejected++;
      return Promise.reject(new BulkheadRejectedError('Microservice bulkhead queue is full.'));
    }

    this.stats.queued++;
    return new Promise((resolve, reject) => {
      const entry = {
        resolve,
        reject,
        timer: null,
        signal: options.signal || null,
        abort: null,
        previous: null,
        next: null,
        queued: false,
        settled: false,
      };

      if (entry.signal?.aborted) {
        this.stats.aborted++;
        entry.settled = true;
        reject(abortError(entry.signal));
        return;
      }

      this.enqueue(entry);
      const timeoutMs = Number(options.queueTimeoutMs ?? this.queueTimeoutMs);
      if (timeoutMs > 0) {
        entry.timer = setTimeout(() => {
          if (!this.remove(entry)) return;
          entry.settled = true;
          this.stats.timedOut++;
          reject(new BulkheadRejectedError('Microservice bulkhead queue timeout.'));
        }, timeoutMs);
        if (options.ref === false) entry.timer.unref?.();
      }

      if (entry.signal) {
        entry.abort = () => {
          if (!this.remove(entry)) return;
          entry.settled = true;
          this.stats.aborted++;
          reject(abortError(entry.signal));
        };
        entry.signal.addEventListener('abort', entry.abort, { once: true });
      }
    });
  }

  release() {
    if (this.active > 0) {
      this.active--;
      this.stats.completed++;
    }
    const entry = this.dequeue();
    if (!entry) return;
    this.cleanup(entry);
    entry.settled = true;
    this.active++;
    this.stats.admitted++;
    entry.resolve(this.releaseHandle());
  }

  releaseHandle() {
    let released = false;
    return () => {
      if (released) return false;
      released = true;
      this.release();
      return true;
    };
  }

  enqueue(entry) {
    entry.queued = true;
    entry.previous = this.tail;
    entry.next = null;
    if (this.tail) this.tail.next = entry;
    else this.head = entry;
    this.tail = entry;
    this.queueLength++;
  }

  dequeue() {
    const entry = this.head;
    if (!entry) return null;
    this.unlink(entry);
    return entry;
  }

  remove(entry) {
    if (!entry?.queued || entry.settled) return false;
    this.unlink(entry);
    this.cleanup(entry);
    return true;
  }

  unlink(entry) {
    if (!entry?.queued) return false;
    if (entry.previous) entry.previous.next = entry.next;
    else this.head = entry.next;
    if (entry.next) entry.next.previous = entry.previous;
    else this.tail = entry.previous;
    entry.previous = null;
    entry.next = null;
    entry.queued = false;
    this.queueLength = Math.max(0, this.queueLength - 1);
    return true;
  }

  cleanup(entry) {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    entry.signal?.removeEventListener?.('abort', entry.abort);
    entry.abort = null;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      closed: this.closed,
      active: this.active,
      queued: this.queueLength,
      maxConcurrent: this.maxConcurrent,
      maxQueued: this.maxQueued,
      stats: { ...this.stats },
    };
  }

  close(error = new BulkheadRejectedError('Microservice bulkhead closed.')) {
    if (this.closed) return;
    this.closed = true;
    let entry = this.head;
    this.head = null;
    this.tail = null;
    this.queueLength = 0;
    while (entry) {
      const next = entry.next;
      entry.previous = null;
      entry.next = null;
      entry.queued = false;
      if (!entry.settled) {
        this.cleanup(entry);
        entry.settled = true;
        entry.reject(error);
      }
      entry = next;
    }
  }
}

function abortError(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : new BulkheadRejectedError('Microservice bulkhead wait aborted.');
}

export default Bulkhead;
