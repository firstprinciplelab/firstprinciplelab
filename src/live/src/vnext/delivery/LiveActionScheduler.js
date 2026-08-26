// src/live/src/vnext/delivery/LiveActionScheduler.js
'use strict';

export class LiveActionSchedulerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'LiveActionSchedulerError';
    this.code = options.code || 'LIVE_SCHEDULER_ERROR';
    this.status = options.status || 503;
    this.retryable = options.retryable !== false;
    this.details = options.details || null;
  }
}

/**
 * Bounded, cancellation-aware scheduler.
 *
 * Actions sharing a component key execute serially. Isolated actions can use a
 * unique key and therefore run concurrently, still within the global bound.
 */
export class LiveActionScheduler {
  constructor(options = {}) {
    this.maxConcurrent = integer(options.maxConcurrent, 64, 1);
    this.maxQueued = integer(options.maxQueued, 2_048, 0);
    this.maxQueuedPerKey = integer(options.maxQueuedPerKey, 128, 1);
    this.defaultTimeoutMs = integer(options.defaultTimeoutMs, 30_000, 0);
    this.running = 0;
    this.queued = 0;
    this.queues = new Map();
    this.roundRobin = [];
    this.roundRobinSet = new Set();
    this.runningKeys = new Set();
    this.activeControllers = new Map();
    this.closed = false;
    this.sequence = 0;
    this.stats = {
      admitted: 0,
      started: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
      rejected: 0,
      timedOut: 0,
      maxObservedRunning: 0,
      maxObservedQueued: 0,
    };
  }

  schedule(key, task, options = {}) {
    if (this.closed) return Promise.reject(new LiveActionSchedulerError('Live action scheduler is closed.', { code: 'LIVE_SCHEDULER_CLOSED' }));
    if (typeof task !== 'function') return Promise.reject(new TypeError('LiveActionScheduler.schedule() requires a task function.'));
    if (options.signal?.aborted) return Promise.reject(abortReason(options.signal));

    const normalizedKey = String(key || 'global').slice(0, 256);
    const queue = this.queues.get(normalizedKey) || [];
    const mustWait = this.running >= this.maxConcurrent || this.runningKeys.has(normalizedKey) || queue.length > 0;
    if (mustWait && this.queued >= this.maxQueued) {
      this.stats.rejected++;
      return Promise.reject(new LiveActionSchedulerError('Live action queue capacity is exhausted.', {
        code: 'LIVE_QUEUE_FULL',
        status: 429,
        details: { maximum: this.maxQueued },
      }));
    }
    if (queue.length >= this.maxQueuedPerKey) {
      this.stats.rejected++;
      return Promise.reject(new LiveActionSchedulerError('Live component queue capacity is exhausted.', {
        code: 'LIVE_COMPONENT_QUEUE_FULL',
        status: 429,
        details: { key: normalizedKey, maximum: this.maxQueuedPerKey },
      }));
    }

    return new Promise((resolve, reject) => {
      const record = {
        id: ++this.sequence,
        key: normalizedKey,
        task,
        resolve,
        reject,
        signal: options.signal || null,
        timeoutMs: integer(options.timeoutMs, this.defaultTimeoutMs, 0),
        enqueuedAt: Date.now(),
        onQueued: typeof options.onQueued === 'function' ? options.onQueued : null,
        onStarted: typeof options.onStarted === 'function' ? options.onStarted : null,
        abortListener: null,
      };

      if (record.signal) {
        record.abortListener = () => this._cancelQueued(record, abortReason(record.signal));
        record.signal.addEventListener('abort', record.abortListener, { once: true });
      }

      queue.push(record);
      this.queues.set(normalizedKey, queue);
      this._activateKey(normalizedKey);
      this.queued++;
      this.stats.admitted++;
      this.stats.maxObservedQueued = Math.max(this.stats.maxObservedQueued, this.queued);
      try { record.onQueued?.({ id: record.id, key: normalizedKey, depth: queue.length, queued: this.queued }); } catch {}
      this._drain();
    });
  }

  close(error = new LiveActionSchedulerError('Live action scheduler closed.', { code: 'LIVE_SCHEDULER_CLOSED' })) {
    if (this.closed) return;
    this.closed = true;
    for (const queue of this.queues.values()) {
      for (const record of queue) {
        this._detachAbort(record);
        record.reject(error);
      }
    }
    this.stats.cancelled += this.queued;
    this.queues.clear();
    this.roundRobin.length = 0;
    this.roundRobinSet.clear();
    this.queued = 0;
    for (const controller of this.activeControllers.values()) {
      try { controller.abort(error); } catch {}
    }
  }

  snapshot() {
    return Object.freeze({
      closed: this.closed,
      running: this.running,
      queued: this.queued,
      activeKeys: new Set([...this.queues.keys(), ...this.runningKeys]).size,
      runningKeys: this.runningKeys.size,
      maxConcurrent: this.maxConcurrent,
      maxQueued: this.maxQueued,
      maxQueuedPerKey: this.maxQueuedPerKey,
      stats: Object.freeze({ ...this.stats }),
    });
  }

  _activateKey(key) {
    if (this.runningKeys.has(key) || this.roundRobinSet.has(key)) return;
    this.roundRobinSet.add(key);
    this.roundRobin.push(key);
  }

  _drain() {
    while (!this.closed && this.running < this.maxConcurrent && this.roundRobin.length) {
      const key = this.roundRobin.shift();
      this.roundRobinSet.delete(key);
      if (this.runningKeys.has(key)) continue;
      const queue = this.queues.get(key);
      if (!queue?.length) {
        this.queues.delete(key);
        continue;
      }

      const record = queue.shift();
      this.queued--;
      if (!queue.length) this.queues.delete(key);
      this._run(record);
    }
  }

  _run(record) {
    if (record.signal?.aborted) {
      this._detachAbort(record);
      this.stats.cancelled++;
      record.reject(abortReason(record.signal));
      queueMicrotask(() => this._drain());
      return;
    }

    this.running++;
    this.runningKeys.add(record.key);
    this.stats.started++;
    this.stats.maxObservedRunning = Math.max(this.stats.maxObservedRunning, this.running);
    this._detachAbort(record);
    try { record.onStarted?.({ id: record.id, key: record.key, waitedMs: Date.now() - record.enqueuedAt }); } catch {}

    const controller = new AbortController();
    this.activeControllers.set(record.id, controller);
    const unlink = linkSignal(record.signal, controller);
    let timer = null;
    if (record.timeoutMs > 0) {
      timer = setTimeout(() => {
        this.stats.timedOut++;
        controller.abort(new LiveActionSchedulerError('Live action execution timed out.', {
          code: 'LIVE_ACTION_TIMEOUT',
          status: 504,
          retryable: true,
          details: { timeoutMs: record.timeoutMs },
        }));
      }, record.timeoutMs);
    }

    let abortListener = null;
    const aborted = new Promise((_, reject) => {
      abortListener = () => reject(abortReason(controller.signal));
      controller.signal.addEventListener('abort', abortListener, { once: true });
    });
    const execution = Promise.resolve()
      .then(() => record.task({ signal: controller.signal, schedulerId: record.id, key: record.key }));

    Promise.race([execution, aborted])
      .then((value) => {
        this.stats.completed++;
        record.resolve(value);
      }, (error) => {
        if (error?.code === 'LIVE_ACTION_TIMEOUT') {
          // timedOut was incremented by the deadline callback.
        } else if (controller.signal.aborted) this.stats.cancelled++;
        else this.stats.failed++;
        record.reject(error);
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
        if (abortListener) {
          try { controller.signal.removeEventListener('abort', abortListener); } catch {}
        }
        this.activeControllers.delete(record.id);
        unlink();
        this.running--;
        this.runningKeys.delete(record.key);
        const queue = this.queues.get(record.key);
        if (queue?.length) this._activateKey(record.key);
        this._drain();
      });
  }

  _cancelQueued(record, error) {
    const queue = this.queues.get(record.key);
    if (!queue) return;
    const index = queue.indexOf(record);
    if (index === -1) return;
    queue.splice(index, 1);
    this.queued--;
    if (!queue.length) {
      this.queues.delete(record.key);
      this.roundRobinSet.delete(record.key);
      const rrIndex = this.roundRobin.indexOf(record.key);
      if (rrIndex !== -1) this.roundRobin.splice(rrIndex, 1);
    }
    this._detachAbort(record);
    this.stats.cancelled++;
    record.reject(error);
  }

  _detachAbort(record) {
    if (!record.abortListener || !record.signal) return;
    try { record.signal.removeEventListener('abort', record.abortListener); } catch {}
    record.abortListener = null;
  }
}

function linkSignal(source, controller) {
  if (!source) return () => {};
  if (source.aborted) controller.abort(source.reason);
  const listener = () => controller.abort(source.reason);
  source.addEventListener('abort', listener, { once: true });
  return () => {
    try { source.removeEventListener('abort', listener); } catch {}
  };
}

function abortReason(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : Object.assign(new Error('Live action was cancelled.'), { name: 'AbortError', code: 'LIVE_ACTION_CANCELLED' });
}

function integer(value, fallback, minimum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum ? number : fallback;
}

export default LiveActionScheduler;
