'use strict';

import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import { ConfigLifecycleError } from '../errors/ConfigError.js';
import { estimateBytes } from '../internal/primitives.js';
import { compileSchema } from '../schema/SchemaCompiler.js';

function containsFunction(value, seen = new WeakSet()) {
  if (typeof value === 'function') return true;
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  for (const key of Object.keys(value)) if (containsFunction(value[key], seen)) return true;
  return false;
}

export class ValidationWorkerPool {
  constructor(options = {}) {
    this.size = Math.max(1, Math.min(Number(options.size || Math.min(2, cpus().length || 1)), Number(options.maxSize || 8)));
    this.maxQueued = Math.max(1, Number(options.maxQueued || 256));
    this.maxQueuedBytes = Math.max(1024, Number(options.maxQueuedBytes || 64 * 1024 * 1024));
    this.timeoutMs = Math.max(10, Number(options.timeoutMs || 30_000));
    this.closeTimeoutMs = Math.max(10, Number(options.closeTimeoutMs || 5000));
    this.overflow = options.overflow || 'fallback';
    this.workers = [];
    this.queue = [];
    this.queuedBytes = 0;
    this.nextId = 1;
    this.closed = false;
    this.stats = { submitted: 0, completed: 0, failed: 0, timedOut: 0, fallback: 0, rejected: 0, respawned: 0, maxQueued: 0, maxQueuedBytes: 0 };
  }

  async validate(snapshot, schema, options = {}) {
    if (this.closed) throw new ConfigLifecycleError('Validation worker pool is closed', { code: 'CONFIG_WORKER_POOL_CLOSED' });
    if (containsFunction(schema) || options.worker === false) return this._fallback(snapshot, schema, options);
    const bytes = estimateBytes({ snapshot, schema });
    if (this.queue.length >= this.maxQueued || this.queuedBytes + bytes > this.maxQueuedBytes) {
      if (this.overflow === 'reject') {
        this.stats.rejected += 1;
        throw new ConfigLifecycleError('Validation worker queue is full', { code: 'CONFIG_WORKER_QUEUE_FULL', details: { maxQueued: this.maxQueued, maxQueuedBytes: this.maxQueuedBytes } });
      }
      return this._fallback(snapshot, schema, options);
    }
    this._ensureWorkers();
    this.stats.submitted += 1;
    return new Promise((resolve, reject) => {
      this.queue.push({ id: this.nextId++, snapshot, schema, options, bytes, resolve, reject });
      this.queuedBytes += bytes;
      this.stats.maxQueued = Math.max(this.stats.maxQueued, this.queue.length);
      this.stats.maxQueuedBytes = Math.max(this.stats.maxQueuedBytes, this.queuedBytes);
      this._dispatch();
    });
  }

  _ensureWorkers() {
    while (this.workers.length < this.size) this._spawn();
  }

  _spawn() {
    const worker = new Worker(new URL('./schema-validation-worker.js', import.meta.url), { type: 'module' });
    const slot = { worker, busy: false, job: null, timer: null, closing: false };
    worker.unref?.();
    worker.on('message', (message) => this._complete(slot, message));
    worker.on('error', (error) => this._crash(slot, error));
    worker.on('exit', (code) => { if (!slot.closing && code !== 0) this._crash(slot, new Error(`Validation worker exited with code ${code}`)); });
    this.workers.push(slot);
    return slot;
  }

  _dispatch() {
    if (this.closed) return;
    for (const slot of this.workers) {
      if (slot.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      this.queuedBytes -= job.bytes;
      slot.busy = true;
      slot.job = job;
      slot.timer = setTimeout(() => {
        this.stats.timedOut += 1;
        const error = new ConfigLifecycleError(`Validation worker timed out after ${job.options.timeoutMs || this.timeoutMs}ms`, { code: 'CONFIG_WORKER_TIMEOUT' });
        job.reject(error);
        this._replace(slot);
      }, job.options.timeoutMs || this.timeoutMs);
      slot.timer.unref?.();
      slot.worker.postMessage({ id: job.id, snapshot: job.snapshot, schema: job.schema, options: job.options });
    }
  }

  _complete(slot, message) {
    const job = slot.job;
    if (!job || message?.id !== job.id) return;
    clearTimeout(slot.timer);
    slot.timer = null;
    slot.busy = false;
    slot.job = null;
    if (message.ok) { this.stats.completed += 1; job.resolve(message.result); }
    else { this.stats.failed += 1; const error = new Error(message.error?.message || 'Validation worker failed'); Object.assign(error, message.error || {}); job.reject(error); }
    this._dispatch();
  }

  _crash(slot, error) {
    if (slot.closing) return;
    if (slot.job) { clearTimeout(slot.timer); this.stats.failed += 1; slot.job.reject(error); }
    this._replace(slot);
  }

  _replace(slot) {
    slot.closing = true;
    clearTimeout(slot.timer);
    void slot.worker.terminate().catch(() => {});
    const index = this.workers.indexOf(slot);
    if (index !== -1) this.workers.splice(index, 1);
    if (!this.closed) { this.stats.respawned += 1; this._spawn(); this._dispatch(); }
  }

  async _fallback(snapshot, schema, options) {
    this.stats.fallback += 1;
    return compileSchema(schema, options).validate(snapshot, { ...options, throw: false });
  }

  snapshot() { return { size: this.size, workers: this.workers.length, busy: this.workers.filter((slot) => slot.busy).length, queued: this.queue.length, queuedBytes: this.queuedBytes, closed: this.closed, stats: { ...this.stats } }; }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const error = new ConfigLifecycleError('Validation worker pool closed', { code: 'CONFIG_WORKER_POOL_CLOSED' });
    for (const job of this.queue.splice(0)) job.reject(error);
    this.queuedBytes = 0;
    const workers = this.workers.splice(0);
    await Promise.all(workers.map(async (slot) => {
      slot.closing = true;
      clearTimeout(slot.timer);
      if (slot.job) slot.job.reject(error);
      await Promise.race([slot.worker.terminate().catch(() => {}), new Promise((resolve) => { const timer = setTimeout(resolve, this.closeTimeoutMs); timer.unref?.(); })]);
    }));
  }
}

export default ValidationWorkerPool;
