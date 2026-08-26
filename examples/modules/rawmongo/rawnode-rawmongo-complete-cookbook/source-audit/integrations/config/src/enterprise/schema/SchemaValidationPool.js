'use strict';

import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { ConfigError } from '../errors/ConfigError.js';
import { schemaContainsFunctions, validateSchemaSnapshot } from './SchemaCompiler.js';

function abortError() {
  const error = new ConfigError('Configuration validation aborted', { code: 'CONFIG_VALIDATION_ABORTED', stage: 'validate' });
  error.name = 'AbortError';
  return error;
}

export class SchemaValidationPool {
  constructor(options = {}) {
    const available = Math.max(1, (os.availableParallelism?.() || os.cpus().length || 2) - 1);
    this.options = {
      size: Math.max(1, Math.min(available, Number(options.size) || Math.min(2, available))),
      maxQueued: Math.max(1, Number(options.maxQueued) || 128),
      maxQueuedBytes: Math.max(1024, Number(options.maxQueuedBytes) || 64 * 1024 * 1024),
      maxJobBytes: Math.max(1024, Number(options.maxJobBytes) || 32 * 1024 * 1024),
      timeoutMs: Math.max(1, Number(options.timeoutMs) || 30_000),
      closeTimeoutMs: Math.max(1, Number(options.closeTimeoutMs) || 5_000),
      fallbackToMain: options.fallbackToMain !== false,
    };
    this.workers = [];
    this.queue = [];
    this.jobs = new Map();
    this.nextId = 1;
    this.queuedBytes = 0;
    this.activeBytes = 0;
    this.closed = false;
    this.metrics = { submitted: 0, completed: 0, failed: 0, timedOut: 0, aborted: 0, rejected: 0, mainThreadFallbacks: 0, respawned: 0 };
  }

  _ensureWorkers() {
    if (this.closed) throw new ConfigError('Schema validation pool is closed', { code: 'CONFIG_VALIDATION_POOL_CLOSED', stage: 'validate' });
    while (this.workers.length < this.options.size) this._spawn();
  }

  _spawn() {
    const record = { worker: new Worker(new URL('./validation-worker.js', import.meta.url), { type: 'module', execArgv: process.execArgv.filter((arg) => !String(arg).startsWith('--input-type')) }), busy: false, jobId: null };
    record.worker.on('message', (message) => this._onMessage(record, message));
    record.worker.on('error', (error) => this._onWorkerFailure(record, error));
    record.worker.on('exit', (code) => {
      if (!this.closed && code !== 0) this._onWorkerFailure(record, new Error(`Schema validation worker exited with code ${code}`));
      this.workers = this.workers.filter((entry) => entry !== record);
      if (!this.closed && this.workers.length < this.options.size) { this.metrics.respawned += 1; this._spawn(); this._drain(); }
    });
    record.worker.unref?.();
    this.workers.push(record);
  }

  validate(snapshot, schema, options = {}) {
    if (schemaContainsFunctions(schema) || options.worker === false) {
      this.metrics.mainThreadFallbacks += 1;
      return Promise.resolve().then(() => validateSchemaSnapshot(snapshot, schema, options));
    }
    let payloadBytes;
    try { payloadBytes = Buffer.byteLength(JSON.stringify({ snapshot, schema, options: { ...options, signal: undefined } })); }
    catch (error) {
      return Promise.reject(new ConfigError('Schema validation payload is not serializable', { code: 'CONFIG_VALIDATION_PAYLOAD_INVALID', stage: 'validate', cause: error }));
    }
    if (payloadBytes > this.options.maxJobBytes) {
      this.metrics.rejected += 1;
      return Promise.reject(new ConfigError(`Schema validation payload exceeds ${this.options.maxJobBytes} bytes`, { code: 'CONFIG_VALIDATION_PAYLOAD_TOO_LARGE', stage: 'validate', details: { payloadBytes, maxJobBytes: this.options.maxJobBytes } }));
    }
    if (this.queue.length + this.jobs.size >= this.options.maxQueued || this.queuedBytes + this.activeBytes + payloadBytes > this.options.maxQueuedBytes) {
      this.metrics.rejected += 1;
      if (this.options.fallbackToMain) {
        this.metrics.mainThreadFallbacks += 1;
        return Promise.resolve().then(() => validateSchemaSnapshot(snapshot, schema, options));
      }
      return Promise.reject(new ConfigError('Schema validation queue is full', { code: 'CONFIG_VALIDATION_QUEUE_FULL', stage: 'validate', recoverable: true, details: { queuedBytes: this.queuedBytes, activeBytes: this.activeBytes, payloadBytes, maxQueuedBytes: this.options.maxQueuedBytes } }));
    }
    if (options.signal?.aborted) return Promise.reject(abortError());
    this._ensureWorkers();
    const id = this.nextId++;
    this.metrics.submitted += 1;
    return new Promise((resolve, reject) => {
      const job = { id, snapshot, schema, options: { ...options, signal: undefined }, signal: options.signal, resolve, reject, timer: null, abortListener: null, workerRecord: null, bytes: payloadBytes, phase: 'queued' };
      if (job.signal) {
        job.abortListener = () => this._cancelJob(job, abortError());
        job.signal.addEventListener('abort', job.abortListener, { once: true });
      }
      this.queue.push(job);
      this.queuedBytes += job.bytes;
      this._drain();
    });
  }

  _drain() {
    if (this.closed) return;
    for (const record of this.workers) {
      if (record.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      this.queuedBytes = Math.max(0, this.queuedBytes - job.bytes);
      if (job.signal?.aborted) { this._finish(job, null, abortError()); continue; }
      job.phase = 'active';
      this.activeBytes += job.bytes;
      record.busy = true;
      record.worker.ref?.();
      record.jobId = job.id;
      job.workerRecord = record;
      this.jobs.set(job.id, job);
      const timeoutMs = Math.max(1, Number(job.options.timeoutMs) || this.options.timeoutMs);
      job.timer = setTimeout(() => {
        this.metrics.timedOut += 1;
        this._finish(job, null, new ConfigError(`Schema validation exceeded ${timeoutMs}ms`, { code: 'CONFIG_VALIDATION_TIMEOUT', stage: 'validate', recoverable: true }));
        record.worker.terminate().catch(() => {});
      }, timeoutMs);
      job.timer.unref?.();
      record.worker.postMessage({ id: job.id, snapshot: job.snapshot, schema: job.schema, options: job.options });
    }
  }

  _onMessage(record, message) {
    const job = this.jobs.get(message?.id);
    if (!job) return;
    if (message.ok) { this.metrics.completed += 1; this._finish(job, message.result, null); }
    else {
      this.metrics.failed += 1;
      const error = new ConfigError(message.error?.message || 'Schema validation worker failed', { code: message.error?.code || 'CONFIG_VALIDATION_WORKER_FAILED', stage: 'validate', details: message.error });
      this._finish(job, null, error);
    }
    record.busy = false;
    record.jobId = null;
    record.worker.unref?.();
    this._drain();
  }

  _onWorkerFailure(record, error) {
    const job = record.jobId != null ? this.jobs.get(record.jobId) : null;
    if (job) { this.metrics.failed += 1; this._finish(job, null, new ConfigError('Schema validation worker failed', { code: 'CONFIG_VALIDATION_WORKER_FAILED', stage: 'validate', cause: error })); }
    record.busy = false;
    record.jobId = null;
    record.worker.unref?.();
  }

  _cancelJob(job, error) {
    const queuedIndex = this.queue.indexOf(job);
    if (queuedIndex !== -1) {
      this.queue.splice(queuedIndex, 1);
      this.queuedBytes = Math.max(0, this.queuedBytes - job.bytes);
    }
    this.metrics.aborted += 1;
    this._finish(job, null, error);
  }

  _finish(job, result, error) {
    if (!job) return;
    this.jobs.delete(job.id);
    if (job.phase === 'active') this.activeBytes = Math.max(0, this.activeBytes - Number(job.bytes || 0));
    job.phase = 'finished';
    if (job.timer) clearTimeout(job.timer);
    if (job.signal && job.abortListener) job.signal.removeEventListener('abort', job.abortListener);
    job.snapshot = null; job.schema = null;
    if (error) job.reject(error); else job.resolve(result);
  }

  snapshot() { return { options: { ...this.options }, workers: this.workers.length, busy: this.workers.filter((entry) => entry.busy).length, queued: this.queue.length, active: this.jobs.size, queuedBytes: this.queuedBytes, activeBytes: this.activeBytes, metrics: { ...this.metrics } }; }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const error = new ConfigError('Schema validation pool closed', { code: 'CONFIG_VALIDATION_POOL_CLOSED', stage: 'validate' });
    for (const job of [...this.queue, ...this.jobs.values()]) this._finish(job, null, error);
    this.queue.length = 0;
    const workers = this.workers.splice(0);
    await Promise.allSettled(workers.map((entry) => entry.worker.terminate()));
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default SchemaValidationPool;
