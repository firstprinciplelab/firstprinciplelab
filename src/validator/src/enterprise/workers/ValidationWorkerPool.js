'use strict';

const os = require('node:os');
const path = require('node:path');
const v8 = require('node:v8');
const { Worker } = require('node:worker_threads');
const { ValidationAbortError, ValidationConfigurationError } = require('../errors');

function estimateBytes(value) {
  try { return v8.serialize(value).byteLength; }
  catch (error) {
    throw new ValidationConfigurationError('Worker validation payload could not be measured or serialized.', { cause: error?.message || String(error) }, error);
  }
}

class ValidationWorkerPool {
  constructor(options = {}) {
    this.size = Math.max(1, Number(options.size || Math.min(4, os.availableParallelism?.() || os.cpus().length || 1)));
    this.maxQueued = Math.max(1, Number(options.maxQueued || 1_000));
    this.maxQueuedBytes = Math.max(1, Number(options.maxQueuedBytes || 16 * 1024 * 1024));
    this.maxJobBytes = Math.max(1, Number(options.maxJobBytes || 8 * 1024 * 1024));
    this.timeoutMs = Math.max(1, Number(options.timeoutMs || 30_000));
    this.closeTimeoutMs = Math.max(1, Number(options.closeTimeoutMs || 5_000));
    this.workerFile = options.workerFile || path.join(__dirname, 'validation-worker.js');
    this.workers = [];
    this.queue = [];
    this.queueBytes = 0;
    this.activeBytes = 0;
    this.jobs = new Map();
    this.counter = 0;
    this.closed = false;
    this.stats = {
      submitted: 0, completed: 0, failed: 0, timedOut: 0, aborted: 0, respawned: 0,
      rejectedItems: 0, rejectedBytes: 0, rejectedOversize: 0,
      queueHighWater: 0, queueBytesHighWater: 0, activeBytesHighWater: 0,
      waitMsTotal: 0, waitMsMax: 0,
    };
  }

  _ensure() { while (!this.closed && this.workers.length < this.size) this._spawn(); }

  _spawn() {
    const worker = new Worker(this.workerFile);
    const record = { worker, busy: false, jobId: null, failed: false };
    this.workers.push(record);
    worker.on('message', (message) => this._complete(record, message));
    worker.on('error', (error) => this._workerFailed(record, error));
    worker.on('exit', (code) => { if (!this.closed && code !== 0) this._workerFailed(record, new Error(`Validation worker exited with code ${code}.`)); });
  }

  run(payload, options = {}) {
    if (this.closed) return Promise.reject(new ValidationConfigurationError('Validation worker pool is closed.'));
    let bytes;
    try { bytes = Number.isSafeInteger(options.bytes) && options.bytes >= 0 ? options.bytes : estimateBytes(payload); }
    catch (error) { return Promise.reject(error); }
    if (bytes > this.maxJobBytes) {
      this.stats.rejectedOversize++;
      return Promise.reject(new ValidationConfigurationError('Validation worker job exceeds the maximum byte size.', { bytes, maxJobBytes: this.maxJobBytes }));
    }
    if (this.queue.length >= this.maxQueued) {
      this.stats.rejectedItems++;
      return Promise.reject(new ValidationConfigurationError('Validation worker queue is full.', { maxQueued: this.maxQueued, queued: this.queue.length }));
    }
    if (this.queueBytes + bytes > this.maxQueuedBytes) {
      this.stats.rejectedBytes++;
      return Promise.reject(new ValidationConfigurationError('Validation worker queue byte capacity is full.', { bytes, queuedBytes: this.queueBytes, maxQueuedBytes: this.maxQueuedBytes }));
    }
    const id = ++this.counter;
    this.stats.submitted++;
    return new Promise((resolve, reject) => {
      const job = {
        id, payload, bytes, resolve, reject, signal: options.signal,
        timeoutMs: options.timeoutMs || this.timeoutMs, timer: null, abort: null,
        state: 'new', queuedAt: Date.now(), startedAt: 0,
      };
      if (job.signal?.aborted) {
        this.stats.aborted++;
        reject(new ValidationAbortError('Worker validation was aborted before it started.', { cause: job.signal.reason }));
        return;
      }
      if (job.signal) {
        job.abort = () => this._abortJob(job);
        job.signal.addEventListener('abort', job.abort, { once: true });
      }
      job.state = 'queued';
      this.queue.push(job);
      this.queueBytes += bytes;
      this.stats.queueHighWater = Math.max(this.stats.queueHighWater, this.queue.length);
      this.stats.queueBytesHighWater = Math.max(this.stats.queueBytesHighWater, this.queueBytes);
      this._ensure();
      this._drain();
    });
  }

  _drain() {
    for (const record of this.workers) {
      if (record.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      this.queueBytes = Math.max(0, this.queueBytes - job.bytes);
      job.state = 'active';
      job.startedAt = Date.now();
      const waitMs = job.startedAt - job.queuedAt;
      this.stats.waitMsTotal += waitMs;
      this.stats.waitMsMax = Math.max(this.stats.waitMsMax, waitMs);
      this.activeBytes += job.bytes;
      this.stats.activeBytesHighWater = Math.max(this.stats.activeBytesHighWater, this.activeBytes);
      record.busy = true;
      record.jobId = job.id;
      this.jobs.set(job.id, { job, record });
      job.timer = setTimeout(() => {
        this.stats.timedOut++;
        this._terminateRunningJob(job.id, new ValidationAbortError('Worker validation timed out.', { code: 'VALIDATION_DEADLINE_EXCEEDED', status: 504 }));
      }, job.timeoutMs);
      job.timer.unref?.();
      try { record.worker.postMessage({ id: job.id, ...job.payload }); }
      catch (error) {
        this._reject(job.id, new ValidationConfigurationError('Worker validation payload could not be serialized.', { cause: error?.message || String(error) }, error));
      }
    }
  }

  _complete(record, message) {
    const pair = this.jobs.get(message.id);
    if (!pair) return;
    const { job } = pair;
    this._cleanup(job);
    this._releaseActive(job);
    this.jobs.delete(job.id);
    record.busy = false;
    record.jobId = null;
    if (message.ok) { this.stats.completed++; job.resolve(message.result); }
    else {
      this.stats.failed++;
      const error = Object.assign(new Error(message.error?.message || 'Worker validation failed.'), message.error || {});
      job.reject(error);
    }
    this._drain();
  }

  _workerFailed(record, error) {
    if (record.failed) return;
    record.failed = true;
    const index = this.workers.indexOf(record);
    if (index !== -1) this.workers.splice(index, 1);
    if (record.jobId != null) this._reject(record.jobId, error);
    if (!this.closed) { this.stats.respawned++; this._ensure(); this._drain(); }
  }

  _terminateRunningJob(id, error) {
    const pair = this.jobs.get(id);
    if (!pair) return;
    const { job, record } = pair;
    this._cleanup(job);
    this._releaseActive(job);
    this.jobs.delete(id);
    const index = this.workers.indexOf(record);
    if (index !== -1) this.workers.splice(index, 1);
    record.failed = true;
    record.busy = false;
    record.jobId = null;
    this.stats.failed++;
    job.reject(error);
    record.worker.terminate().catch(() => {});
    if (!this.closed) { this.stats.respawned++; this._ensure(); this._drain(); }
  }

  _reject(id, error) {
    const pair = this.jobs.get(id);
    if (!pair) return;
    this._cleanup(pair.job);
    this._releaseActive(pair.job);
    this.jobs.delete(id);
    pair.record.busy = false;
    pair.record.jobId = null;
    this.stats.failed++;
    pair.job.reject(error);
    this._drain();
  }

  _abortJob(job) {
    const queuedIndex = this.queue.indexOf(job);
    if (queuedIndex !== -1) {
      this.queue.splice(queuedIndex, 1);
      this.queueBytes = Math.max(0, this.queueBytes - job.bytes);
      job.state = 'done';
      this._cleanup(job);
      this.stats.aborted++;
      job.reject(new ValidationAbortError('Worker validation was aborted.', { cause: job.signal?.reason }));
      return;
    }
    if (this.jobs.has(job.id)) {
      this.stats.aborted++;
      this._terminateRunningJob(job.id, new ValidationAbortError('Worker validation was aborted.', { cause: job.signal?.reason }));
    }
  }

  _releaseActive(job) {
    if (job.state !== 'active') return;
    this.activeBytes = Math.max(0, this.activeBytes - job.bytes);
    job.state = 'done';
  }
  _cleanup(job) {
    if (job.timer) clearTimeout(job.timer);
    if (job.signal && job.abort) job.signal.removeEventListener('abort', job.abort);
  }

  snapshot() {
    return {
      size: this.size,
      workers: this.workers.length,
      busy: this.workers.filter((record) => record.busy).length,
      queued: this.queue.length,
      queuedBytes: this.queueBytes,
      activeBytes: this.activeBytes,
      maxQueued: this.maxQueued,
      maxQueuedBytes: this.maxQueuedBytes,
      maxJobBytes: this.maxJobBytes,
      failed: this.stats.failed,
      stats: { ...this.stats, averageWaitMs: this.stats.submitted ? this.stats.waitMsTotal / this.stats.submitted : 0 },
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const job of this.queue.splice(0)) {
      this.queueBytes = Math.max(0, this.queueBytes - job.bytes);
      job.state = 'done';
      this._cleanup(job);
      job.reject(new ValidationConfigurationError('Validation worker pool closed.'));
    }
    for (const { job } of this.jobs.values()) {
      this._cleanup(job);
      this._releaseActive(job);
      job.reject(new ValidationConfigurationError('Validation worker pool closed.'));
    }
    this.jobs.clear();
    const terminations = this.workers.map((record) => record.worker.terminate());
    await Promise.race([
      Promise.allSettled(terminations),
      new Promise((resolve) => { const timer = setTimeout(resolve, this.closeTimeoutMs); timer.unref?.(); }),
    ]);
    this.workers.length = 0;
  }
}

module.exports = { ValidationWorkerPool, estimateBytes };
