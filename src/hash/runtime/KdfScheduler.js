'use strict';

import os from 'node:os';
import { AsyncResource } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import {
  HashAbortError,
  HashDeadlineError,
  HashQueueFullError,
  HashQueueTimeoutError,
  HashStateError,
} from '../errors/HashError.js';

const PRIORITY = Object.freeze({ critical: -1, high: 0, normal: 1, low: 2, background: 3 });

class KdfTaskResource extends AsyncResource {
  constructor(operation) { super(`RawNodeHash:${operation || 'kdf'}`); }
  invoke(fn) { return this.runInAsyncScope(fn); }
}

export class KdfScheduler extends EventEmitter {
  constructor(options = {}) {
    super();
    const cpuCount = os.availableParallelism?.() || os.cpus().length || 4;
    this.concurrency = integer(options.concurrency, Math.max(2, Math.min(8, cpuCount)), 1, 128);
    this.maxQueue = integer(options.maxQueue, 2048, 0, 1_000_000);
    this.maxQueuedBytes = integer(options.maxQueuedBytes, 64 * 1024 * 1024, 0, Number.MAX_SAFE_INTEGER);
    this.maxActivePerTenant = integer(options.maxActivePerTenant, this.concurrency, 1, this.concurrency);
    this.queueTimeoutMs = integer(options.queueTimeoutMs, 30_000, 0, 24 * 60 * 60 * 1000);
    this.operationTimeoutMs = integer(options.operationTimeoutMs, 120_000, 0, 24 * 60 * 60 * 1000);

    this.accepting = true;
    this.closing = false;
    this.closed = false;
    this.active = 0;
    this.queuedBytes = 0;
    this.queue = [];
    this.activeTenants = new Map();
    this.activeJobs = new Map();
    this.sequence = 0;
    this.stats = {
      submitted: 0, started: 0, completed: 0, failed: 0, rejected: 0,
      aborted: 0, queueTimeouts: 0, operationTimeouts: 0, discarded: 0,
      maxActiveSeen: 0, maxQueuedSeen: 0, maxQueuedBytesSeen: 0,
    };
  }

  run(task, options = {}) {
    if (!this.accepting) return Promise.reject(new HashStateError('KDF scheduler is not accepting new work'));
    if (typeof task !== 'function') return Promise.reject(new TypeError('KDF task must be a function'));
    if (options.signal?.aborted) return Promise.reject(new HashAbortError('KDF operation aborted before submission'));

    const bytes = integer(options.bytes, 0, 0, Number.MAX_SAFE_INTEGER);
    const tenantId = options.tenantId == null ? null : String(options.tenantId);
    const canStartImmediately = this.active < this.concurrency && (
      !tenantId || (this.activeTenants.get(tenantId) || 0) < this.maxActivePerTenant
    );
    if (!canStartImmediately && (this.queue.length >= this.maxQueue || this.queuedBytes + bytes > this.maxQueuedBytes)) {
      this.stats.rejected++;
      return Promise.reject(new HashQueueFullError('KDF scheduler queue is full', {
        details: { queued: this.queue.length, queuedBytes: this.queuedBytes, maxQueue: this.maxQueue, maxQueuedBytes: this.maxQueuedBytes },
      }));
    }

    this.stats.submitted++;
    return new Promise((resolve, reject) => {
      const job = {
        id: ++this.sequence,
        task,
        resolve,
        reject,
        bytes,
        tenantId,
        priority: PRIORITY[String(options.priority || 'normal')] ?? PRIORITY.normal,
        operation: String(options.operation || 'kdf'),
        signal: options.signal,
        queueTimeoutMs: integer(options.queueTimeoutMs, this.queueTimeoutMs, 0, 24 * 60 * 60 * 1000),
        operationTimeoutMs: integer(options.timeoutMs, this.operationTimeoutMs, 0, 24 * 60 * 60 * 1000),
        queuedAt: Date.now(),
        settled: false,
        queued: false,
        queueTimer: null,
        operationTimer: null,
        abortHandler: null,
        resource: new KdfTaskResource(options.operation),
        controller: new AbortController(),
      };

      job.abortHandler = () => {
        try { job.controller.abort(options.signal?.reason); } catch {}
        if (job.settled) return;
        if (job.queued && this._removeQueued(job)) {
          this.stats.aborted++;
          this._settle(job, 'reject', new HashAbortError('KDF operation aborted while queued'));
          job.resource.emitDestroy();
          this._drain();
          return;
        }
        // Active native crypto cannot always be cancelled; callers are released while
        // the underlying task finishes and its output is discarded.
        this.stats.aborted++;
        this._settle(job, 'reject', new HashAbortError('KDF operation aborted'));
      };
      job.signal?.addEventListener?.('abort', job.abortHandler, { once: true });

      if (this._canStart(job)) this._start(job);
      else this._enqueue(job);
    });
  }

  _enqueue(job) {
    job.queued = true;
    this.queue.push(job);
    this.queue.sort((a, b) => a.priority - b.priority || a.id - b.id);
    this.queuedBytes += job.bytes;
    this.stats.maxQueuedSeen = Math.max(this.stats.maxQueuedSeen, this.queue.length);
    this.stats.maxQueuedBytesSeen = Math.max(this.stats.maxQueuedBytesSeen, this.queuedBytes);
    if (job.queueTimeoutMs > 0) {
      job.queueTimer = setTimeout(() => {
        if (!this._removeQueued(job)) return;
        this.stats.queueTimeouts++;
        this._settle(job, 'reject', new HashQueueTimeoutError('KDF operation timed out in the queue'));
        job.resource.emitDestroy();
        this._drain();
      }, job.queueTimeoutMs);
      job.queueTimer.unref?.();
    }
    this.emit('queued', this.snapshot());
  }

  _canStart(job) {
    if (this.active >= this.concurrency) return false;
    if (!job.tenantId) return true;
    return (this.activeTenants.get(job.tenantId) || 0) < this.maxActivePerTenant;
  }

  _start(job) {
    job.queued = false;
    clearTimeout(job.queueTimer);
    job.queueTimer = null;
    this.active++;
    this.activeJobs.set(job.id, job);
    if (job.tenantId) this.activeTenants.set(job.tenantId, (this.activeTenants.get(job.tenantId) || 0) + 1);
    this.stats.started++;
    this.stats.maxActiveSeen = Math.max(this.stats.maxActiveSeen, this.active);
    this.emit('started', { id: job.id, operation: job.operation, active: this.active, queuedMs: Date.now() - job.queuedAt });

    if (job.operationTimeoutMs > 0) {
      job.operationTimer = setTimeout(() => {
        if (job.settled) return;
        this.stats.operationTimeouts++;
        try { job.controller.abort(new HashDeadlineError('KDF operation exceeded its deadline')); } catch {}
        this._settle(job, 'reject', new HashDeadlineError('KDF operation exceeded its deadline'));
      }, job.operationTimeoutMs);
      job.operationTimer.unref?.();
    }

    Promise.resolve()
      .then(() => job.resource.invoke(() => job.task(job.controller.signal)))
      .then((value) => {
        this.stats.completed++;
        if (!this._settle(job, 'resolve', value)) {
          this.stats.discarded++;
          try { value?.fill?.(0); } catch {}
        }
      }, (error) => {
        this.stats.failed++;
        this._settle(job, 'reject', error);
      })
      .finally(() => {
        clearTimeout(job.operationTimer);
        job.signal?.removeEventListener?.('abort', job.abortHandler);
        job.resource.emitDestroy();
        this.activeJobs.delete(job.id);
        this.active--;
        if (job.tenantId) {
          const count = (this.activeTenants.get(job.tenantId) || 1) - 1;
          if (count <= 0) this.activeTenants.delete(job.tenantId);
          else this.activeTenants.set(job.tenantId, count);
        }
        this.emit('finished', { id: job.id, operation: job.operation, active: this.active });
        this._drain();
        this._maybeClosed();
      });
  }

  _settle(job, method, value) {
    if (job.settled) return false;
    job.settled = true;
    clearTimeout(job.queueTimer);
    clearTimeout(job.operationTimer);
    job.signal?.removeEventListener?.('abort', job.abortHandler);
    job[method](value);
    return true;
  }

  _removeQueued(job) {
    const index = this.queue.indexOf(job);
    if (index < 0) return false;
    this.queue.splice(index, 1);
    this.queuedBytes = Math.max(0, this.queuedBytes - job.bytes);
    job.queued = false;
    clearTimeout(job.queueTimer);
    job.queueTimer = null;
    return true;
  }

  _drain() {
    if (this.closed) return;
    let advanced = true;
    while (this.active < this.concurrency && advanced) {
      advanced = false;
      for (let index = 0; index < this.queue.length; index++) {
        const job = this.queue[index];
        if (!this._canStart(job)) continue;
        this.queue.splice(index, 1);
        this.queuedBytes = Math.max(0, this.queuedBytes - job.bytes);
        job.queued = false;
        this._start(job);
        advanced = true;
        break;
      }
    }
  }

  snapshot() {
    return Object.freeze({
      accepting: this.accepting,
      closing: this.closing,
      closed: this.closed,
      concurrency: this.concurrency,
      active: this.active,
      queued: this.queue.length,
      queuedBytes: this.queuedBytes,
      maxQueue: this.maxQueue,
      maxQueuedBytes: this.maxQueuedBytes,
      activeTenants: this.activeTenants.size,
      activeJobIds: Object.freeze(Array.from(this.activeJobs.keys())),
      stats: Object.freeze({ ...this.stats }),
    });
  }

  async close(options = {}) {
    if (this.closed) return;
    this.accepting = false;
    this.closing = true;
    const drain = options.drain !== false;
    if (!drain) this._rejectQueued(new HashStateError('KDF scheduler closed before task execution'));
    else this._drain();

    const timeoutMs = integer(options.timeoutMs, 30_000, 0, 24 * 60 * 60 * 1000);
    if (this.active === 0 && this.queue.length === 0) {
      this._markClosed();
      return;
    }

    await new Promise((resolve) => {
      let timer = null;
      const done = () => { clearTimeout(timer); this.off('closed', done); resolve(); };
      this.once('closed', done);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const error = new HashStateError('KDF scheduler shutdown deadline exceeded');
          this._rejectQueued(error);
          for (const job of this.activeJobs.values()) {
            try { job.controller.abort(error); } catch {}
            this._settle(job, 'reject', error);
          }
          // Active native crypto may finish later. It remains tracked until its
          // promise settles, and any derived Buffer is securely discarded.
          if (this.active === 0) this._markClosed();
          else {
            this.closing = false;
            this.closed = true;
            this.emit('closed');
          }
          done();
        }, timeoutMs);
        timer.unref?.();
      }
    });
  }

  _rejectQueued(error) {
    for (const job of this.queue.splice(0)) {
      this.queuedBytes = Math.max(0, this.queuedBytes - job.bytes);
      this._settle(job, 'reject', error);
      job.resource.emitDestroy();
    }
    this.queuedBytes = 0;
  }

  _maybeClosed() {
    if (this.closing && this.active === 0 && this.queue.length === 0) this._markClosed();
  }

  _markClosed() {
    if (this.closed) return;
    this.closed = true;
    this.closing = false;
    this.emit('closed');
  }
}

function integer(value, fallback, min, max) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export default KdfScheduler;
