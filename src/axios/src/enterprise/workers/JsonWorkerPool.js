'use strict';

import { Worker } from 'node:worker_threads';
import { HttpAbortError, HttpQueueFullError, HttpTimeoutError, HttpWorkerError } from '../errors/index.js';

export class JsonWorkerPool {
  constructor(options = {}) {
    this.options = {
      enabled: options.enabled === true,
      size: Math.max(1, Number(options.size) || 1),
      maxQueued: Math.max(1, Number(options.maxQueued) || 128),
      maxQueuedBytes: Math.max(1, Number(options.maxQueuedBytes) || 64 * 1024 * 1024),
      timeoutMs: Math.max(1, Number(options.timeoutMs) || 30_000),
      closeTimeoutMs: Math.max(1, Number(options.closeTimeoutMs) || 5_000),
      respawn: options.respawn !== false,
    };
    this.workers = [];
    this.queue = [];
    this.jobs = new Map();
    this.queuedBytes = 0;
    this.sequence = 0;
    this.closed = false;
    this.stats = { submitted: 0, completed: 0, failed: 0, timedOut: 0, aborted: 0, rejected: 0, respawned: 0 };
    if (this.options.enabled) for (let index = 0; index < this.options.size; index++) this._spawn();
  }

  parse(buffer, options = {}) { return this._submit('parse', Buffer.from(buffer), options); }
  stringify(value, options = {}) { return this._submit('stringify', value, options); }

  _submit(operation, value, options) {
    if (!this.options.enabled) return operation === 'parse' ? Promise.resolve(JSON.parse(Buffer.from(value).toString('utf8'))) : Promise.resolve(JSON.stringify(value));
    if (this.closed) return Promise.reject(new HttpWorkerError('JSON worker pool is closed.', { code: 'HTTP_WORKER_CLOSED' }));
    const bytes = operation === 'parse' ? Buffer.byteLength(value) : estimate(value);
    if (this.queue.length >= this.options.maxQueued || this.queuedBytes + bytes > this.options.maxQueuedBytes) {
      this.stats.rejected++;
      return Promise.reject(new HttpQueueFullError('JSON worker queue is full.', { code: 'HTTP_WORKER_QUEUE_FULL' }));
    }
    if (options.signal?.aborted) return Promise.reject(options.signal.reason instanceof Error ? options.signal.reason : new HttpAbortError());
    return new Promise((resolve, reject) => {
      const job = { id: ++this.sequence, operation, value, bytes, resolve, reject, signal: options.signal, timer: null, worker: null, onAbort: null };
      job.onAbort = () => this._cancel(job, job.signal.reason instanceof Error ? job.signal.reason : new HttpAbortError());
      job.signal?.addEventListener?.('abort', job.onAbort, { once: true });
      this.queue.push(job);
      this.queuedBytes += bytes;
      this.stats.submitted++;
      this._drain();
    });
  }

  _spawn() {
    const worker = new Worker(new URL('./json-worker.js', import.meta.url));
    const state = { worker, busy: false, job: null, failed: false };
    worker.on('message', (message) => this._complete(state, message));
    worker.on('error', (error) => this._workerFailed(state, error));
    worker.on('exit', (code) => { if (code !== 0 && !state.failed) this._workerFailed(state, new HttpWorkerError(`JSON worker exited with code ${code}.`, { code: 'HTTP_WORKER_EXIT' })); });
    this.workers.push(state);
    return state;
  }

  _drain() {
    if (this.closed) return;
    for (const state of this.workers) {
      if (state.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      this.queuedBytes -= job.bytes;
      state.busy = true;
      state.job = job;
      job.worker = state;
      this.jobs.set(job.id, job);
      job.timer = setTimeout(() => { this.stats.timedOut++; this._cancel(job, new HttpTimeoutError('JSON worker job timed out.', { code: 'HTTP_WORKER_TIMEOUT', phase: 'worker' })); }, this.options.timeoutMs);
      job.timer.unref?.();
      if (job.operation === 'parse') {
        const copy = Uint8Array.from(job.value);
        state.worker.postMessage({ id: job.id, operation: job.operation, value: copy }, [copy.buffer]);
      } else state.worker.postMessage({ id: job.id, operation: job.operation, value: job.value });
    }
  }

  _complete(state, message) {
    const job = this.jobs.get(message.id);
    if (!job) return;
    this._cleanupJob(job);
    state.busy = false;
    state.job = null;
    if (message.ok) { this.stats.completed++; job.resolve(message.result); }
    else { this.stats.failed++; job.reject(new HttpWorkerError(message.error?.message || 'JSON worker failed.', { code: 'HTTP_WORKER_OPERATION_FAILED', details: message.error })); }
    this._drain();
  }

  _cancel(job, error) {
    const queuedIndex = this.queue.indexOf(job);
    if (queuedIndex >= 0) { this.queue.splice(queuedIndex, 1); this.queuedBytes -= job.bytes; }
    if (this.jobs.has(job.id)) this.jobs.delete(job.id);
    if (job.worker) { job.worker.busy = false; job.worker.job = null; }
    this._cleanupJob(job);
    this.stats.aborted++;
    job.reject(error);
    this._drain();
  }

  _workerFailed(state, error) {
    if (state.failed) return;
    state.failed = true;
    const index = this.workers.indexOf(state);
    if (index >= 0) this.workers.splice(index, 1);
    if (state.job) {
      const job = state.job;
      this.jobs.delete(job.id);
      this._cleanupJob(job);
      this.stats.failed++;
      job.reject(error instanceof Error ? error : new HttpWorkerError(String(error)));
    }
    if (!this.closed && this.options.respawn) { this.stats.respawned++; this._spawn(); this._drain(); }
  }

  _cleanupJob(job) {
    if (job.timer) clearTimeout(job.timer);
    job.timer = null;
    job.signal?.removeEventListener?.('abort', job.onAbort);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const error = new HttpWorkerError('JSON worker pool is closing.', { code: 'HTTP_WORKER_CLOSED' });
    for (const job of this.queue.splice(0)) { this._cleanupJob(job); job.reject(error); }
    for (const job of this.jobs.values()) { this._cleanupJob(job); job.reject(error); }
    this.jobs.clear();
    this.queuedBytes = 0;
    await Promise.allSettled(this.workers.map(({ worker }) => worker.terminate()));
    this.workers = [];
  }

  snapshot() { return { enabled: this.options.enabled, closed: this.closed, workers: this.workers.length, busy: this.workers.filter((state) => state.busy).length, queued: this.queue.length, queuedBytes: this.queuedBytes, failed: this.stats.failed, stats: { ...this.stats } }; }
}

function estimate(value) { try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 1024; } }
