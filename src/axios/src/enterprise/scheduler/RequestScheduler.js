'use strict';

import { HttpAbortError, HttpQueueFullError, HttpTimeoutError, HttpClosedError } from '../errors/index.js';

export class RequestScheduler {
  constructor(options = {}) {
    this.maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 512);
    this.maxConcurrentPerOrigin = Math.max(1, Number(options.maxConcurrentPerOrigin) || 128);
    this.maxQueued = Math.max(1, Number(options.maxQueued) || 10_000);
    this.maxQueuedBytes = Math.max(1, Number(options.maxQueuedBytes) || 128 * 1024 * 1024);
    this.queueTimeoutMs = Math.max(0, Number(options.queueTimeoutMs) || 0);
    this.overflow = options.overflow || 'reject';
    this.active = 0;
    this.activeByOrigin = new Map();
    this.queue = [];
    this.queuedBytes = 0;
    this.sequence = 0;
    this.closed = false;
    this.stats = { admitted: 0, queued: 0, rejected: 0, aborted: 0, timedOut: 0, completed: 0, maxActive: 0, maxQueued: 0 };
  }

  run(origin, task, options = {}) {
    if (this.closed) return Promise.reject(new HttpClosedError());
    if (typeof task !== 'function') return Promise.reject(new TypeError('Scheduler task must be a function.'));
    const key = String(origin || 'default');
    const weight = Math.max(0, Number(options.weight) || 0);
    const signal = options.signal;
    if (signal?.aborted) return Promise.reject(signal.reason instanceof Error ? signal.reason : new HttpAbortError());
    if (this._canRun(key)) return this._start(key, task);
    return this._enqueue(key, task, { ...options, weight });
  }

  _canRun(origin) { return this.active < this.maxConcurrent && (this.activeByOrigin.get(origin) || 0) < this.maxConcurrentPerOrigin; }

  _start(origin, task, queued = null) {
    this.active++;
    this.activeByOrigin.set(origin, (this.activeByOrigin.get(origin) || 0) + 1);
    this.stats.admitted++;
    this.stats.maxActive = Math.max(this.stats.maxActive, this.active);
    const promise = Promise.resolve().then(task);
    return promise.finally(() => {
      this.active--;
      const count = (this.activeByOrigin.get(origin) || 1) - 1;
      if (count <= 0) this.activeByOrigin.delete(origin); else this.activeByOrigin.set(origin, count);
      this.stats.completed++;
      queued?.cleanup?.();
      this._drain();
    });
  }

  _enqueue(origin, task, options) {
    if (this.queue.length >= this.maxQueued || this.queuedBytes + options.weight > this.maxQueuedBytes) {
      if (this.overflow === 'drop-oldest' && this.queue.length) this._rejectEntry(this.queue.shift(), new HttpQueueFullError('HTTP queue evicted the oldest request.', { code: 'HTTP_QUEUE_EVICTED' }));
      else if (this.overflow === 'drop-newest') return Promise.reject(new HttpQueueFullError('HTTP queue dropped the newest request.', { code: 'HTTP_QUEUE_DROPPED' }));
      else { this.stats.rejected++; return Promise.reject(new HttpQueueFullError()); }
    }
    return new Promise((resolve, reject) => {
      const entry = {
        origin,
        task,
        resolve,
        reject,
        priority: Number(options.priority) || 0,
        sequence: ++this.sequence,
        weight: options.weight,
        signal: options.signal,
        timer: null,
        cleanup: null,
      };
      const onAbort = () => {
        if (!this._remove(entry)) return;
        this.stats.aborted++;
        reject(entry.signal.reason instanceof Error ? entry.signal.reason : new HttpAbortError());
      };
      entry.cleanup = () => {
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = null;
        entry.signal?.removeEventListener?.('abort', onAbort);
      };
      entry.signal?.addEventListener?.('abort', onAbort, { once: true });
      const timeout = Number(options.queueTimeoutMs ?? this.queueTimeoutMs) || 0;
      if (timeout > 0) {
        entry.timer = setTimeout(() => {
          if (!this._remove(entry)) return;
          this.stats.timedOut++;
          reject(new HttpTimeoutError(`HTTP queue timeout after ${timeout}ms.`, { code: 'HTTP_QUEUE_TIMEOUT', phase: 'queue' }));
        }, timeout);
        entry.timer.unref?.();
      }
      this.queue.push(entry);
      this.queue.sort((left, right) => right.priority - left.priority || left.sequence - right.sequence);
      this.queuedBytes += entry.weight;
      this.stats.queued++;
      this.stats.maxQueued = Math.max(this.stats.maxQueued, this.queue.length);
    });
  }

  _remove(entry) {
    const index = this.queue.indexOf(entry);
    if (index < 0) return false;
    this.queue.splice(index, 1);
    this.queuedBytes -= entry.weight;
    entry.cleanup?.();
    return true;
  }

  _rejectEntry(entry, error) {
    if (!entry) return;
    this.queuedBytes -= entry.weight;
    entry.cleanup?.();
    entry.reject(error);
    this.stats.rejected++;
  }

  _drain() {
    if (this.closed || !this.queue.length) return;
    for (let index = 0; index < this.queue.length;) {
      const entry = this.queue[index];
      if (!this._canRun(entry.origin)) { index++; continue; }
      this.queue.splice(index, 1);
      this.queuedBytes -= entry.weight;
      entry.cleanup?.();
      this._start(entry.origin, entry.task).then(entry.resolve, entry.reject);
      if (this.active >= this.maxConcurrent) break;
    }
  }

  close(options = {}) {
    this.closed = true;
    const error = new HttpClosedError('HTTP scheduler is closed.');
    for (const entry of this.queue.splice(0)) this._rejectEntry(entry, error);
    this.queuedBytes = 0;
    return options.abortActive === true ? false : true;
  }

  snapshot() {
    return {
      closed: this.closed,
      active: this.active,
      queued: this.queue.length,
      queuedBytes: this.queuedBytes,
      maxConcurrent: this.maxConcurrent,
      maxConcurrentPerOrigin: this.maxConcurrentPerOrigin,
      maxQueued: this.maxQueued,
      maxQueuedBytes: this.maxQueuedBytes,
      origins: Object.fromEntries(this.activeByOrigin),
      stats: { ...this.stats },
    };
  }
}
