'use strict';

// src/redis/utils/json-stringify-pool.js
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

const WORKER_URL = new URL('./json-stringify-worker.js', import.meta.url);

const STATE_READY = 'ready';
const STATE_CLOSING = 'closing';
const STATE_CLOSED = 'closed';
const STATE_DEGRADED = 'degraded';
const STATE_DESTROYED = 'destroyed';

const WORKER_ALIVE = 'alive';
const WORKER_DEAD = 'dead';
const WORKER_RESPAWNING = 'respawning';

const DEFAULT_OPTIONS = Object.freeze({
  workers: undefined,

  maxInFlight: 4096,
  maxWorkerInFlight: 0,

  // Optional bounded queue. Disabled by default.
  maxQueued: 0,
  maxQueuedBytes: 64 * 1024 * 1024,

  // Preserve current default behavior.
  overflow: 'sync', // sync | reject | drop | queue

  strategy: 'auto', // auto | least-loaded | round-robin | shard | adaptive

  timeoutMs: 0,
  closeTimeoutMs: 5000,

  respawn: true,
  maxRespawnsPerWorker: 10,
  respawnWindowMs: 60_000,
  respawnBackoffMs: 250,
  respawnBackoffMaxMs: 5000,

  workerOptions: {},

  unrefWorkers: false,
  unrefTimers: false,
});

const VALID_OVERFLOW = new Set(['sync', 'reject', 'drop', 'queue']);
const VALID_STRATEGY = new Set(['auto', 'least-loaded', 'round-robin', 'shard', 'adaptive']);

export class JsonStringifyPoolError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'JsonStringifyPoolError';
    this.code = options.code || 'JSON_STRINGIFY_ERROR';
    this.workerIndex = options.workerIndex;
    this.jobId = options.jobId;
    this.toBuffer = options.toBuffer === true;
    this.fatal = options.fatal === true;
    this.cause = options.cause;
    this.valueKind = options.valueKind;
    this.bytes = options.bytes;
  }
}

function availableCpuCount() {
  if (typeof os.availableParallelism === 'function') return os.availableParallelism();
  return (os.cpus && os.cpus().length) || 2;
}

function toPositiveInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOverflow(value) {
  const v = String(value || DEFAULT_OPTIONS.overflow).toLowerCase();
  return VALID_OVERFLOW.has(v) ? v : DEFAULT_OPTIONS.overflow;
}

function normalizeStrategy(value) {
  const v = String(value || DEFAULT_OPTIONS.strategy).toLowerCase();
  return VALID_STRATEGY.has(v) ? v : DEFAULT_OPTIONS.strategy;
}

function normalizeWorkerOptions(workerOptions) {
  if (!workerOptions || typeof workerOptions !== 'object' || Array.isArray(workerOptions)) {
    return Object.freeze({});
  }

  // The worker owns semantic validation. The pool only creates a stable object
  // so it can forward the same reference without per-job allocation.
  return Object.freeze({ ...workerOptions });
}

function normalizeOptions(options = {}) {
  const cpuCount = availableCpuCount();
  const workers = Math.max(
    1,
    toPositiveInteger(options.workers, Math.min(4, Math.max(1, cpuCount - 1)), 1),
  );

  const maxInFlight = Math.max(
    1,
    toPositiveInteger(options.maxInFlight, DEFAULT_OPTIONS.maxInFlight, 1),
  );

  const derivedMaxWorker = Math.max(1, Math.ceil(maxInFlight / workers));

  return {
    workers,
    maxInFlight,

    maxWorkerInFlight: Math.max(
      1,
      toPositiveInteger(options.maxWorkerInFlight, derivedMaxWorker, 0) || derivedMaxWorker,
    ),

    maxQueued: Math.max(0, toPositiveInteger(options.maxQueued, DEFAULT_OPTIONS.maxQueued, 0)),
    maxQueuedBytes: Math.max(0, toPositiveInteger(options.maxQueuedBytes, DEFAULT_OPTIONS.maxQueuedBytes, 0)),

    overflow: normalizeOverflow(options.overflow),
    strategy: normalizeStrategy(options.strategy),

    timeoutMs: Math.max(0, toPositiveInteger(options.timeoutMs, DEFAULT_OPTIONS.timeoutMs, 0)),
    closeTimeoutMs: Math.max(0, toPositiveInteger(options.closeTimeoutMs, DEFAULT_OPTIONS.closeTimeoutMs, 0)),

    respawn: options.respawn !== false,
    maxRespawnsPerWorker: Math.max(
      0,
      toPositiveInteger(options.maxRespawnsPerWorker, DEFAULT_OPTIONS.maxRespawnsPerWorker, 0),
    ),
    respawnWindowMs: Math.max(1, toPositiveInteger(options.respawnWindowMs, DEFAULT_OPTIONS.respawnWindowMs, 1)),
    respawnBackoffMs: Math.max(0, toPositiveInteger(options.respawnBackoffMs, DEFAULT_OPTIONS.respawnBackoffMs, 0)),
    respawnBackoffMaxMs: Math.max(0, toPositiveInteger(options.respawnBackoffMaxMs, DEFAULT_OPTIONS.respawnBackoffMaxMs, 0)),

    workerOptions: normalizeWorkerOptions(options.workerOptions),

    unrefWorkers: options.unrefWorkers === true,
    unrefTimers: options.unrefTimers === true,
  };
}

function safeStringifySync(value) {
  const out = JSON.stringify(value);
  return out === undefined ? 'undefined' : out;
}

function estimateValueBytes(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;

  // Do not stringify here. The worker owns serialization policy.
  return 0;
}

function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

function makeError(code, message, meta = {}) {
  return new JsonStringifyPoolError(message, { code, ...meta });
}

function wrapError(err, code, meta = {}) {
  if (err instanceof JsonStringifyPoolError) return err;

  const out = makeError(code, err?.message || String(err), {
    ...meta,
    cause: err,
  });

  if (err?.stack) out.stack = err.stack;
  return out;
}

function createMetrics() {
  return {
    createdAt: Date.now(),

    stringified: 0,
    stringifiedToBuffer: 0,
    failed: 0,
    timeouts: 0,
    aborted: 0,

    overflowRejected: 0,
    overflowSync: 0,
    overflowDropped: 0,
    overflowQueued: 0,

    backpressureEvents: 0,

    workerRespawns: 0,
    workerErrors: 0,
    workerExits: 0,
    workerRespawnLimit: 0,

    postMessageFailures: 0,

    bytesProduced: 0,
    totalLatencyMs: 0,
    maxLatencyMs: 0,

    queued: 0,
    dequeued: 0,
    queueMaxDepth: 0,
    inFlightMax: 0,

    lastError: null,
  };
}

function cloneMetrics(m, pool) {
  const completed = m.stringified + m.stringifiedToBuffer + m.failed;
  return {
    workers: pool.workers,
    state: pool._state,
    inFlight: pool._inFlight,
    maxInFlight: pool.maxInFlight,
    queued: pool._queue.length,
    maxQueued: pool.maxQueued,

    stringified: m.stringified,
    stringifiedToBuffer: m.stringifiedToBuffer,
    failed: m.failed,
    timeouts: m.timeouts,
    aborted: m.aborted,

    overflowRejected: m.overflowRejected,
    overflowSync: m.overflowSync,
    overflowDropped: m.overflowDropped,
    overflowQueued: m.overflowQueued,

    backpressureEvents: m.backpressureEvents,

    workerRespawns: m.workerRespawns,
    workerErrors: m.workerErrors,
    workerExits: m.workerExits,
    workerRespawnLimit: m.workerRespawnLimit,

    postMessageFailures: m.postMessageFailures,

    bytesProduced: m.bytesProduced,
    avgLatencyMs: completed > 0 ? m.totalLatencyMs / completed : 0,
    maxLatencyMs: m.maxLatencyMs,

    queueMaxDepth: m.queueMaxDepth,
    inFlightMax: m.inFlightMax,

    uptimeMs: Date.now() - m.createdAt,
    lastError: m.lastError,
  };
}

function valueKind(value) {
  if (value === null) return 'null';
  if (Buffer.isBuffer(value)) return 'buffer';
  if (value instanceof ArrayBuffer) return 'arraybuffer';
  if (ArrayBuffer.isView(value)) return value.constructor?.name || 'typedarray';
  if (value instanceof Map) return 'map';
  if (value instanceof Set) return 'set';
  if (value instanceof Date) return 'date';
  if (value instanceof Error) return 'error';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

export class JsonStringifyPool extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeOptions(options);

    this.workers = this.options.workers;
    this.maxInFlight = this.options.maxInFlight;
    this.maxWorkerInFlight = this.options.maxWorkerInFlight;
    this.maxQueued = this.options.maxQueued;
    this.overflow = this.options.overflow;
    this.strategy = this.options.strategy;
    this.workerOptions = this.options.workerOptions;

    this._state = STATE_READY;
    this._closing = false;
    this._destroyed = false;

    this._nextId = 1;
    this._roundRobin = 0;
    this._inFlight = 0;

    this._queue = [];
    this._queueBytes = 0;

    this._metrics = createMetrics();

    this._closePromise = null;
    this._closeResolve = null;
    this._closeTimer = null;

    this._pool = new Array(this.workers);
    for (let i = 0; i < this.workers; i++) {
      this._pool[i] = this._spawnWorker(i, 0, []);
    }
  }

  isReady() {
    return this._state === STATE_READY || this._state === STATE_DEGRADED;
  }

  isClosing() {
    return this._state === STATE_CLOSING;
  }

  isClosed() {
    return this._state === STATE_CLOSED;
  }

  isDestroyed() {
    return this._state === STATE_DESTROYED;
  }

  stringify(value, shardKey, opts = undefined) {
    return this._dispatch(value, shardKey, false, opts);
  }

  stringifyToBuffer(value, shardKey, opts = undefined) {
    return this._dispatch(value, shardKey, true, opts);
  }

  async close({ timeoutMs } = {}) {
    if (this.isClosed() || this.isDestroyed()) return;
    if (this._closePromise) return this._closePromise;

    this._state = STATE_CLOSING;
    this._closing = true;
    this._safeEmit('closing', this.snapshot());

    const limit = Math.max(0, toPositiveInteger(timeoutMs, this.options.closeTimeoutMs, 0));

    this._closePromise = new Promise((resolve) => {
      this._closeResolve = resolve;

      if (limit > 0) {
        this._closeTimer = setTimeout(() => {
          this._rejectQueued(makeError('JSON_STRINGIFY_POOL_CLOSED', 'JsonStringifyPool close timeout reached'));
          this._rejectAllPending(makeError('JSON_STRINGIFY_POOL_CLOSED', 'JsonStringifyPool close timeout reached'));
          this._terminateWorkers();
          this._markClosed();
          resolve();
        }, limit);
        this._maybeUnref(this._closeTimer);
      }

      this._drainQueue();
      this._checkCloseDrain();
    });

    return this._closePromise;
  }

  destroy() {
    if (this.isDestroyed()) return;

    this._state = STATE_DESTROYED;
    this._closing = true;
    this._destroyed = true;

    if (this._closeTimer) clearTimeout(this._closeTimer);
    this._closeTimer = null;

    this._rejectQueued(makeError('JSON_STRINGIFY_POOL_DESTROYED', 'JsonStringifyPool destroyed'));
    this._rejectAllPending(makeError('JSON_STRINGIFY_POOL_DESTROYED', 'JsonStringifyPool destroyed'));
    this._terminateWorkers();

    this._safeEmit('destroy');
  }

  terminate() {
    this.destroy();
  }

  metrics() {
    return cloneMetrics(this._metrics, this);
  }

  resetMetrics() {
    this._metrics = createMetrics();

    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec) continue;
      rec.stringified = 0;
      rec.stringifiedToBuffer = 0;
      rec.failed = 0;
      rec.lastError = null;
    }

    return this;
  }

  snapshot() {
    return {
      state: this._state,
      workers: this._pool.map((rec) => ({
        index: rec.index,
        alive: rec.alive,
        state: rec.state,
        load: rec.load,
        pending: rec.pending.size,
        generation: rec.generation,
        stringified: rec.stringified,
        stringifiedToBuffer: rec.stringifiedToBuffer,
        failed: rec.failed,
        respawns: rec.respawnTimestamps.length,
        lastError: rec.lastError,
      })),
      inFlight: this._inFlight,
      maxInFlight: this.maxInFlight,
      maxWorkerInFlight: this.maxWorkerInFlight,
      queued: this._queue.length,
      maxQueued: this.maxQueued,
      queueBytes: this._queueBytes,
      maxQueuedBytes: this.options.maxQueuedBytes,
      overflow: this.overflow,
      strategy: this.strategy,
      metrics: this.metrics(),
    };
  }

  health() {
    const alive = this._pool.filter((w) => w && w.alive).length;
    const pressureRatio = this.maxInFlight > 0 ? this._inFlight / this.maxInFlight : 0;
    const queueRatio = this.maxQueued > 0 ? this._queue.length / this.maxQueued : 0;

    let status = 'ok';
    if (this.isDestroyed()) status = 'destroyed';
    else if (this.isClosed()) status = 'closed';
    else if (this.isClosing()) status = 'closing';
    else if (alive === 0) status = 'down';
    else if (this._state === STATE_DEGRADED) status = 'degraded';
    else if (pressureRatio >= 0.85 || queueRatio >= 0.85) status = 'pressure';

    return {
      status,
      state: this._state,
      aliveWorkers: alive,
      workers: this.workers,
      inFlight: this._inFlight,
      maxInFlight: this.maxInFlight,
      pressureRatio,
      queued: this._queue.length,
      maxQueued: this.maxQueued,
      queueRatio,
      lastError: this._metrics.lastError,
    };
  }

  _dispatch(value, shardKey, toBuffer, opts = undefined) {
    if (this.isDestroyed()) {
      return Promise.reject(makeError('JSON_STRINGIFY_POOL_DESTROYED', 'JsonStringifyPool is destroyed', { toBuffer }));
    }

    if (this.isClosed()) {
      return Promise.reject(makeError('JSON_STRINGIFY_POOL_CLOSED', 'JsonStringifyPool is closed', { toBuffer }));
    }

    if (this.isClosing()) {
      return Promise.reject(makeError('JSON_STRINGIFY_POOL_CLOSING', 'JsonStringifyPool is closing', { toBuffer }));
    }

    const jobOptions = opts && typeof opts === 'object' ? opts : {};

    if (jobOptions.signal?.aborted) {
      this._metrics.aborted++;
      return Promise.reject(makeError('JSON_STRINGIFY_POOL_ABORTED', 'JSON stringify job aborted before dispatch', {
        toBuffer,
      }));
    }

    const workerOptions =
      jobOptions.workerOptions && typeof jobOptions.workerOptions === 'object'
        ? Object.freeze({ ...this.workerOptions, ...jobOptions.workerOptions })
        : this.workerOptions;

    const pressure = this._pressureFor(shardKey);
    if (pressure) {
      return this._handleOverflow(value, shardKey, toBuffer, jobOptions, workerOptions, pressure);
    }

    return new Promise((resolve, reject) => {
      const job = this._createJob(value, shardKey, toBuffer, jobOptions, workerOptions, resolve, reject);
      this._dispatchJob(job);
    });
  }

  _createJob(value, shardKey, toBuffer, opts, workerOptions, resolve, reject) {
    const timeoutMs = Math.max(0, toPositiveInteger(opts.timeoutMs, this.options.timeoutMs, 0));

    const job = {
      id: 0,
      value,
      shardKey,
      toBuffer,
      resolve,
      reject,
      timeoutMs,
      signal: opts.signal,
      abortHandler: null,
      timer: null,
      record: null,
      startedAt: 0,
      queuedAt: performance.now(),
      status: 'new',
      workerOptions,
      valueKind: valueKind(value),
      estimatedBytes: estimateValueBytes(value),
    };

    this._attachJobGuards(job);
    return job;
  }

  _attachJobGuards(job) {
    if (job.timeoutMs > 0) {
      job.timer = setTimeout(() => this._timeoutJob(job), job.timeoutMs);
      this._maybeUnref(job.timer);
    }

    if (job.signal) {
      job.abortHandler = () => this._abortJob(job);
      job.signal.addEventListener('abort', job.abortHandler, { once: true });
    }
  }

  _cleanupJob(job) {
    if (job.timer) clearTimeout(job.timer);
    job.timer = null;

    if (job.signal && job.abortHandler) {
      try { job.signal.removeEventListener('abort', job.abortHandler); } catch {}
    }
    job.abortHandler = null;
  }

  _dispatchJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    const record = this._pickWorker(job.shardKey, true);

    if (!record) {
      this._handleOverflowForJob(job, {
        reason: 'no_worker',
      });
      return;
    }

    if (this._inFlight >= this.maxInFlight || record.load >= this.maxWorkerInFlight) {
      this._handleOverflowForJob(job, {
        reason: 'capacity',
        workerIndex: record.index,
      });
      return;
    }

    const id = this._nextRequestId(record);

    job.id = id;
    job.record = record;
    job.status = 'pending';
    job.startedAt = performance.now();

    record.pending.set(id, job);
    record.load++;
    this._inFlight++;

    if (this._inFlight > this._metrics.inFlightMax) {
      this._metrics.inFlightMax = this._inFlight;
    }

    try {
      if (!record.alive || this.isClosed() || this.isDestroyed()) {
        throw makeError('JSON_STRINGIFY_POOL_CLOSED', 'JsonStringifyPool is not dispatchable', {
          workerIndex: record.index,
          jobId: id,
          toBuffer: job.toBuffer,
        });
      }

      record.worker.postMessage({
        id,
        value: job.value,
        toBuffer: job.toBuffer,
        options: job.workerOptions,
      });
    } catch (err) {
      record.pending.delete(id);
      record.load = Math.max(0, record.load - 1);
      this._inFlight = Math.max(0, this._inFlight - 1);

      this._metrics.postMessageFailures++;

      this._cleanupJob(job);
      job.status = 'failed';

      if (this.overflow === 'sync') {
        this._metrics.overflowSync++;
        try {
          const text = safeStringifySync(job.value);
          job.resolve(job.toBuffer ? Buffer.from(text, 'utf8') : text);
        } catch (syncErr) {
          job.reject(wrapError(syncErr, 'JSON_STRINGIFY_ERROR', {
            workerIndex: record.index,
            jobId: id,
            toBuffer: job.toBuffer,
            valueKind: job.valueKind,
          }));
        }
      } else {
        job.reject(wrapError(err, 'JSON_STRINGIFY_POSTMESSAGE_FAILED', {
          workerIndex: record.index,
          jobId: id,
          toBuffer: job.toBuffer,
          valueKind: job.valueKind,
        }));
      }

      this._drainQueue();
      this._checkCloseDrain();
    }
  }

  _nextRequestId(record) {
    for (let i = 0; i < 2048; i++) {
      const id = this._nextId++;
      if (this._nextId > Number.MAX_SAFE_INTEGER) this._nextId = 1;
      if (!record.pending.has(id)) return id;
    }

    throw makeError('JSON_STRINGIFY_POOL_OVERFLOW', 'Unable to allocate JSON stringify job id', {
      workerIndex: record.index,
    });
  }

  _spawnWorker(index, generation = 0, respawnTimestamps = []) {
    const worker = new Worker(WORKER_URL, { type: 'module' });

    if (this.options.unrefWorkers && typeof worker.unref === 'function') {
      worker.unref();
    }

    const record = {
      index,
      worker,
      pending: new Map(),
      load: 0,

      alive: true,
      state: WORKER_ALIVE,
      generation,

      stringified: 0,
      stringifiedToBuffer: 0,
      failed: 0,

      respawnTimestamps,
      respawnTimer: null,
      lastError: null,
      createdAt: Date.now(),
    };

    worker.on('online', () => {
      if (this._pool[index] !== record || this.isDestroyed()) return;
      record.alive = true;
      record.state = WORKER_ALIVE;
      this._setStateFromWorkers();
      this._safeEmit('worker:ready', { index, generation });
      this._drainQueue();
    });

    worker.on('message', (msg) => {
      if (this._pool[index] !== record && record.pending.size === 0) return;
      this._handleWorkerMessage(record, msg);
    });

    worker.on('error', (err) => {
      this._handleWorkerFailure(record, err, 'JSON_STRINGIFY_WORKER_ERROR');
    });

    worker.on('exit', (code) => {
      if (this.isClosed() || this.isClosing() || this.isDestroyed()) return;

      this._metrics.workerExits++;

      this._handleWorkerFailure(
        record,
        makeError('JSON_STRINGIFY_WORKER_EXIT', `JSON stringify worker exited with code ${code}`, {
          workerIndex: index,
          fatal: code !== 0,
        }),
        'JSON_STRINGIFY_WORKER_EXIT',
      );
    });

    return record;
  }

  _handleWorkerMessage(record, msg) {
    const {
      id,
      ok,
      text,
      ab,
      off,
      len,
      error,
      code,
      bytes,
      durationMs,
      output,
      valueKind: workerValueKind,
      version,
    } = msg || {};

    const job = record.pending.get(id);
    if (!job) return;

    record.pending.delete(id);
    record.load = Math.max(0, record.load - 1);
    this._inFlight = Math.max(0, this._inFlight - 1);

    job.status = 'done';
    this._cleanupJob(job);

    const latency = performance.now() - job.startedAt;
    this._recordLatency(latency);

    if (ok === true || ok === 1) {
      const producedBytes = Number(bytes || len || 0);
      if (producedBytes > 0) this._metrics.bytesProduced += producedBytes;

      if (job.toBuffer) {
        record.stringifiedToBuffer++;
        this._metrics.stringifiedToBuffer++;

        if (ab) {
          job.resolve(Buffer.from(ab, off || 0, len));
        } else {
          job.resolve(Buffer.from(typeof text === 'string' ? text : 'undefined', 'utf8'));
        }
      } else {
        record.stringified++;
        this._metrics.stringified++;
        job.resolve(text);
      }

      this._drainQueue();
      this._checkCloseDrain();
      return;
    }

    record.failed++;
    this._metrics.failed++;

    const workerErr = makeError(
      code || 'JSON_STRINGIFY_ERROR',
      error?.message || error || 'JSON stringify failed',
      {
        workerIndex: record.index,
        jobId: id,
        toBuffer: job.toBuffer,
        valueKind: workerValueKind || job.valueKind,
        bytes,
      },
    );

    if (error?.name) workerErr.workerErrorName = error.name;
    if (error?.stack) workerErr.workerStack = error.stack;
    if (durationMs !== undefined) workerErr.workerDurationMs = durationMs;
    if (output !== undefined) workerErr.output = output;
    if (version !== undefined) workerErr.workerProtocolVersion = version;

    record.lastError = {
      code: workerErr.code,
      message: workerErr.message,
      at: Date.now(),
    };

    this._recordLastError(workerErr);
    job.reject(workerErr);

    this._drainQueue();
    this._checkCloseDrain();
  }

  _handleWorkerFailure(record, err, code) {
    if (!record || record.state === WORKER_RESPAWNING || record.state === WORKER_DEAD) return;

    const wrapped = wrapError(err, code, {
      workerIndex: record.index,
      fatal: true,
    });

    record.alive = false;
    record.state = WORKER_DEAD;
    record.lastError = {
      code: wrapped.code,
      message: wrapped.message,
      at: Date.now(),
    };

    this._metrics.workerErrors++;
    this._recordLastError(wrapped);

    this._safeEmit('worker:error', {
      index: record.index,
      error: wrapped,
    });

    this._failAllForWorker(record, wrapped);

    try { record.worker.removeAllListeners(); } catch {}
    try { record.worker.terminate(); } catch {}

    if (!this.options.respawn || this.isClosing() || this.isClosed() || this.isDestroyed()) {
      this._setStateFromWorkers();
      return;
    }

    this._scheduleRespawn(record);
  }

  _scheduleRespawn(record) {
    if (record.respawnTimer) return;

    const nowTs = Date.now();
    const cutoff = nowTs - this.options.respawnWindowMs;

    record.respawnTimestamps = record.respawnTimestamps.filter((ts) => ts >= cutoff);

    if (record.respawnTimestamps.length >= this.options.maxRespawnsPerWorker) {
      record.state = WORKER_DEAD;
      record.alive = false;

      const err = makeError('JSON_STRINGIFY_WORKER_RESPAWN_LIMIT', 'JSON stringify worker respawn limit reached', {
        workerIndex: record.index,
        fatal: true,
      });

      record.lastError = {
        code: err.code,
        message: err.message,
        at: Date.now(),
      };

      this._metrics.workerRespawnLimit++;
      this._recordLastError(err);
      this._setStateFromWorkers();

      this._safeEmit('worker:respawn_limit', {
        index: record.index,
        error: err,
      });

      return;
    }

    record.state = WORKER_RESPAWNING;
    record.respawnTimestamps.push(nowTs);

    const delay = Math.min(
      this.options.respawnBackoffMaxMs,
      this.options.respawnBackoffMs * Math.max(1, record.respawnTimestamps.length),
    );

    record.respawnTimer = setTimeout(() => {
      record.respawnTimer = null;

      if (this.isClosing() || this.isClosed() || this.isDestroyed()) return;

      const next = this._spawnWorker(
        record.index,
        record.generation + 1,
        record.respawnTimestamps,
      );

      this._pool[record.index] = next;
      this._metrics.workerRespawns++;

      this._safeEmit('worker:respawn', {
        index: record.index,
        generation: next.generation,
      });

      this._setStateFromWorkers();
      this._drainQueue();
    }, delay);

    this._maybeUnref(record.respawnTimer);
    this._setStateFromWorkers();
  }

  _failAllForWorker(record, err) {
    if (!record || record.pending.size === 0) return;

    for (const [, job] of record.pending.entries()) {
      record.pending.delete(job.id);
      record.load = Math.max(0, record.load - 1);
      this._inFlight = Math.max(0, this._inFlight - 1);

      job.status = 'failed';
      this._cleanupJob(job);

      this._metrics.failed++;
      job.reject(makeError(err.code || 'JSON_STRINGIFY_WORKER_ERROR', err.message, {
        workerIndex: record.index,
        jobId: job.id,
        toBuffer: job.toBuffer,
        cause: err,
      }));
    }

    this._drainQueue();
    this._checkCloseDrain();
  }

  _rejectAllPending(err) {
    for (let i = 0; i < this._pool.length; i++) {
      this._failAllForWorker(this._pool[i], err);
    }
  }

  _terminateWorkers() {
    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec) continue;

      if (rec.respawnTimer) {
        clearTimeout(rec.respawnTimer);
        rec.respawnTimer = null;
      }

      rec.alive = false;
      rec.state = WORKER_DEAD;

      try { rec.worker.removeAllListeners(); } catch {}
      try { rec.worker.terminate(); } catch {}
    }
  }

  _pressureFor(shardKey) {
    if (this._inFlight >= this.maxInFlight) {
      return {
        reason: 'pool_full',
        inFlight: this._inFlight,
        maxInFlight: this.maxInFlight,
      };
    }

    const worker = this._pickWorker(shardKey, true);

    if (!worker) {
      return {
        reason: 'no_worker',
        inFlight: this._inFlight,
        maxInFlight: this.maxInFlight,
      };
    }

    if (worker.load >= this.maxWorkerInFlight) {
      return {
        reason: 'worker_full',
        workerIndex: worker.index,
        workerLoad: worker.load,
        maxWorkerInFlight: this.maxWorkerInFlight,
      };
    }

    return null;
  }

  _handleOverflow(value, shardKey, toBuffer, opts, workerOptions, pressure) {
    if (this.overflow === 'sync') {
      this._metrics.overflowSync++;
      this._safeEmit('overflow', { policy: 'sync', ...pressure });

      try {
        const text = safeStringifySync(value);
        return Promise.resolve(toBuffer ? Buffer.from(text, 'utf8') : text);
      } catch (err) {
        return Promise.reject(wrapError(err, 'JSON_STRINGIFY_ERROR', { toBuffer }));
      }
    }

    if (this.overflow === 'drop') {
      this._metrics.overflowDropped++;
      this._safeEmit('overflow', { policy: 'drop', ...pressure });

      return Promise.reject(makeError('JSON_STRINGIFY_POOL_OVERFLOW', 'JsonStringifyPool dropped job due to overflow', {
        toBuffer,
        valueKind: valueKind(value),
      }));
    }

    if (this.overflow === 'queue') {
      return new Promise((resolve, reject) => {
        const job = this._createJob(value, shardKey, toBuffer, opts, workerOptions, resolve, reject);
        this._enqueueJob(job, pressure);
      });
    }

    this._metrics.overflowRejected++;
    this._safeEmit('overflow', { policy: 'reject', ...pressure });

    return Promise.reject(makeError('JSON_STRINGIFY_POOL_OVERFLOW', 'JsonStringifyPool overflow (maxInFlight reached)', {
      toBuffer,
      valueKind: valueKind(value),
    }));
  }

  _handleOverflowForJob(job, pressure) {
    if (this.overflow === 'queue') {
      this._enqueueJob(job, pressure);
      return;
    }

    if (this.overflow === 'sync') {
      this._metrics.overflowSync++;
      this._safeEmit('overflow', { policy: 'sync', ...pressure });

      this._cleanupJob(job);
      job.status = 'done';

      try {
        const text = safeStringifySync(job.value);
        job.resolve(job.toBuffer ? Buffer.from(text, 'utf8') : text);
      } catch (err) {
        job.reject(wrapError(err, 'JSON_STRINGIFY_ERROR', {
          toBuffer: job.toBuffer,
          valueKind: job.valueKind,
        }));
      }

      return;
    }

    if (this.overflow === 'drop') this._metrics.overflowDropped++;
    else this._metrics.overflowRejected++;

    this._safeEmit('overflow', { policy: this.overflow, ...pressure });

    this._cleanupJob(job);
    job.status = 'failed';
    job.reject(makeError('JSON_STRINGIFY_POOL_OVERFLOW', `JsonStringifyPool ${this.overflow} due to overflow`, {
      toBuffer: job.toBuffer,
      valueKind: job.valueKind,
    }));
  }

  _enqueueJob(job, pressure) {
    if (this.maxQueued <= 0) {
      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.overflowRejected++;
      job.reject(makeError('JSON_STRINGIFY_POOL_OVERFLOW', 'JsonStringifyPool queue disabled', {
        toBuffer: job.toBuffer,
      }));
      return;
    }

    if (
      this._queue.length >= this.maxQueued ||
      this._queueBytes + job.estimatedBytes > this.options.maxQueuedBytes
    ) {
      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.overflowRejected++;

      this._safeEmit('overflow', {
        policy: 'queue',
        queueFull: true,
        ...pressure,
      });

      job.reject(makeError('JSON_STRINGIFY_POOL_OVERFLOW', 'JsonStringifyPool queue overflow', {
        toBuffer: job.toBuffer,
        valueKind: job.valueKind,
      }));
      return;
    }

    job.status = 'queued';
    this._queue.push(job);
    this._queueBytes += job.estimatedBytes;

    this._metrics.overflowQueued++;
    this._metrics.queued++;
    if (this._queue.length > this._metrics.queueMaxDepth) {
      this._metrics.queueMaxDepth = this._queue.length;
    }

    this._metrics.backpressureEvents++;

    this._safeEmit('backpressure', {
      queued: this._queue.length,
      queueBytes: this._queueBytes,
      inFlight: this._inFlight,
      maxInFlight: this.maxInFlight,
      ...pressure,
    });
  }

  _drainQueue() {
    if (this._queue.length === 0) return;

    while (this._queue.length > 0) {
      if (this._inFlight >= this.maxInFlight) return;

      const job = this._queue[0];
      if (!job || job.status !== 'queued') {
        this._queue.shift();
        continue;
      }

      const worker = this._pickWorker(job.shardKey, true);
      if (!worker || worker.load >= this.maxWorkerInFlight) return;

      this._queue.shift();
      this._queueBytes = Math.max(0, this._queueBytes - job.estimatedBytes);
      this._metrics.dequeued++;

      this._dispatchJob(job);
    }

    this._safeEmit('queue:drain', { queued: this._queue.length });
  }

  _timeoutJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    this._metrics.timeouts++;

    const err = makeError('JSON_STRINGIFY_POOL_TIMEOUT', `JSON stringify job timed out after ${job.timeoutMs}ms`, {
      workerIndex: job.record?.index,
      jobId: job.id,
      toBuffer: job.toBuffer,
      valueKind: job.valueKind,
    });

    this._rejectJob(job, err);
    this._safeEmit('job:timeout', {
      jobId: job.id,
      workerIndex: job.record?.index,
      toBuffer: job.toBuffer,
    });
  }

  _abortJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    this._metrics.aborted++;

    const err = makeError('JSON_STRINGIFY_POOL_ABORTED', 'JSON stringify job aborted', {
      workerIndex: job.record?.index,
      jobId: job.id,
      toBuffer: job.toBuffer,
      valueKind: job.valueKind,
    });

    this._rejectJob(job, err);
    this._safeEmit('job:abort', {
      jobId: job.id,
      workerIndex: job.record?.index,
      toBuffer: job.toBuffer,
    });
  }

  _rejectJob(job, err) {
    if (job.status === 'queued') {
      this._removeQueuedJob(job);
    }

    if (job.status === 'pending' && job.record) {
      job.record.pending.delete(job.id);
      job.record.load = Math.max(0, job.record.load - 1);
      this._inFlight = Math.max(0, this._inFlight - 1);
    }

    job.status = 'failed';
    this._cleanupJob(job);
    job.reject(err);

    this._drainQueue();
    this._checkCloseDrain();
  }

  _removeQueuedJob(job) {
    const idx = this._queue.indexOf(job);
    if (idx !== -1) this._queue.splice(idx, 1);
    this._queueBytes = Math.max(0, this._queueBytes - job.estimatedBytes);
  }

  _rejectQueued(err) {
    const queued = this._queue;
    this._queue = [];
    this._queueBytes = 0;

    for (let i = 0; i < queued.length; i++) {
      const job = queued[i];
      this._cleanupJob(job);
      job.status = 'failed';
      job.reject(err);
    }
  }

  _pickWorker(shardKey, requireCapacity = false) {
    if (this._pool.length === 0) return null;

    const strategy = this.strategy;

    if (strategy === 'least-loaded') return this._leastLoadedWorker(requireCapacity);

    if (strategy === 'round-robin') return this._roundRobinWorker(requireCapacity);

    if (strategy === 'shard') {
      return shardKey == null
        ? this._leastLoadedWorker(requireCapacity)
        : this._shardedWorker(shardKey, requireCapacity, false);
    }

    if (strategy === 'adaptive') {
      if (shardKey != null) {
        const preferred = this._shardedWorker(shardKey, requireCapacity, false);
        if (preferred) return preferred;
      }
      return this._leastLoadedWorker(requireCapacity);
    }

    // auto: preserve shard affinity when possible, but avoid dead/full workers.
    if (shardKey != null) {
      const preferred = this._shardedWorker(shardKey, requireCapacity, true);
      if (preferred) return preferred;
    }

    return this._leastLoadedWorker(requireCapacity);
  }

  _shardedWorker(shardKey, requireCapacity, allowFallback) {
    const key = typeof shardKey === 'string' ? shardKey : String(shardKey);
    const start = fnv1a(key) % this._pool.length;

    for (let i = 0; i < this._pool.length; i++) {
      const idx = (start + i) % this._pool.length;
      const rec = this._pool[idx];
      if (!this._workerUsable(rec, requireCapacity)) continue;

      // strict shard mode uses the first matching live shard route.
      if (!allowFallback && idx !== start) return null;

      return rec;
    }

    return null;
  }

  _leastLoadedWorker(requireCapacity) {
    let best = null;

    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!this._workerUsable(rec, requireCapacity)) continue;
      if (!best || rec.load < best.load) best = rec;
    }

    return best;
  }

  _roundRobinWorker(requireCapacity) {
    for (let i = 0; i < this._pool.length; i++) {
      const idx = this._roundRobin++ % this._pool.length;
      const rec = this._pool[idx];
      if (this._workerUsable(rec, requireCapacity)) return rec;
    }
    return null;
  }

  _workerUsable(rec, requireCapacity) {
    if (!rec || !rec.alive || rec.state !== WORKER_ALIVE) return false;
    if (requireCapacity && rec.load >= this.maxWorkerInFlight) return false;
    return true;
  }

  _totalInFlight() {
    return this._inFlight;
  }

  _recordLatency(ms) {
    this._metrics.totalLatencyMs += ms;
    if (ms > this._metrics.maxLatencyMs) this._metrics.maxLatencyMs = ms;
  }

  _recordLastError(err) {
    this._metrics.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: Date.now(),
    };
  }

  _setStateFromWorkers() {
    if (this.isClosing() || this.isClosed() || this.isDestroyed()) return;

    const alive = this._pool.filter((rec) => rec && rec.alive).length;
    const next = alive === this.workers ? STATE_READY : STATE_DEGRADED;

    if (this._state !== next) {
      this._state = next;
      if (next === STATE_DEGRADED) {
        this._safeEmit('degraded', this.health());
      }
    }
  }

  _checkCloseDrain() {
    if (!this.isClosing()) return;

    this._drainQueue();

    if (this._queue.length === 0 && this._inFlight === 0) {
      this._terminateWorkers();
      this._markClosed();

      if (this._closeResolve) {
        const resolve = this._closeResolve;
        this._closeResolve = null;
        resolve();
      }
    }
  }

  _markClosed() {
    if (this._closeTimer) clearTimeout(this._closeTimer);
    this._closeTimer = null;

    if (!this.isDestroyed()) this._state = STATE_CLOSED;
    this._closing = true;
    this._safeEmit('close');
  }

  _maybeUnref(timer) {
    if (this.options.unrefTimers && timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  _safeEmit(event, payload) {
    if (this.listenerCount(event) === 0) return false;

    for (const listener of this.listeners(event)) {
      try {
        listener(payload);
      } catch {
        // Observability must never break serialization.
      }
    }

    return true;
  }
}
