'use strict';

// src/redis/utils/json-pool.js
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

// NOTE: We intentionally do NOT transfer ArrayBuffers from socket chunks.
// Pub/Sub payload Buffers can be subarrays of a shared chunk; transferring could break other views.
// Structured clone copies safely by default.
//
// Transfer support exists only as an explicit opt-in and never transfers Buffer-backed
// Redis parser slices.
const WORKER_URL = new URL('./json-worker.js', import.meta.url);

const STATE_READY = 'ready';
const STATE_CLOSING = 'closing';
const STATE_CLOSED = 'closed';
const STATE_DEGRADED = 'degraded';

const WORKER_ALIVE = 'alive';
const WORKER_RESPAWNING = 'respawning';
const WORKER_DEAD = 'dead';

const DEFAULT_OPTIONS = Object.freeze({
  workers: undefined,
  maxInFlight: 4096,
  maxWorkerInFlight: 0, // 0 = auto derive from maxInFlight/workers
  maxQueued: 0,
  maxQueuedBytes: 64 * 1024 * 1024,
  maxPayloadBytes: 32 * 1024 * 1024,

  overflow: 'reject', // reject | sync | drop | queue
  strategy: 'auto',   // auto | least-loaded | round-robin | shard | adaptive

  timeoutMs: 0,
  closeTimeoutMs: 5000,

  transfer: false,
  strictTypes: false,
  passThroughObjects: false,

  respawn: true,
  respawnLimit: 16,
  respawnDelayBaseMs: 50,
  respawnDelayMaxMs: 2000,

  unrefWorkers: false,
  unrefTimers: false,
});

export class JsonPoolError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'JsonPoolError';
    this.code = options.code || 'JSON_POOL_ERROR';
    this.workerIndex = options.workerIndex;
    this.jobId = options.jobId;
    this.payloadBytes = options.payloadBytes;
    this.fatal = options.fatal === true;
    this.cause = options.cause;
  }
}

function cpuCount() {
  if (typeof os.availableParallelism === 'function') return os.availableParallelism();
  return (os.cpus && os.cpus().length) || 2;
}

function toPositiveInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOverflow(value) {
  const s = String(value || DEFAULT_OPTIONS.overflow).toLowerCase();
  return ['reject', 'sync', 'drop', 'queue'].includes(s) ? s : DEFAULT_OPTIONS.overflow;
}

function normalizeStrategy(value) {
  const s = String(value || DEFAULT_OPTIONS.strategy).toLowerCase();
  return ['auto', 'least-loaded', 'round-robin', 'shard', 'adaptive'].includes(s)
    ? s
    : DEFAULT_OPTIONS.strategy;
}

function normalizeOptions(options = {}) {
  const cpus = cpuCount();
  const workers = Math.max(
    1,
    toPositiveInteger(options.workers, Math.min(4, Math.max(1, cpus - 1)), 1),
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
    maxPayloadBytes: Math.max(0, toPositiveInteger(options.maxPayloadBytes, DEFAULT_OPTIONS.maxPayloadBytes, 0)),

    overflow: normalizeOverflow(options.overflow),
    strategy: normalizeStrategy(options.strategy),

    timeoutMs: Math.max(0, toPositiveInteger(options.timeoutMs, DEFAULT_OPTIONS.timeoutMs, 0)),
    closeTimeoutMs: Math.max(0, toPositiveInteger(options.closeTimeoutMs, DEFAULT_OPTIONS.closeTimeoutMs, 0)),

    transfer: options.transfer === true,
    strictTypes: options.strictTypes === true,
    passThroughObjects: options.passThroughObjects === true,

    respawn: options.respawn !== false,
    respawnLimit: Math.max(0, toPositiveInteger(options.respawnLimit, DEFAULT_OPTIONS.respawnLimit, 0)),
    respawnDelayBaseMs: Math.max(0, toPositiveInteger(options.respawnDelayBaseMs, DEFAULT_OPTIONS.respawnDelayBaseMs, 0)),
    respawnDelayMaxMs: Math.max(0, toPositiveInteger(options.respawnDelayMaxMs, DEFAULT_OPTIONS.respawnDelayMaxMs, 0)),

    unrefWorkers: options.unrefWorkers === true,
    unrefTimers: options.unrefTimers === true,
  };
}

function createMetrics() {
  return {
    createdAt: Date.now(),

    parsed: 0,
    failed: 0,
    timeouts: 0,
    aborted: 0,

    overflowRejected: 0,
    overflowSync: 0,
    overflowDropped: 0,
    overflowQueued: 0,

    workerRespawns: 0,
    workerErrors: 0,
    workerExits: 0,

    bytesParsed: 0,
    totalLatencyMs: 0,
    maxLatencyMs: 0,

    queued: 0,
    dequeued: 0,
    queueMaxDepth: 0,
    inFlightMax: 0,

    postMessageFailures: 0,
    payloadUnsupported: 0,
    payloadTooLarge: 0,
  };
}

function cloneMetrics(m, pool) {
  const avgLatencyMs = m.parsed + m.failed > 0
    ? m.totalLatencyMs / (m.parsed + m.failed)
    : 0;

  return {
    workers: pool.workers,
    state: pool._state,
    inFlight: pool._inFlight,
    maxInFlight: pool.maxInFlight,
    queued: pool._queue.length,
    maxQueued: pool.maxQueued,

    parsed: m.parsed,
    failed: m.failed,
    timeouts: m.timeouts,
    aborted: m.aborted,

    overflowRejected: m.overflowRejected,
    overflowSync: m.overflowSync,
    overflowDropped: m.overflowDropped,
    overflowQueued: m.overflowQueued,

    workerRespawns: m.workerRespawns,
    workerErrors: m.workerErrors,
    workerExits: m.workerExits,

    bytesParsed: m.bytesParsed,
    avgLatencyMs,
    maxLatencyMs: m.maxLatencyMs,

    queueMaxDepth: m.queueMaxDepth,
    inFlightMax: m.inFlightMax,

    postMessageFailures: m.postMessageFailures,
    payloadUnsupported: m.payloadUnsupported,
    payloadTooLarge: m.payloadTooLarge,

    uptimeMs: Date.now() - m.createdAt,
  };
}

// Fast, simple hash (matches the style used elsewhere)
function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

function toUtf8String(payload) {
  if (payload == null) return '';
  if (typeof payload === 'string') return payload;
  if (Buffer.isBuffer(payload)) return payload.toString('utf8');

  if (payload instanceof ArrayBuffer) {
    return Buffer.from(payload).toString('utf8');
  }

  if (ArrayBuffer.isView(payload)) {
    return Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).toString('utf8');
  }

  return String(payload);
}

function payloadByteLength(payload) {
  if (payload == null) return 0;
  if (typeof payload === 'string') return Buffer.byteLength(payload);
  if (Buffer.isBuffer(payload)) return payload.length;
  if (payload instanceof ArrayBuffer) return payload.byteLength;
  if (ArrayBuffer.isView(payload)) return payload.byteLength;
  return Buffer.byteLength(String(payload));
}

function isBinaryView(payload) {
  return ArrayBuffer.isView(payload);
}

function isPlainUnsupportedObject(payload) {
  return payload &&
    typeof payload === 'object' &&
    !(payload instanceof ArrayBuffer) &&
    !ArrayBuffer.isView(payload) &&
    !Buffer.isBuffer(payload);
}

function isSafelyTransferable(payload) {
  // Never transfer Buffer. Redis parser payloads are often Buffer slices backed by a larger socket chunk.
  if (Buffer.isBuffer(payload)) return false;

  if (payload instanceof ArrayBuffer) return true;

  // Typed arrays/DataView are only considered safe if they cover the full backing ArrayBuffer.
  // This still detaches the caller's buffer, so it requires explicit opt-in.
  if (isBinaryView(payload)) {
    return payload.byteOffset === 0 && payload.byteLength === payload.buffer.byteLength;
  }

  return false;
}

function makeError(code, message, meta = {}) {
  return new JsonPoolError(message, { code, ...meta });
}

function makeWorkerError(err, code, meta = {}) {
  const e = makeError(code, err?.message || String(err), { ...meta, cause: err });
  if (err?.stack) e.stack = err.stack;
  return e;
}

function safeErrorMessage(err) {
  return err?.message || String(err);
}

export class JsonParsePool extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeOptions(options);

    this.workers = this.options.workers;
    this.maxInFlight = this.options.maxInFlight;
    this.maxWorkerInFlight = this.options.maxWorkerInFlight;
    this.maxQueued = this.options.maxQueued;
    this.overflow = this.options.overflow;

    this._state = STATE_READY;
    this._closing = false;
    this._closed = false;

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
      this._pool[i] = this._spawnWorker(i, 0);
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

  parse(payload, shardKey, opts = undefined) {
    const jobOptions = opts && typeof opts === 'object' ? opts : {};

    if (this.isClosed()) {
      return Promise.reject(makeError('JSON_POOL_CLOSED', 'JsonParsePool is closed'));
    }

    if (this.isClosing()) {
      return Promise.reject(makeError('JSON_POOL_CLOSING', 'JsonParsePool is closing'));
    }

    if (jobOptions.signal?.aborted) {
      return Promise.reject(makeError('JSON_POOL_ABORTED', 'JSON parse job aborted before dispatch'));
    }

    if (this.options.passThroughObjects && isPlainUnsupportedObject(payload)) {
      return Promise.resolve(payload);
    }

    let normalized;
    try {
      normalized = this._normalizePayload(payload);
    } catch (err) {
      return Promise.reject(err);
    }

    const pressure = this._isUnderPressure(normalized.shardKey ?? shardKey);
    if (pressure) {
      return this._handleOverflow(normalized, shardKey, jobOptions, pressure);
    }

    return this._createAndDispatch(normalized, shardKey, jobOptions);
  }

  async close({ timeoutMs } = {}) {
    if (this.isClosed()) return;
    if (this._closePromise) return this._closePromise;

    this._state = STATE_CLOSING;
    this._closing = true;
    this.emit('closing', this.snapshot());

    const limit = Math.max(0, toPositiveInteger(timeoutMs, this.options.closeTimeoutMs, 0));

    this._closePromise = new Promise((resolve) => {
      this._closeResolve = resolve;

      if (limit > 0) {
        this._closeTimer = setTimeout(() => {
          this._rejectQueued(makeError('JSON_POOL_CLOSED', 'JsonParsePool close timeout reached'));
          this._rejectAllPending(makeError('JSON_POOL_CLOSED', 'JsonParsePool close timeout reached'));
          this._terminateWorkers();
          this._markClosed();
          resolve();
        }, limit);
        this._maybeUnref(this._closeTimer);
      }

      this._checkCloseDrain();
    });

    return this._closePromise;
  }

  destroy() {
    if (this.isClosed()) return;

    this._state = STATE_CLOSED;
    this._closing = true;
    this._closed = true;

    if (this._closeTimer) clearTimeout(this._closeTimer);
    this._closeTimer = null;

    this._rejectQueued(makeError('JSON_POOL_DESTROYED', 'JsonParsePool destroyed'));
    this._rejectAllPending(makeError('JSON_POOL_DESTROYED', 'JsonParsePool destroyed'));
    this._terminateWorkers();

    this.emit('destroy');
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
      rec.parsed = 0;
      rec.failed = 0;
      rec.respawns = 0;
      rec.lastError = null;
    }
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
        parsed: rec.parsed,
        failed: rec.failed,
        respawns: rec.respawns,
        generation: rec.generation,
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
      strategy: this.options.strategy,
      metrics: this.metrics(),
    };
  }

  health() {
    const alive = this._pool.filter((w) => w && w.alive).length;
    const pressureRatio = this.maxInFlight > 0 ? this._inFlight / this.maxInFlight : 0;
    const queueRatio = this.maxQueued > 0 ? this._queue.length / this.maxQueued : 0;

    let status = 'ok';
    if (this.isClosed()) status = 'closed';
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
      lastErrors: this._pool
        .filter((w) => w?.lastError)
        .map((w) => ({ index: w.index, error: w.lastError })),
    };
  }

  _spawnWorker(index, generation) {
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

      parsed: 0,
      failed: 0,
      respawns: 0,
      lastError: null,

      respawnTimer: null,
      createdAt: Date.now(),
    };

    worker.on('online', () => {
      if (this._pool[index] !== record || this.isClosed()) return;
      record.alive = true;
      record.state = WORKER_ALIVE;
      this.emit('worker:ready', { index, generation });
    });

    worker.on('message', (msg) => {
      if (this._pool[index] !== record && record.pending.size === 0) return;
      this._handleWorkerMessage(record, msg);
    });

    worker.on('error', (err) => {
      this._handleWorkerFailure(record, err, 'JSON_WORKER_ERROR');
    });

    worker.on('exit', (code) => {
      if (this.isClosed() || this.isClosing()) {
        this._failAllForWorker(
          record,
          makeError('JSON_WORKER_EXIT', 'JSON worker exited', { workerIndex: index }),
        );
        return;
      }

      if (code !== 0) {
        this._handleWorkerFailure(
          record,
          makeError('JSON_WORKER_EXIT', `JSON worker exited with code ${code}`, {
            workerIndex: index,
            fatal: true,
          }),
          'JSON_WORKER_EXIT',
        );
      } else {
        record.alive = false;
        record.state = WORKER_DEAD;
        this._setDegradedIfNeeded();
      }
    });

    return record;
  }

 
    _handleWorkerMessage(record, msg) {
    const {
      id,
      ok,
      json,
      error,
      code,
      name,
      offset,
      payloadBytes,
      bytes,
      durationMs,
      stack,
    } = msg || {};

    const job = record.pending.get(id);
    if (!job) return;

    record.pending.delete(id);
    record.load--;
    this._inFlight--;

    job.status = 'done';
    this._cleanupJob(job);

    const latency = performance.now() - job.startedAt;
    this._recordLatency(latency);

    if (ok === true || ok === 1) {
      record.parsed++;
      this._metrics.parsed++;
      this._metrics.bytesParsed += job.payloadBytes;
      job.resolve(json);

      this._drainQueue();
      this._checkCloseDrain();
      return;
    }

    record.failed++;
    this._metrics.failed++;

    const err = makeError(
      code || 'JSON_PARSE_ERROR',
      error || 'JSON parse failed',
      {
        workerIndex: record.index,
        jobId: id,
        payloadBytes: payloadBytes ?? bytes ?? job.payloadBytes,
      },
    );

    // Preserve worker-side diagnostics without losing the JsonPoolError identity.
    if (name) err.workerErrorName = name;
    if (offset !== undefined) err.offset = offset;
    if (bytes !== undefined) err.bytes = bytes;
    if (durationMs !== undefined) err.workerDurationMs = durationMs;

    // Stack is only sent by the worker if includeStack was enabled.
    if (stack) err.workerStack = stack;

    record.lastError = {
      code: err.code,
      message: err.message,
      workerErrorName: err.workerErrorName,
      offset: err.offset,
      payloadBytes: err.payloadBytes,
      at: Date.now(),
    };

    job.reject(err);

    this._drainQueue();
    this._checkCloseDrain();
  }

  _handleWorkerFailure(record, err, code) {
    const wrapped = err instanceof JsonPoolError
      ? err
      : makeWorkerError(err, code, { workerIndex: record.index, fatal: true });

    record.alive = false;
    record.state = WORKER_DEAD;
    record.lastError = {
      code: wrapped.code,
      message: wrapped.message,
      at: Date.now(),
    };

    this._metrics.workerErrors++;
    this.emit('worker:error', { index: record.index, error: wrapped });

    this._failAllForWorker(record, wrapped);

    if (!this.options.respawn || this.isClosed() || this.isClosing()) {
      this._setDegradedIfNeeded();
      return;
    }

    this._scheduleRespawn(record);
  }

  _scheduleRespawn(record) {
    if (record.respawnTimer) return;

    if (record.respawns >= this.options.respawnLimit) {
      record.lastError = {
        code: 'JSON_WORKER_RESPAWN_LIMIT',
        message: 'JSON worker respawn limit reached',
        at: Date.now(),
      };
      this._setDegradedIfNeeded();
      this.emit('worker:respawn_limit', { index: record.index, respawns: record.respawns });
      return;
    }

    record.state = WORKER_RESPAWNING;

    const delay = Math.min(
      this.options.respawnDelayMaxMs,
      this.options.respawnDelayBaseMs * Math.pow(2, record.respawns),
    );

    record.respawnTimer = setTimeout(() => {
      record.respawnTimer = null;

      if (this.isClosed() || this.isClosing()) return;

      record.respawns++;
      this._metrics.workerRespawns++;

      const nextGeneration = record.generation + 1;
      const next = this._spawnWorker(record.index, nextGeneration);
      next.respawns = record.respawns;

      this._pool[record.index] = next;

      if (this._state === STATE_DEGRADED && this._hasAliveWorker()) {
        this._state = STATE_READY;
      }

      this.emit('worker:respawn', {
        index: record.index,
        generation: nextGeneration,
        respawns: next.respawns,
      });

      this._drainQueue();
    }, delay);

    this._maybeUnref(record.respawnTimer);
  }

  _failAllForWorker(record, err) {
    if (record.pending.size === 0) return;

    for (const [, job] of record.pending.entries()) {
      record.pending.delete(job.id);
      record.load = Math.max(0, record.load - 1);
      this._inFlight = Math.max(0, this._inFlight - 1);

      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.failed++;
      job.reject(makeError(err.code || 'JSON_WORKER_ERROR', err.message, {
        workerIndex: record.index,
        jobId: job.id,
        payloadBytes: job.payloadBytes,
        cause: err,
      }));
    }

    this._checkCloseDrain();
  }

  _rejectAllPending(err) {
    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec) continue;
      this._failAllForWorker(rec, err);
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

      try {
        rec.worker.removeAllListeners();
        rec.worker.terminate();
      } catch {}
    }
  }

  _createAndDispatch(normalized, shardKey, opts) {
    return new Promise((resolve, reject) => {
      const job = this._createJob(normalized, shardKey, opts, resolve, reject);
      this._dispatchJob(job);
    });
  }

  _createJob(normalized, shardKey, opts, resolve, reject) {
    const timeoutMs = Math.max(
      0,
      toPositiveInteger(opts.timeoutMs, this.options.timeoutMs, 0),
    );

    const job = {
      id: 0,
      payload: normalized.payload,
      transferList: normalized.transferList,
      payloadBytes: normalized.payloadBytes,
      shardKey,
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
      workerOptions: {
        strictTypes: this.options.strictTypes,
      },
    };

    this._attachJobGuards(job);
    return job;
  }

  _attachJobGuards(job) {
    if (job.timeoutMs > 0) {
      job.timer = setTimeout(() => {
        this._timeoutJob(job);
      }, job.timeoutMs);
      this._maybeUnref(job.timer);
    }

    if (job.signal) {
      job.abortHandler = () => {
        this._abortJob(job);
      };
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

    const record = this._pickWorker(job.shardKey);

    if (!record || !record.alive) {
      this._handleOverflowForJob(job, {
        reason: 'no_worker',
        workerIndex: undefined,
      });
      return;
    }

    if (record.load >= this.maxWorkerInFlight || this._inFlight >= this.maxInFlight) {
      this._handleOverflowForJob(job, {
        reason: 'worker_or_pool_full',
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
      if (this.isClosed()) {
        throw makeError('JSON_POOL_CLOSED', 'JsonParsePool is closed', {
          jobId: id,
          workerIndex: record.index,
          payloadBytes: job.payloadBytes,
        });
      }

      record.worker.postMessage(
        {
          id,
          payload: job.payload,
          options: job.workerOptions,
        },
        job.transferList,
      );
    } catch (err) {
      record.pending.delete(id);
      record.load--;
      this._inFlight--;
      job.status = 'failed';

      this._metrics.postMessageFailures++;
      this._cleanupJob(job);

      job.reject(makeWorkerError(err, 'JSON_PAYLOAD_UNSUPPORTED', {
        workerIndex: record.index,
        jobId: id,
        payloadBytes: job.payloadBytes,
      }));

      this._drainQueue();
      this._checkCloseDrain();
    }
  }

  _nextRequestId(record) {
    for (let attempts = 0; attempts < 1024; attempts++) {
      const id = this._nextId++;

      if (this._nextId > Number.MAX_SAFE_INTEGER) this._nextId = 1;

      if (!record.pending.has(id)) return id;
    }

    // Very unlikely. Falls back to timestamp-ish id.
    const id = Date.now() + Math.floor(Math.random() * 1000000);
    if (!record.pending.has(id)) return id;

    throw makeError('JSON_POOL_OVERFLOW', 'Unable to allocate JSON parse job id');
  }

  _handleOverflow(normalized, shardKey, opts, pressure) {
    if (this.overflow === 'sync') {
      this._metrics.overflowSync++;
      this.emit('overflow', { policy: 'sync', ...pressure });

      try {
        return Promise.resolve(JSON.parse(toUtf8String(normalized.payload)));
      } catch (err) {
        return Promise.reject(makeWorkerError(err, 'JSON_PARSE_ERROR', {
          payloadBytes: normalized.payloadBytes,
        }));
      }
    }

    if (this.overflow === 'drop') {
      this._metrics.overflowDropped++;
      this.emit('overflow', { policy: 'drop', ...pressure });

      return Promise.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool dropped parse job due to overflow', {
        payloadBytes: normalized.payloadBytes,
      }));
    }

    if (this.overflow === 'queue') {
      return this._queueOverflowJob(normalized, shardKey, opts, pressure);
    }

    this._metrics.overflowRejected++;
    this.emit('overflow', { policy: 'reject', ...pressure });

    return Promise.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool overflow (maxInFlight reached)', {
      payloadBytes: normalized.payloadBytes,
    }));
  }

  _handleOverflowForJob(job, pressure) {
    if (this.overflow === 'queue') {
      this._enqueueJob(job, pressure);
      return;
    }

    if (this.overflow === 'sync') {
      this._metrics.overflowSync++;
      this.emit('overflow', { policy: 'sync', ...pressure });

      this._cleanupJob(job);

      try {
        const parsed = JSON.parse(toUtf8String(job.payload));
        job.status = 'done';
        job.resolve(parsed);
      } catch (err) {
        job.status = 'failed';
        job.reject(makeWorkerError(err, 'JSON_PARSE_ERROR', {
          payloadBytes: job.payloadBytes,
        }));
      }

      return;
    }

    const code = this.overflow === 'drop' ? 'JSON_POOL_OVERFLOW' : 'JSON_POOL_OVERFLOW';
    if (this.overflow === 'drop') this._metrics.overflowDropped++;
    else this._metrics.overflowRejected++;

    this.emit('overflow', { policy: this.overflow, ...pressure });

    this._cleanupJob(job);
    job.status = 'failed';
    job.reject(makeError(code, `JsonParsePool ${this.overflow} due to overflow`, {
      payloadBytes: job.payloadBytes,
    }));
  }

  _queueOverflowJob(normalized, shardKey, opts, pressure) {
    return new Promise((resolve, reject) => {
      const job = this._createJob(normalized, shardKey, opts, resolve, reject);
      this._enqueueJob(job, pressure);
    });
  }

  _enqueueJob(job, pressure) {
    if (this.maxQueued <= 0) {
      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.overflowRejected++;
      job.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool queue disabled', {
        payloadBytes: job.payloadBytes,
      }));
      return;
    }

    if (
      this._queue.length >= this.maxQueued ||
      this._queueBytes + job.payloadBytes > this.options.maxQueuedBytes
    ) {
      this._cleanupJob(job);
      job.status = 'failed';
      this._metrics.overflowRejected++;
      this.emit('overflow', { policy: 'queue', queueFull: true, ...pressure });
      job.reject(makeError('JSON_POOL_OVERFLOW', 'JsonParsePool queue overflow', {
        payloadBytes: job.payloadBytes,
      }));
      return;
    }

    job.status = 'queued';
    this._queue.push(job);
    this._queueBytes += job.payloadBytes;

    this._metrics.overflowQueued++;
    this._metrics.queued++;
    if (this._queue.length > this._metrics.queueMaxDepth) {
      this._metrics.queueMaxDepth = this._queue.length;
    }

    this.emit('backpressure', {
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

      if (job.status !== 'queued') {
        this._queue.shift();
        continue;
      }

      const record = this._pickWorker(job.shardKey);
      if (!record || !record.alive || record.load >= this.maxWorkerInFlight) return;

      this._queue.shift();
      this._queueBytes -= job.payloadBytes;
      this._metrics.dequeued++;

      this._dispatchJob(job);
    }

    this.emit('queue:drain', { queued: this._queue.length });
  }

  _timeoutJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    this._metrics.timeouts++;

    const err = makeError('JSON_POOL_TIMEOUT', `JSON parse job timed out after ${job.timeoutMs}ms`, {
      workerIndex: job.record?.index,
      jobId: job.id,
      payloadBytes: job.payloadBytes,
    });

    this._rejectJob(job, err);
    this.emit('job:timeout', { jobId: job.id, workerIndex: job.record?.index });
  }

  _abortJob(job) {
    if (job.status === 'done' || job.status === 'failed') return;

    this._metrics.aborted++;

    const err = makeError('JSON_POOL_ABORTED', 'JSON parse job aborted', {
      workerIndex: job.record?.index,
      jobId: job.id,
      payloadBytes: job.payloadBytes,
    });

    this._rejectJob(job, err);
    this.emit('job:abort', { jobId: job.id, workerIndex: job.record?.index });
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
    this._queueBytes = Math.max(0, this._queueBytes - job.payloadBytes);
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

  _isUnderPressure(shardKey) {
    if (this._inFlight >= this.maxInFlight) {
      return {
        reason: 'pool_full',
        inFlight: this._inFlight,
        maxInFlight: this.maxInFlight,
      };
    }

    const record = this._pickWorker(shardKey);
    if (!record || !record.alive) {
      return {
        reason: 'no_worker',
        inFlight: this._inFlight,
        maxInFlight: this.maxInFlight,
      };
    }

    if (record.load >= this.maxWorkerInFlight) {
      const alternative = this._leastLoadedAliveWorker();
      if (alternative && alternative.load < this.maxWorkerInFlight) return null;

      return {
        reason: 'worker_full',
        workerIndex: record.index,
        workerLoad: record.load,
        maxWorkerInFlight: this.maxWorkerInFlight,
      };
    }

    return null;
  }

  _pickWorker(shardKey) {
    const strategy = this.options.strategy;

    if (strategy === 'round-robin') return this._roundRobinWorker();

    if (strategy === 'least-loaded') return this._leastLoadedAliveWorker();

    if (strategy === 'shard') {
      return shardKey == null
        ? this._leastLoadedAliveWorker()
        : this._shardedWorker(shardKey);
    }

    if (strategy === 'adaptive') {
      const preferred = shardKey == null ? null : this._shardedWorker(shardKey);
      if (preferred && preferred.alive && preferred.load < this.maxWorkerInFlight) return preferred;
      return this._leastLoadedAliveWorker();
    }

    // Default auto preserves old behavior:
    // shard key => stable shard routing, otherwise least-loaded.
    if (shardKey != null) {
      const preferred = this._shardedWorker(shardKey);
      if (preferred && preferred.alive && preferred.load < this.maxWorkerInFlight) return preferred;
      return this._leastLoadedAliveWorker();
    }

    return this._leastLoadedAliveWorker();
  }

  _shardedWorker(shardKey) {
    if (this._pool.length === 0) return null;
    const key = typeof shardKey === 'string' ? shardKey : String(shardKey);
    const start = fnv1a(key) % this._pool.length;

    for (let i = 0; i < this._pool.length; i++) {
      const idx = (start + i) % this._pool.length;
      const rec = this._pool[idx];
      if (rec && rec.alive) return rec;
    }

    return null;
  }

  _leastLoadedAliveWorker() {
    let best = null;

    for (let i = 0; i < this._pool.length; i++) {
      const rec = this._pool[i];
      if (!rec || !rec.alive) continue;
      if (!best || rec.load < best.load) best = rec;
    }

    return best;
  }

  _roundRobinWorker() {
    if (this._pool.length === 0) return null;

    for (let i = 0; i < this._pool.length; i++) {
      const idx = this._roundRobin++ % this._pool.length;
      const rec = this._pool[idx];
      if (rec && rec.alive) return rec;
    }

    return null;
  }

  _normalizePayload(payload) {
    const passThroughObjects = this.options.passThroughObjects && isPlainUnsupportedObject(payload);

    if (passThroughObjects) {
      return {
        payload,
        payloadBytes: 0,
        transferList: [],
      };
    }

    if (
      payload == null ||
      typeof payload === 'string' ||
      Buffer.isBuffer(payload) ||
      payload instanceof ArrayBuffer ||
      ArrayBuffer.isView(payload)
    ) {
      const payloadBytes = payloadByteLength(payload);

      if (this.options.maxPayloadBytes > 0 && payloadBytes > this.options.maxPayloadBytes) {
        this._metrics.payloadTooLarge++;
        throw makeError('JSON_PAYLOAD_TOO_LARGE', `JSON payload too large (${payloadBytes} > ${this.options.maxPayloadBytes})`, {
          payloadBytes,
        });
      }

      return {
        payload,
        payloadBytes,
        transferList: this._buildTransferList(payload),
      };
    }

    if (this.options.strictTypes) {
      this._metrics.payloadUnsupported++;
      throw makeError('JSON_PAYLOAD_UNSUPPORTED', `Unsupported JSON payload type: ${typeof payload}`);
    }

    const text = String(payload);
    const payloadBytes = Buffer.byteLength(text);

    if (this.options.maxPayloadBytes > 0 && payloadBytes > this.options.maxPayloadBytes) {
      this._metrics.payloadTooLarge++;
      throw makeError('JSON_PAYLOAD_TOO_LARGE', `JSON payload too large (${payloadBytes} > ${this.options.maxPayloadBytes})`, {
        payloadBytes,
      });
    }

    return {
      payload: text,
      payloadBytes,
      transferList: [],
    };
  }

  _buildTransferList(payload) {
    if (!this.options.transfer) return [];

    if (!isSafelyTransferable(payload)) return [];

    if (payload instanceof ArrayBuffer) return [payload];

    if (ArrayBuffer.isView(payload) && !Buffer.isBuffer(payload)) {
      return [payload.buffer];
    }

    return [];
  }

  _totalInFlight() {
    return this._inFlight;
  }

  _recordLatency(ms) {
    this._metrics.totalLatencyMs += ms;
    if (ms > this._metrics.maxLatencyMs) this._metrics.maxLatencyMs = ms;
  }

  _hasAliveWorker() {
    for (let i = 0; i < this._pool.length; i++) {
      if (this._pool[i]?.alive) return true;
    }
    return false;
  }

  _setDegradedIfNeeded() {
    if (this.isClosed() || this.isClosing()) return;

    const alive = this._pool.filter((w) => w && w.alive).length;
    if (alive < this.workers) this._state = STATE_DEGRADED;
    if (alive === this.workers) this._state = STATE_READY;
  }

  _checkCloseDrain() {
    if (!this.isClosing()) return;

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

    this._state = STATE_CLOSED;
    this._closing = true;
    this._closed = true;
    this.emit('close');
  }

  _maybeUnref(timer) {
    if (this.options.unrefTimers && timer && typeof timer.unref === 'function') {
      timer.unref();
    }
  }
}
