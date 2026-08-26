'use strict';

import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { ServiceUnavailableError } from '../errors/HttpError.js';

const WORKER_URL = new URL('./json-worker.js', import.meta.url);

function defaultSize() {
  const parallelism = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  return Math.max(1, Math.min(4, parallelism - 1 || 1));
}

function reviveWorkerError(payload) {
  const error = new SyntaxError(payload?.message || 'JSON worker failed');
  error.name = payload?.name || 'Error';
  if (payload?.stack) error.stack = payload.stack;
  return error;
}

export class JsonWorkerPool {
  constructor(options = {}) {
    this.size = Math.max(1, Number(options.size || defaultSize()));
    this.maxQueued = Math.max(1, Number(options.maxQueued || 1024));
    this.maxQueuedBytes = Math.max(1024, Number(options.maxQueuedBytes || 64 * 1024 * 1024));
    this.timeoutMs = Math.max(0, Number(options.timeoutMs || 30_000));
    this.overflow = options.overflow || 'sync';
    this.respawn = options.respawn !== false;
    this.workers = [];
    this.queue = [];
    this.pending = new Map();
    this.queuedBytes = 0;
    this.sequence = 0;
    this.closed = false;
    this.metrics = { submitted: 0, completed: 0, failed: 0, overflowed: 0, respawned: 0, maxQueued: 0 };
  }

  async parse(buffer, options = {}) {
    const source = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (this.closed) throw new ServiceUnavailableError('JSON worker pool is closed', { code: 'JSON_POOL_CLOSED' });
    return this._submit('parse', source, source.length, options);
  }

  async stringify(value, options = {}) {
    if (this.closed) throw new ServiceUnavailableError('JSON worker pool is closed', { code: 'JSON_POOL_CLOSED' });
    const estimate = Number(options.estimatedBytes || 1024);
    return this._submit('stringify', value, estimate, options);
  }

  _submit(operation, payload, bytes, options) {
    if (this.queue.length >= this.maxQueued || this.queuedBytes + bytes > this.maxQueuedBytes) {
      this.metrics.overflowed++;
      if (this.overflow === 'reject') {
        throw new ServiceUnavailableError('JSON worker queue is full', { code: 'JSON_POOL_OVERFLOW', retryAfter: 1 });
      }
      if (operation === 'parse') return Promise.resolve(JSON.parse(Buffer.from(payload).toString(options.encoding || 'utf8')));
      return Promise.resolve(JSON.stringify(payload, null, options.spaces || 0));
    }

    this._ensureWorkers();
    this.metrics.submitted++;
    return new Promise((resolve, reject) => {
      const task = { id: ++this.sequence, operation, payload, bytes, options, resolve, reject, timer: null };
      this.queue.push(task);
      this.queuedBytes += bytes;
      this.metrics.maxQueued = Math.max(this.metrics.maxQueued, this.queue.length);
      this._dispatch();
    });
  }

  _ensureWorkers() {
    while (this.workers.length < this.size && !this.closed) this._spawn(this.workers.length);
  }

  _spawn(index) {
    const worker = new Worker(WORKER_URL, { type: 'module' });
    worker.unref?.();
    const slot = { index, worker, busy: false, taskId: null, closing: false };
    this.workers[index] = slot;
    worker.on('message', (message) => this._onMessage(slot, message));
    worker.on('error', (error) => this._onWorkerFailure(slot, error));
    worker.on('exit', (code) => {
      if (!slot.closing && code !== 0) this._onWorkerFailure(slot, new Error(`JSON worker exited with code ${code}`));
    });
  }

  _dispatch() {
    if (this.closed) return;
    for (const slot of this.workers) {
      if (!slot || slot.busy || !this.queue.length) continue;
      const task = this.queue.shift();
      this.queuedBytes -= task.bytes;
      slot.busy = true;
      slot.taskId = task.id;
      this.pending.set(task.id, { task, slot });
      if (this.timeoutMs > 0) {
        task.timer = setTimeout(() => {
          if (!this.pending.has(task.id)) return;
          this.pending.delete(task.id);
          slot.busy = false;
          slot.taskId = null;
          this.metrics.failed++;
          task.reject(new ServiceUnavailableError('JSON worker operation timed out', { code: 'JSON_POOL_TIMEOUT' }));
          void slot.worker.terminate();
          if (this.respawn && !this.closed) { this.metrics.respawned++; this._spawn(slot.index); }
          this._dispatch();
        }, this.timeoutMs);
        task.timer.unref?.();
      }

      if (task.operation === 'parse') {
        const source = Buffer.from(task.payload);
        const bytes = new Uint8Array(source.length);
        bytes.set(source);
        slot.worker.postMessage({ id: task.id, operation: task.operation, payload: bytes.buffer, options: task.options }, [bytes.buffer]);
      } else {
        slot.worker.postMessage({ id: task.id, operation: task.operation, payload: task.payload, options: task.options });
      }
    }
  }

  _onMessage(slot, message) {
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    const { task } = pending;
    if (task.timer) clearTimeout(task.timer);
    slot.busy = false;
    slot.taskId = null;
    if (message.ok) {
      this.metrics.completed++;
      task.resolve(message.value);
    } else {
      this.metrics.failed++;
      task.reject(reviveWorkerError(message.error));
    }
    this._dispatch();
  }

  _onWorkerFailure(slot, error) {
    const taskId = slot.taskId;
    if (taskId != null) {
      const pending = this.pending.get(taskId);
      if (pending) {
        this.pending.delete(taskId);
        if (pending.task.timer) clearTimeout(pending.task.timer);
        this.metrics.failed++;
        pending.task.reject(error);
      }
    }
    slot.busy = false;
    slot.taskId = null;
    if (this.respawn && !this.closed && this.workers[slot.index] === slot) {
      this.metrics.respawned++;
      this._spawn(slot.index);
    }
    this._dispatch();
  }

  snapshot() {
    return { ...this.metrics, size: this.size, queued: this.queue.length, queuedBytes: this.queuedBytes, pending: this.pending.size, closed: this.closed };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const error = new ServiceUnavailableError('JSON worker pool closed', { code: 'JSON_POOL_CLOSED' });
    for (const task of this.queue.splice(0)) task.reject(error);
    this.queuedBytes = 0;
    for (const { task } of this.pending.values()) {
      if (task.timer) clearTimeout(task.timer);
      task.reject(error);
    }
    this.pending.clear();
    await Promise.all(this.workers.filter(Boolean).map(async (slot) => {
      slot.closing = true;
      try { await slot.worker.terminate(); } catch {}
    }));
    this.workers.length = 0;
  }
}

let sharedPool = null;
export function getSharedJsonWorkerPool(options = {}) {
  if (!sharedPool || sharedPool.closed) sharedPool = new JsonWorkerPool(options);
  return sharedPool;
}
export async function closeSharedJsonWorkerPool() {
  if (sharedPool) await sharedPool.close();
  sharedPool = null;
}
