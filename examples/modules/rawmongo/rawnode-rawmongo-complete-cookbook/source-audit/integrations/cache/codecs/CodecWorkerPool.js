'use strict';

import { Worker } from 'node:worker_threads';
import v8 from 'node:v8';
import { CacheOperationTimeoutError, CacheQueueOverflowError, CacheSerializationError } from '../errors.js';
import { CACHE_CODEC } from './CacheCodecRegistry.js';

function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function estimateBytes(value) {
  if (value == null) return 4;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (typeof value === 'number' || typeof value === 'bigint') return 8;
  if (Array.isArray(value)) return Math.max(64, value.length * 16);
  if (typeof value === 'object') return Math.max(128, Object.keys(value).length * 64);
  return 32;
}

function codecMetadata(codec) {
  if (codec === 'json') return { codecId: CACHE_CODEC.JSON, codecName: 'json', codecVersion: 1 };
  if (codec === 'structured') return { codecId: CACHE_CODEC.STRUCTURED, codecName: 'structured', codecVersion: 1 };
  return null;
}

/** Bounded worker-thread pool for cold-path JSON/v8 cache codec work. */
export class CodecWorkerPool {
  constructor(options = {}) {
    this.options = {
      enabled: options.enabled === true,
      size: Math.max(1, Math.trunc(Number(options.size ?? 1))),
      thresholdBytes: Math.max(0, Math.trunc(Number(options.thresholdBytes ?? (64 * 1024)))),
      maxQueued: Math.max(0, Math.trunc(Number(options.maxQueued ?? 64))),
      maxQueuedBytes: Math.max(0, Math.trunc(Number(options.maxQueuedBytes ?? (64 * 1024 * 1024)))),
      timeoutMs: Math.max(1, Math.trunc(Number(options.timeoutMs ?? 30_000))),
      closeTimeoutMs: Math.max(1, Math.trunc(Number(options.closeTimeoutMs ?? 5_000))),
      overflow: options.overflow === 'reject' ? 'reject' : 'sync',
      respawn: options.respawn !== false,
      onEvent: typeof options.onEvent === 'function' ? options.onEvent : null,
    };
    this.enabled = this.options.enabled;
    this.state = this.enabled ? 'idle' : 'disabled';
    this.workers = [];
    this.queue = [];
    this.queuedBytes = 0;
    this.tasks = new Map();
    this.sequence = 0;
    this._startPromise = null;
    this._closePromise = null;
    this.stats = {
      submitted: 0,
      completed: 0,
      failed: 0,
      timeouts: 0,
      rejected: 0,
      syncFallbacks: 0,
      respawns: 0,
      maxQueued: 0,
      maxQueuedBytes: 0,
    };
  }

  shouldEncode(value, codec = null) {
    if (!this.enabled) return false;
    const selected = codec ? String(codec) : (value && typeof value === 'object' ? 'json' : null);
    if (selected !== 'json' && selected !== 'structured') return false;
    return estimateBytes(value) >= this.options.thresholdBytes;
  }

  shouldDecode(codecId, bytes) {
    return this.enabled
      && (Number(codecId) === CACHE_CODEC.JSON || Number(codecId) === CACHE_CODEC.STRUCTURED)
      && Number(bytes) >= this.options.thresholdBytes;
  }

  async start() {
    if (!this.enabled) return this;
    if (this.state === 'ready') return this;
    if (this._startPromise) return this._startPromise;
    this.state = 'starting';
    this._startPromise = Promise.resolve().then(() => {
      for (let index = this.workers.length; index < this.options.size; index++) this._spawn(index);
      this.state = 'ready';
      this._dispatch();
      return this;
    }).catch((error) => { this.state = 'failed'; this._startPromise = null; throw error; });
    return this._startPromise;
  }

  async encode(value, codec = 'json', options = {}) {
    const normalized = String(codec || 'json');
    const metadata = codecMetadata(normalized);
    if (!metadata) throw new CacheSerializationError(`Codec worker pool does not support [${normalized}].`, { code: 'CACHE_CODEC_WORKER_UNSUPPORTED' });
    const payload = await this._submit({ operation: 'encode', codec: normalized, value, bytes: options.bytes ?? estimateBytes(value) });
    return { ...metadata, payload: Buffer.from(payload) };
  }

  async decode(codecId, payload, options = {}) {
    const codec = Number(codecId) === CACHE_CODEC.JSON ? 'json'
      : Number(codecId) === CACHE_CODEC.STRUCTURED ? 'structured'
      : null;
    if (!codec) throw new CacheSerializationError(`Codec worker pool does not support codec id [${codecId}].`, { code: 'CACHE_CODEC_WORKER_UNSUPPORTED' });
    const bytes = Buffer.from(payload);
    return this._submit({ operation: 'decode', codec, payload: bytes, bytes: options.bytes ?? bytes.length });
  }

  async _submit(input) {
    if (!this.enabled || this.state === 'closed' || this.state === 'closing') return this._sync(input);
    await this.start();
    const task = {
      id: ++this.sequence,
      ...input,
      bytes: Math.max(0, Number(input.bytes) || 0),
      deferred: deferred(),
      timer: null,
      worker: null,
    };
    if ((this.options.maxQueued > 0 && this.queue.length >= this.options.maxQueued)
      || (this.options.maxQueuedBytes > 0 && this.queuedBytes + task.bytes > this.options.maxQueuedBytes)) {
      if (this.options.overflow === 'sync') { this.stats.syncFallbacks++; return this._sync(input); }
      this.stats.rejected++;
      throw new CacheQueueOverflowError('Cache codec worker queue capacity was exceeded.', {
        details: { maxQueued: this.options.maxQueued, maxQueuedBytes: this.options.maxQueuedBytes },
      });
    }
    this.queue.push(task);
    this.queuedBytes += task.bytes;
    this.stats.submitted++;
    this.stats.maxQueued = Math.max(this.stats.maxQueued, this.queue.length);
    this.stats.maxQueuedBytes = Math.max(this.stats.maxQueuedBytes, this.queuedBytes);
    this._dispatch();
    return task.deferred.promise;
  }

  _spawn(index) {
    const worker = new Worker(new URL('./cache-codec-worker.js', import.meta.url), { type: 'module' });
    const slot = { index, worker, busy: false, taskId: null, closed: false };
    worker.on('message', (message) => this._complete(slot, message));
    worker.on('error', (error) => this._workerFailed(slot, error));
    worker.on('exit', (code) => {
      slot.closed = true;
      if (code !== 0 && this.state !== 'closing' && this.state !== 'closed') this._workerFailed(slot, new Error(`Cache codec worker exited with code ${code}.`));
    });
    this.workers[index] = slot;
    return slot;
  }

  _dispatch() {
    if (this.state !== 'ready') return;
    for (const slot of this.workers) {
      if (!slot || slot.closed || slot.busy || !this.queue.length) continue;
      const task = this.queue.shift();
      this.queuedBytes = Math.max(0, this.queuedBytes - task.bytes);
      slot.busy = true;
      slot.taskId = task.id;
      task.worker = slot;
      this.tasks.set(task.id, task);
      task.timer = setTimeout(() => {
        this.stats.timeouts++;
        slot.closed = true;
        this._rejectTask(task, new CacheOperationTimeoutError('Cache codec worker task timed out.', { stage: 'codec-worker', details: { taskId: task.id } }));
        try { slot.worker.terminate(); } catch {}
      }, this.options.timeoutMs);
      task.timer.unref?.();
      try {
        if (task.operation === 'decode') {
          const copy = new Uint8Array(task.payload.length);
          copy.set(task.payload);
          slot.worker.postMessage({ id: task.id, operation: task.operation, codec: task.codec, payload: copy.buffer }, [copy.buffer]);
        } else slot.worker.postMessage({ id: task.id, operation: task.operation, codec: task.codec, value: task.value });
      } catch (error) { this._rejectTask(task, error); }
    }
  }

  _complete(slot, message) {
    const task = this.tasks.get(message?.id);
    if (!task) return;
    this._releaseTask(task);
    if (message.ok) {
      this.stats.completed++;
      task.deferred.resolve(task.operation === 'encode' ? Buffer.from(message.payload) : message.value);
    } else {
      this.stats.failed++;
      const error = new CacheSerializationError(message?.error?.message || 'Cache codec worker failed.', {
        code: 'CACHE_CODEC_WORKER_FAILED',
        stage: 'codec-worker',
        details: { taskId: task.id, workerError: message?.error || null },
      });
      task.deferred.reject(error);
    }
    this._dispatch();
  }

  _rejectTask(task, error) {
    if (!this.tasks.has(task.id)) return;
    this.stats.failed++;
    this._releaseTask(task);
    task.deferred.reject(error);
    this._dispatch();
  }

  _releaseTask(task) {
    if (task.timer) clearTimeout(task.timer);
    this.tasks.delete(task.id);
    const slot = task.worker;
    if (slot) { slot.busy = false; slot.taskId = null; }
  }

  _workerFailed(slot, error) {
    if (slot._handlingFailure) return;
    slot._handlingFailure = true;
    slot.closed = true;
    const task = slot.taskId ? this.tasks.get(slot.taskId) : null;
    if (task) this._rejectTask(task, error);
    try { slot.worker.removeAllListeners(); } catch {}
    if (this.options.respawn && this.state === 'ready') {
      this.stats.respawns++;
      this._spawn(slot.index);
    }
    try { this.options.onEvent?.('workerError', { error, index: slot.index }); } catch {}
    this._dispatch();
  }

  _sync(input) {
    try {
      if (input.operation === 'encode') {
        if (input.codec === 'json') return Buffer.from(JSON.stringify(input.value), 'utf8');
        if (input.codec === 'structured') return v8.serialize(input.value);
      } else if (input.operation === 'decode') {
        const payload = Buffer.from(input.payload);
        if (input.codec === 'json') return JSON.parse(payload.toString('utf8'));
        if (input.codec === 'structured') return v8.deserialize(payload);
      }
      throw new CacheSerializationError(`Unsupported synchronous codec worker operation [${input.operation}:${input.codec}].`);
    } catch (cause) {
      throw cause instanceof CacheSerializationError ? cause : new CacheSerializationError('Synchronous codec worker fallback failed.', { cause });
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      state: this.state,
      workers: this.workers.length,
      busy: this.workers.filter((slot) => slot?.busy).length,
      queued: this.queue.length,
      queuedBytes: this.queuedBytes,
      inFlight: this.tasks.size,
      stats: { ...this.stats },
    };
  }

  close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close();
    return this._closePromise;
  }

  async _close() {
    this.state = 'closing';
    const error = new CacheSerializationError('Cache codec worker pool is closing.', { code: 'CACHE_CODEC_WORKER_CLOSED' });
    for (const task of this.queue.splice(0)) task.deferred.reject(error);
    this.queuedBytes = 0;
    for (const task of this.tasks.values()) this._rejectTask(task, error);
    await Promise.allSettled(this.workers.map((slot) => slot?.worker?.terminate?.()));
    this.workers.length = 0;
    this.state = 'closed';
    return this.snapshot();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default CodecWorkerPool;
