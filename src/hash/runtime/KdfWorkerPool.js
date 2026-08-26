'use strict';

import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { EventEmitter } from 'node:events';
import {
  HashAbortError,
  HashDeadlineError,
  HashStateError,
  HashWorkerError,
} from '../errors/HashError.js';
import { toOwnedBuffer, zeroize } from '../enc/Encoding.js';

export class KdfWorkerPool extends EventEmitter {
  constructor(options = {}) {
    super();
    const cpus = os.availableParallelism?.() || os.cpus().length || 4;
    this.size = clamp(options.size, Math.max(1, Math.min(4, cpus - 1 || 1)), 1, 64);
    this.maxPending = clamp(options.maxPending, 2048, 0, 1_000_000);
    this.workerUrl = options.workerUrl || new URL('./kdf-worker.js', import.meta.url);
    this.autoStart = options.autoStart === true;
    this.accepting = true;
    this.closing = false;
    this.closed = false;
    this.workers = [];
    this.queue = [];
    this.pending = new Map();
    this.nextId = 0;
    this._closePromise = null;
    this._resolveClose = null;
    this._finalizing = null;
    this.stats = {
      submitted: 0, completed: 0, failed: 0, aborted: 0, timedOut: 0,
      respawned: 0, rejected: 0, discarded: 0, maxPendingSeen: 0,
    };
    if (this.autoStart) this.start();
  }

  start() {
    if (this.closed) throw new HashStateError('KDF worker pool is closed');
    while (this.workers.length < this.size) this._spawn();
    return this;
  }

  execute(request, options = {}) {
    if (!this.accepting || this.closed) return Promise.reject(new HashStateError('KDF worker pool is not accepting new work'));
    if (options.signal?.aborted) return Promise.reject(new HashAbortError('KDF worker task aborted before submission'));
    this.start();
    if (this.queue.length + this.pending.size >= this.maxPending) {
      this.stats.rejected++;
      return Promise.reject(new HashWorkerError('KDF worker pool is saturated', {
        code: 'HASH_WORKER_POOL_FULL',
        retryable: true,
      }));
    }

    this.stats.submitted++;
    return new Promise((resolve, reject) => {
      const job = {
        id: ++this.nextId,
        request,
        resolve,
        reject,
        signal: options.signal,
        timeoutMs: clamp(options.timeoutMs, 120_000, 0, 24 * 60 * 60 * 1000),
        timeout: null,
        abortHandler: null,
        workerState: null,
        settled: false,
      };
      job.abortHandler = () => this._cancel(job, new HashAbortError('KDF worker task aborted'), 'aborted');
      job.signal?.addEventListener?.('abort', job.abortHandler, { once: true });
      this.queue.push(job);
      this.stats.maxPendingSeen = Math.max(this.stats.maxPendingSeen, this.queue.length + this.pending.size);
      this._dispatch();
    });
  }

  _spawn() {
    if (this.closed) return;
    const worker = new Worker(this.workerUrl, { type: 'module' });
    const state = { worker, busy: false, jobId: null, dead: false };
    worker.on('message', (message) => this._message(state, message));
    worker.on('error', (error) => this._failure(state, error));
    worker.on('exit', (code) => this._exit(state, code));
    this.workers.push(state);
  }

  _exit(state, code) {
    const wasKnown = this.workers.includes(state);
    this.workers = this.workers.filter((item) => item !== state);
    if (wasKnown && !state.dead && code !== 0) {
      this._failure(state, new HashWorkerError(`KDF worker exited with code ${code}`));
    }
    const needsWorkers = !this.closed && (
      this.accepting || (this.closing && (this.queue.length > 0 || this.pending.size > 0))
    );
    if (needsWorkers && this.workers.length < this.size) {
      this.stats.respawned++;
      this._spawn();
      this._dispatch();
    }
    this._maybeFinishClose();
  }

  _dispatch() {
    if (this.closed) return;
    for (const state of this.workers) {
      if (state.dead || state.busy || this.queue.length === 0) continue;
      const job = this.queue.shift();
      state.busy = true;
      state.jobId = job.id;
      job.workerState = state;
      this.pending.set(job.id, job);
      const payload = ownRequest(job.request);
      if (job.timeoutMs > 0) {
        job.timeout = setTimeout(
          () => this._cancel(job, new HashDeadlineError('KDF worker task exceeded its deadline'), 'timedOut'),
          job.timeoutMs,
        );
        job.timeout.unref?.();
      }
      const transfers = [payload.password, payload.salt];
      if (payload.secret) transfers.push(payload.secret);
      if (payload.associatedData) transfers.push(payload.associatedData);
      try {
        state.worker.postMessage({ id: job.id, ...payload }, transfers);
      } catch (error) {
        this._finish(job, 'reject', new HashWorkerError(error.message, { cause: error }));
        this._releaseState(state);
      }
    }
  }

  _message(state, message) {
    const job = this.pending.get(message.id);
    if (!job) {
      if (message?.ok && message.value) {
        const discarded = Buffer.from(message.value);
        zeroize(discarded);
        this.stats.discarded++;
      }
      return;
    }
    if (message.ok) {
      const value = Buffer.from(message.value);
      this.stats.completed++;
      if (!this._finish(job, 'resolve', value)) {
        zeroize(value);
        this.stats.discarded++;
      }
    } else {
      this.stats.failed++;
      this._finish(job, 'reject', new HashWorkerError(
        message.error?.message || 'KDF worker task failed',
        { code: message.error?.code || 'HASH_WORKER_ERROR' },
      ));
    }
    this._releaseState(state);
  }

  _failure(state, error) {
    if (state.dead) return;
    state.dead = true;
    if (state.jobId != null) {
      const job = this.pending.get(state.jobId);
      if (job) {
        this.stats.failed++;
        this._finish(job, 'reject', error instanceof HashWorkerError
          ? error
          : new HashWorkerError(error?.message || String(error), { cause: error }));
      }
    }
    this.workers = this.workers.filter((item) => item !== state);
    try { state.worker.terminate(); } catch {}
    if (!this.closed && (this.accepting || this.queue.length > 0) && this.workers.length < this.size) {
      this.stats.respawned++;
      this._spawn();
    }
    this._dispatch();
    this._maybeFinishClose();
  }

  _cancel(job, error, counter) {
    if (job.settled) return;
    this.stats[counter]++;
    const queuedIndex = this.queue.indexOf(job);
    if (queuedIndex >= 0) {
      this.queue.splice(queuedIndex, 1);
      this._finish(job, 'reject', error);
      this._maybeFinishClose();
      return;
    }

    const state = job.workerState;
    this._finish(job, 'reject', error);
    if (state) {
      state.dead = true;
      this.workers = this.workers.filter((item) => item !== state);
      state.worker.terminate().catch?.(() => {});
      if (!this.closed && (this.accepting || this.queue.length > 0)) {
        this.stats.respawned++;
        this._spawn();
      }
    }
    this._dispatch();
    this._maybeFinishClose();
  }

  _finish(job, method, value) {
    if (job.settled) return false;
    job.settled = true;
    clearTimeout(job.timeout);
    job.signal?.removeEventListener?.('abort', job.abortHandler);
    this.pending.delete(job.id);
    job[method](value);
    return true;
  }

  _releaseState(state) {
    if (!state || state.dead) return;
    state.busy = false;
    state.jobId = null;
    this._dispatch();
    this._maybeFinishClose();
  }

  snapshot() {
    return Object.freeze({
      accepting: this.accepting,
      closing: this.closing,
      closed: this.closed,
      size: this.size,
      started: this.workers.length,
      busy: this.workers.filter((item) => item.busy).length,
      queued: this.queue.length,
      pending: this.pending.size,
      stats: Object.freeze({ ...this.stats }),
    });
  }

  async close(options = {}) {
    if (this.closed) return;
    if (this._closePromise) return this._closePromise;
    this.accepting = false;
    this.closing = true;
    const drain = options.drain !== false;
    const timeoutMs = clamp(options.timeoutMs, 30_000, 0, 24 * 60 * 60 * 1000);

    this._closePromise = new Promise((resolve) => { this._resolveClose = resolve; });
    if (!drain) {
      const error = new HashStateError('KDF worker pool closed before task execution');
      for (const job of this.queue.splice(0)) this._finish(job, 'reject', error);
      for (const job of Array.from(this.pending.values())) this._cancel(job, error, 'aborted');
    } else {
      this.start();
      this._dispatch();
    }

    let timer = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        const error = new HashStateError('KDF worker pool shutdown deadline exceeded');
        for (const job of this.queue.splice(0)) this._finish(job, 'reject', error);
        for (const job of Array.from(this.pending.values())) this._cancel(job, error, 'timedOut');
        void this._finalizeClose();
      }, timeoutMs);
      timer.unref?.();
    }

    this._maybeFinishClose();
    await this._closePromise;
    clearTimeout(timer);
  }

  _maybeFinishClose() {
    if (!this.closing || this.queue.length > 0 || this.pending.size > 0) return;
    void this._finalizeClose();
  }

  async _finalizeClose() {
    if (this._finalizing) return this._finalizing;
    if (this.closed) return;
    this._finalizing = (async () => {
      this.closed = true;
      this.closing = false;
      this.accepting = false;
      await Promise.allSettled(this.workers.map((state) => state.worker.terminate()));
      this.workers.length = 0;
      this.pending.clear();
      this.emit('closed');
      this._resolveClose?.();
      this._resolveClose = null;
    })();
    return this._finalizing;
  }
}

function ownRequest(request) {
  const password = toOwnedBuffer(request.password);
  const salt = toOwnedBuffer(request.salt);
  const secret = request.secret?.length ? toOwnedBuffer(request.secret) : undefined;
  const associatedData = request.associatedData?.length ? toOwnedBuffer(request.associatedData) : undefined;
  const output = {
    algorithm: request.algorithm,
    params: { ...request.params },
    password: toTransferable(password),
    salt: toTransferable(salt),
    secret: secret ? toTransferable(secret) : undefined,
    associatedData: associatedData ? toTransferable(associatedData) : undefined,
  };
  zeroize(password, salt, secret, associatedData);
  return output;
}

function toTransferable(buffer) {
  return Uint8Array.from(buffer).buffer;
}

function clamp(value, fallback, min, max) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export default KdfWorkerPool;
