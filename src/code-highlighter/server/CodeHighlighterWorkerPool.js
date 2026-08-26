'use strict';

import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

export class CodeHighlighterWorkerError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'CodeHighlighterWorkerError';
    this.code = options.code || 'CODE_HIGHLIGHTER_WORKER_ERROR';
    this.status = options.status || 500;
    this.details = options.details || null;
  }
}

export class CodeHighlighterWorkerPool {
  constructor(options = {}) {
    const parallelism = typeof availableParallelism === 'function' ? availableParallelism() : 2;
    this.size = bounded(options.size, Math.max(1, Math.min(4, parallelism - 1)), 1, 64);
    this.maxQueued = bounded(options.maxQueued, 256, 1, 100_000);
    this.timeoutMs = bounded(options.timeoutMs, 30_000, 100, 10 * 60_000);
    this.maxSourceBytes = bounded(options.maxSourceBytes, 8 * 1024 * 1024, 1, 1024 * 1024 * 1024);
    this.workerUrl = options.workerUrl || new URL('./code-highlighter.worker.js', import.meta.url);
    this.workerData = Object.freeze({ config: clone(options.config || {}) });
    this.queue = [];
    this.tasks = new Map();
    this.slots = [];
    this.sequence = 0;
    this.closed = false;
    this.stats = {
      submitted: 0, completed: 0, failed: 0, timedOut: 0, aborted: 0,
      rejected: 0, spawned: 0, restarted: 0, highWaterQueued: 0, bytes: 0,
    };
  }

  highlight(source, options = {}) {
    if (this.closed) return Promise.reject(new CodeHighlighterWorkerError('Code-highlighter worker pool is closed.', { code: 'CODE_HIGHLIGHTER_POOL_CLOSED' }));
    const text = String(source ?? '');
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes > this.maxSourceBytes) {
      return Promise.reject(new CodeHighlighterWorkerError(`Source exceeds the worker-pool limit of ${this.maxSourceBytes} bytes.`, {
        code: 'CODE_HIGHLIGHTER_WORKER_SOURCE_LIMIT', status: 413, details: { bytes, maxSourceBytes: this.maxSourceBytes },
      }));
    }
    if (this.tasks.size >= this.maxQueued) {
      this.stats.rejected++;
      return Promise.reject(new CodeHighlighterWorkerError('Code-highlighter worker queue is full.', {
        code: 'CODE_HIGHLIGHTER_WORKER_QUEUE_FULL', status: 503,
        details: { queued: this.tasks.size, maxQueued: this.maxQueued },
      }));
    }
    if (options.signal?.aborted) return Promise.reject(abortReason(options.signal));

    const id = `rnch-server-${process.pid}-${Date.now().toString(36)}-${(++this.sequence).toString(36)}`;
    const workerOptions = serializeOptions(options);
    this.stats.submitted++;
    this.stats.bytes += bytes;

    return new Promise((resolve, reject) => {
      const timeoutMs = bounded(options.timeoutMs, this.timeoutMs, 100, 10 * 60_000);
      const task = {
        id, source: text, options: workerOptions, resolve, reject, timeoutMs,
        signal: options.signal || null, timer: null, onAbort: null, slot: null, settled: false,
      };
      task.timer = setTimeout(() => this.cancel(task, new CodeHighlighterWorkerError(
        `Server-side code highlighting exceeded ${timeoutMs}ms.`,
        { code: 'CODE_HIGHLIGHTER_WORKER_TIMEOUT', status: 504, details: { timeoutMs } },
      ), 'timeout'), timeoutMs);
      task.onAbort = () => this.cancel(task, abortReason(task.signal), 'abort');
      task.signal?.addEventListener?.('abort', task.onAbort, { once: true });
      this.tasks.set(id, task);
      this.queue.push(task);
      this.stats.highWaterQueued = Math.max(this.stats.highWaterQueued, this.tasks.size);
      this.dispatch();
    });
  }

  dispatch() {
    if (this.closed) return;
    while (this.queue.length) {
      let slot = this.slots.find((candidate) => !candidate.busy && !candidate.retired);
      if (!slot && this.slots.length < this.size) slot = this.spawn();
      if (!slot) return;
      const task = this.queue.shift();
      if (!task || task.settled) continue;
      slot.busy = true;
      slot.task = task;
      task.slot = slot;
      try {
        slot.worker.postMessage({ type: 'highlight-code-block', id: task.id, source: task.source, options: task.options });
      } catch (cause) {
        this.retire(slot, new CodeHighlighterWorkerError('Unable to submit work to the code-highlighter worker.', {
          code: 'CODE_HIGHLIGHTER_WORKER_POST_FAILED', cause,
        }));
      }
    }
  }

  spawn() {
    const slot = { worker: null, busy: false, task: null, retired: false, listeners: null };
    const worker = new Worker(this.workerUrl, { workerData: this.workerData });
    slot.worker = worker;
    const onMessage = (message) => this.receive(slot, message);
    const onError = (error) => this.retire(slot, new CodeHighlighterWorkerError('Code-highlighter worker thread failed.', {
      code: 'CODE_HIGHLIGHTER_WORKER_THREAD_ERROR', cause: error,
    }));
    const onExit = (code) => {
      if (slot.retired || this.closed) return;
      this.retire(slot, new CodeHighlighterWorkerError(`Code-highlighter worker exited with code ${code}.`, {
        code: 'CODE_HIGHLIGHTER_WORKER_EXIT', details: { code },
      }));
    };
    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.on('exit', onExit);
    slot.listeners = { onMessage, onError, onExit };
    this.slots.push(slot);
    this.stats.spawned++;
    return slot;
  }

  receive(slot, message) {
    if (slot.retired || message?.type !== 'highlight-code-block:result') return;
    const task = this.tasks.get(message.id);
    if (!task || task !== slot.task) return;
    if (message.ok) {
      this.stats.completed++;
      this.settle(task, true, message.result);
    } else {
      this.stats.failed++;
      this.settle(task, false, rehydrate(message.error));
    }
    this.dispatch();
  }

  cancel(task, error, kind) {
    if (!task || task.settled) return;
    if (kind === 'timeout') this.stats.timedOut++;
    else if (kind === 'abort') this.stats.aborted++;
    this.stats.failed++;
    const slot = task.slot;
    this.settle(task, false, error, { releaseSlot: !slot });
    if (slot) this.retire(slot, new CodeHighlighterWorkerError(
      `Code-highlighter worker was restarted after task ${kind}.`,
      { code: 'CODE_HIGHLIGHTER_WORKER_RESTARTED', cause: error },
    ));
    else this.dispatch();
  }

  settle(task, ok, value, options = {}) {
    if (!task || task.settled) return false;
    task.settled = true;
    clearTimeout(task.timer);
    task.signal?.removeEventListener?.('abort', task.onAbort);
    this.tasks.delete(task.id);
    const queueIndex = this.queue.indexOf(task);
    if (queueIndex !== -1) this.queue.splice(queueIndex, 1);
    if (task.slot && options.releaseSlot !== false) {
      task.slot.busy = false;
      task.slot.task = null;
    }
    task.slot = null;
    if (ok) task.resolve(value);
    else task.reject(value);
    return true;
  }

  retire(slot, error) {
    if (!slot || slot.retired) return;
    slot.retired = true;
    const task = slot.task;
    slot.task = null;
    slot.busy = false;
    if (task && !task.settled) {
      task.slot = null;
      this.stats.failed++;
      this.settle(task, false, error, { releaseSlot: false });
    }
    const { onMessage, onError, onExit } = slot.listeners || {};
    if (onMessage) slot.worker.off('message', onMessage);
    if (onError) slot.worker.off('error', onError);
    if (onExit) slot.worker.off('exit', onExit);
    try { void slot.worker.terminate(); } catch {}
    const index = this.slots.indexOf(slot);
    if (index !== -1) this.slots.splice(index, 1);
    if (!this.closed) {
      this.stats.restarted++;
      this.dispatch();
    }
  }

  snapshot() {
    return Object.freeze({
      closed: this.closed,
      size: this.size,
      workers: this.slots.length,
      busy: this.slots.filter((slot) => slot.busy).length,
      queued: this.queue.length,
      pending: this.tasks.size,
      maxQueued: this.maxQueued,
      timeoutMs: this.timeoutMs,
      maxSourceBytes: this.maxSourceBytes,
      stats: Object.freeze({ ...this.stats }),
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const error = new CodeHighlighterWorkerError('Code-highlighter worker pool closed.', { code: 'CODE_HIGHLIGHTER_POOL_CLOSED' });
    for (const task of [...this.tasks.values()]) this.settle(task, false, error);
    const workers = [...this.slots];
    this.slots.length = 0;
    await Promise.allSettled(workers.map(async (slot) => {
      slot.retired = true;
      try { await slot.worker.terminate(); } catch {}
    }));
    this.queue.length = 0;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

function serializeOptions(options) {
  const output = { ...options };
  for (const key of ['signal', 'ssrSignature', 'worker', 'pool']) delete output[key];
  for (const key of ['highlightLines', 'addedLines', 'removedLines', 'warningLines', 'errorLines', 'focusLines']) {
    const value = output[key];
    if (value && typeof value !== 'string') output[key] = value.toString?.() || '';
  }
  if (output.lineStates && typeof output.lineStates === 'object') {
    output.lineStates = Object.fromEntries(Object.entries(output.lineStates).map(([key, value]) => [key, typeof value === 'string' ? value : value?.toString?.() || '']));
  }
  if (output.lineAnnotations instanceof Map) output.lineAnnotations = Object.fromEntries(output.lineAnnotations);
  try { return structuredClone(output); }
  catch (cause) {
    throw new CodeHighlighterWorkerError('Server worker options are not structured-clone compatible.', {
      code: 'CODE_HIGHLIGHTER_WORKER_OPTIONS_INVALID', status: 400, cause,
    });
  }
}

function rehydrate(value) {
  return new CodeHighlighterWorkerError(value?.message || 'Server code-highlighter worker failed.', {
    code: value?.code || 'CODE_HIGHLIGHTER_WORKER_REMOTE_ERROR',
    status: value?.status || 500,
    details: value?.details || null,
  });
}
function abortReason(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  return new CodeHighlighterWorkerError('Server-side code highlighting was aborted.', {
    code: 'CODE_HIGHLIGHTER_WORKER_ABORTED', status: 499, details: { reason: signal?.reason ?? null },
  });
}
function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}
function clone(value) { try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); } }

export default CodeHighlighterWorkerPool;
