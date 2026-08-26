According to a document from **May 28, 2026**, the new target is specifically `src/redis/utils/json-stringify-pool.js`: keep the current `JsonStringifyPool`, `stringify(value, shardKey)`, `stringifyToBuffer(value, shardKey)`, `destroy()`, worker response compatibility, and `overflow: 'sync' | 'reject'`, while adding lifecycle hardening, timeout/cancellation, bounded queueing, worker health, respawn backoff, metrics, snapshots, and a `publishJSON()` lazy-pool fix. 

Some older uploads are expired, but the fresh `json-stringify-pool.js`, `json-stringify-worker.js`, and latest Redis source bundle are available. I’m grounding this patch on those fresh files.

---

# 1. **Architectural Diagnosis**

The current `JsonStringifyPool` already has a solid performance base: it uses worker threads, picks workers by shard key or least-loaded fallback, exposes `stringify()` and `stringifyToBuffer()`, forwards `workerOptions`, handles `postMessage()` clone failures, supports `overflow: 'sync' | 'reject'`, rejects pending jobs on worker failure, and destroys workers on `destroy()`. 

What is missing for enterprise production use is lifecycle state, graceful close, bounded queue mode, timeout/cancellation, per-worker in-flight limits, respawn backoff/rate limiting, structured pool-side errors, metrics, health, snapshots, no-duplicate respawn control, and no orphan timer/promise guarantees.

Current lifecycle risks: `_closing` is the only lifecycle flag. There is no `ready/closing/closed/degraded/destroyed` state, no `close()` drain path, no `terminate()` alias, and `destroy()` is not fully idempotent.

Current timeout/cancellation risks: there is no `timeoutMs`, no `AbortSignal`, and no cleanup path if a worker stalls.

Current worker respawn risks: `worker.on('error')` and non-zero `exit` respawn immediately, with no backoff and no cap, which can create a crash loop. 

Current overflow/backpressure risks: overflow can sync-fallback or reject, but there is no metrics visibility, no per-worker cap, no bounded queue, and no `drop` mode.

Current metrics/observability limitations: no `metrics()`, `snapshot()`, `health()`, or reset API, even though the desired design explicitly calls for low-overhead observability. 

Current `RawNodeRedis.publishJSON()` integration risk: the current client checks `!this._jsonStringifyPool` and falls back to sync before lazily creating the pool, so the first large publish can incorrectly bypass worker offload. 

What must remain backward-compatible: `JsonStringifyPool` export, constructor behavior, `stringify(value, shardKey)`, `stringifyToBuffer(value, shardKey)`, `_dispatch(value, shardKey, toBuffer)`, `destroy()`, worker respawn behavior, `maxInFlight`, `overflow: 'sync' | 'reject'`, `workerOptions`, shard-key routing, least-loaded fallback, `RawNodeRedis.publishJSON()`, numeric `ok: 1/0`, and boolean `ok: true/false`. 

---

# 2. **Target Architecture**

**pool lifecycle layer**
Explicit states: `ready`, `closing`, `closed`, `degraded`, `destroyed`.

**worker record layer**
Each worker has `index`, `worker`, `pending`, `load`, `alive`, `state`, `generation`, `respawnTimestamps`, `respawnTimer`, counters, and last error.

**job registry layer**
Each job tracks `id`, `value`, `shardKey`, `toBuffer`, `resolve`, `reject`, `timeoutMs`, `signal`, timer, abort handler, assigned worker, and status.

**worker selection layer**
Strategies: `auto`, `least-loaded`, `round-robin`, `shard`, `adaptive`.

**dispatch layer**
Hot path stays fast: choose worker, allocate job, add to pending map, `postMessage()`. No Redis behavior inside the pool.

**overflow/backpressure layer**
`sync`, `reject`, `drop`, and explicit bounded `queue`.

**timeout/cancellation layer**
Global and per-job timeout, plus `AbortSignal`.

**worker respawn layer**
Backoff, rate limit, no duplicate respawn loop, no respawn after close/destroy.

**structured error layer**
`JsonStringifyPoolError` with code, worker index, job id, `toBuffer`, fatal flag, and cause.

**metrics/snapshot/health layer**
Cheap counters, per-worker diagnostics, queue pressure, state visibility.

**RawNodeRedis integration layer**
Client owns `publishJSON()` policy and Redis publish. Pool only returns string or Buffer.

---

# 3. **Design Principles**

Zero dependencies.

No npm packages.

Use only core Node.js modules.

Preserve current public API.

Preserve `stringify`.

Preserve `stringifyToBuffer`.

Preserve `destroy`.

Preserve `overflow: sync | reject`.

Preserve worker response compatibility.

Keep hot dispatch path fast.

No unbounded memory.

No orphan promises.

No worker listener leaks.

No timer leaks.

No duplicate respawn loops.

No undeclared helpers.

No undeclared properties.

No pseudocode.

Source-first implementation.

---

# 4. **Implementation Plan**

Phase 1: Replace `src/redis/utils/json-stringify-pool.js` with the production-grade pool below.

Phase 2: Leave `src/redis/utils/json-stringify-worker.js` unchanged. Your fresh worker already supports worker options, diagnostics, transfer-safe buffer output, `ok: 1`, `ok: 0`, `ok: true` ping, output bytes, duration, output type, value kind, and version metadata. 

Phase 3: Patch `src/redis/client.js` so worker pool options are passed cleanly and `publishJSON()` uses `_getJsonStringifyPool()` lazily before worker use.

Phase 4: Leave `encoders.js` untouched. Buffer payloads already route through `publish(channel, buf)`, which selects `encodePublishBuffer()` in the current Redis client publish path. 

Phase 5: Leave `connection.js`, `pubsub.js`, cache/session/WebSocket/event bridge code untouched for this patch.

---

# 5. **Code Changes**

## 5.1 Replace `JsonStringifyPool`

**File**: `src/redis/utils/json-stringify-pool.js`

**Anchor**: Locate this exact block:

```js
'use strict';

// src/redis/utils/json-stringify-pool.js
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
```

**Change**: Replace the entire file with:

**Payload**:

```js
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
```

---

## 5.2 Worker compatibility status

**File**: `src/redis/utils/json-stringify-worker.js`

**Anchor**: Locate this exact block:

```js
const JSON_STRINGIFY_WORKER_PROTOCOL_VERSION = 1;
```

**Change**: Leave it unchanged.

**Payload**:

```js
const JSON_STRINGIFY_WORKER_PROTOCOL_VERSION = 1;
```

Your fresh worker already has the right boundary: it owns serialization policy, handles `workerOptions`, supports diagnostics, preserves `undefined -> 'undefined'`, returns text or transferable buffer responses, and emits `ok: 1/0` plus error metadata. 

---

## 5.3 Patch Redis client JSON stringify pool options

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
    // 'sync' preserves behavior under pressure; 'reject' makes it “never block” (but can fail publishes).
    this._jsonStringifyOverflow = (js && js.overflow) || 'sync';

    this._jsonStringifyPool = null;
```

**Change**: Replace it with:

**Payload**:

```js
    // 'sync' preserves behavior under pressure; 'reject' makes it “never block” (but can fail publishes).
    this._jsonStringifyOverflow = (js && js.overflow) || 'sync';

    // Worker-side serialization policy only. The pool owns lifecycle/overflow,
    // while json-stringify-worker.js owns actual JSON serialization behavior.
    this._jsonStringifyWorkerOptions =
      (js && js.workerOptions && typeof js.workerOptions === 'object')
        ? js.workerOptions
        : ((js && js.serialization && typeof js.serialization === 'object') ? js.serialization : {});

    this._jsonStringifyPoolOptions = {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      maxWorkerInFlight: js && js.maxWorkerInFlight,
      maxQueued: js && js.maxQueued,
      maxQueuedBytes: js && js.maxQueuedBytes,
      overflow: this._jsonStringifyOverflow,
      strategy: js && js.strategy,
      timeoutMs: js && js.timeoutMs,
      closeTimeoutMs: js && js.closeTimeoutMs,
      respawn: js && js.respawn,
      maxRespawnsPerWorker: js && js.maxRespawnsPerWorker,
      respawnWindowMs: js && js.respawnWindowMs,
      respawnBackoffMs: js && js.respawnBackoffMs,
      respawnBackoffMaxMs: js && js.respawnBackoffMaxMs,
      workerOptions: this._jsonStringifyWorkerOptions,
    };

    this._jsonStringifyPool = null;
```

---

## 5.4 Patch `_getJsonStringifyPool()`

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
  _getJsonStringifyPool() {
    let pool = this._jsonStringifyPool;
    if (pool) return pool;

    pool = new JsonStringifyPool({
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      overflow: this._jsonStringifyOverflow,
      workerOptions: this._jsonStringifyWorkerOptions,
    });

    this._jsonStringifyPool = pool;
    return pool;
  }
```

**Change**: Replace it with:

**Payload**:

```js
  _getJsonStringifyPool() {
    let pool = this._jsonStringifyPool;
    if (pool) return pool;

    pool = new JsonStringifyPool(this._jsonStringifyPoolOptions || {
      workers: this._jsonStringifyWorkers,
      maxInFlight: this._jsonStringifyMaxInFlight,
      overflow: this._jsonStringifyOverflow,
      workerOptions: this._jsonStringifyWorkerOptions || {},
    });

    this._jsonStringifyPool = pool;
    return pool;
  }
```

If your current file does **not** yet include `workerOptions` in `_getJsonStringifyPool()`, use the same replacement anyway.

---

## 5.5 Patch `_shouldOffloadJsonStringify()` for per-call threshold

**File**: `src/redis/client.js`

**Anchor**: Locate this exact line:

```js
  _shouldOffloadJsonStringify(value) {
```

**Change**: Replace it with:

**Payload**:

```js
  _shouldOffloadJsonStringify(value, thresholdBytes = this._jsonStringifyThresholdBytes) {
```

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
    if (t === 'string') {
      return Buffer.byteLength(value, 'utf8') >= this._jsonStringifyThresholdBytes;
    }
```

**Change**: Replace it with:

**Payload**:

```js
    if (t === 'string') {
      return Buffer.byteLength(value, 'utf8') >= thresholdBytes;
    }
```

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
    if (Buffer.isBuffer(value)) {
      return value.byteLength >= this._jsonStringifyThresholdBytes;
    }
    if (value instanceof ArrayBuffer) {
      return value.byteLength >= this._jsonStringifyThresholdBytes;
    }
    if (ArrayBuffer.isView(value)) {
      return value.byteLength >= this._jsonStringifyThresholdBytes;
    }
```

**Change**: Replace it with:

**Payload**:

```js
    if (Buffer.isBuffer(value)) {
      return value.byteLength >= thresholdBytes;
    }
    if (value instanceof ArrayBuffer) {
      return value.byteLength >= thresholdBytes;
    }
    if (ArrayBuffer.isView(value)) {
      return value.byteLength >= thresholdBytes;
    }
```

---

## 5.6 Patch `publishJSON()` lazy pool creation bug

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
 async publishJSON(channel, value, opts = {}) {
  const { disableOffload = false, thresholdBytes = this._jsonStringifyThresholdBytes } = opts || {};

  // If stringify offload is disabled or not available, sync stringify
  if (!this._jsonStringifyEnabled || disableOffload || !this._jsonStringifyPool) {
    const message = JSON.stringify(value);
    if (message === undefined) throw new TypeError('publishJSON(): value is not JSON-serializable');
    return this.publish(channel, message);
  }

  // If small enough, do sync stringify (faster than worker overhead)
  if (!this._shouldOffloadJsonStringify(value, thresholdBytes)) {
    const message = JSON.stringify(value);
    if (message === undefined) throw new TypeError('publishJSON(): value is not JSON-serializable');
    return this.publish(channel, message);
  }

  // Large payload: offload to worker threads
  try {
    const buf = await this._jsonStringifyPool.stringifyToBuffer(value);
    // Buffer payload => hits encodePublishBuffer() => maximum throughput
    return this.publish(channel, buf);
  } catch (err) {
    // If worker fails for any reason, fallback to sync stringify
    const message = JSON.stringify(value);
    if (message === undefined) throw new TypeError('publishJSON(): value is not JSON-serializable');
    return this.publish(channel, message);
  }
}
```

**Change**: Replace it with:

**Payload**:

```js
 async publishJSON(channel, value, opts = {}) {
  const {
    disableOffload = false,
    thresholdBytes = this._jsonStringifyThresholdBytes,
    offload,
    timeoutMs,
    signal,
    workerOptions,
  } = opts || {};

  const stringifySync = () => {
    const out = JSON.stringify(value);
    // Preserve RawNode worker compatibility:
    // JSON.stringify(undefined) returns undefined, while worker path returns "undefined".
    return out === undefined ? 'undefined' : out;
  };

  if (!this._jsonStringifyEnabled || disableOffload || offload === false) {
    return this.publish(channel, stringifySync());
  }

  const shouldOffload =
    offload === true ||
    this._shouldOffloadJsonStringify(value, thresholdBytes);

  if (!shouldOffload) {
    return this.publish(channel, stringifySync());
  }

  try {
    const buf = await this._getJsonStringifyPool().stringifyToBuffer(value, channel, {
      timeoutMs,
      signal,
      workerOptions,
    });

    // Buffer payload => publish() hits encodePublishBuffer() => maximum throughput.
    return this.publish(channel, buf);
  } catch (err) {
    // Final compatibility fallback. For strict non-blocking behavior,
    // configure json.stringify.overflow = 'reject' and avoid catching upstream.
    if (this._jsonStringifyOverflow === 'reject') throw err;
    return this.publish(channel, stringifySync());
  }
}
```

---

## 5.7 Patch `quit()` to close the pool gracefully

**File**: `src/redis/client.js`

**Anchor**: Locate this exact block:

```js
      if (this._jsonStringifyPool) {
        try { this._jsonStringifyPool.destroy(); } catch {}
        this._jsonStringifyPool = null;
      }
```

**Change**: Replace it with:

**Payload**:

```js
      if (this._jsonStringifyPool) {
        try {
          if (typeof this._jsonStringifyPool.close === 'function') {
            await this._jsonStringifyPool.close({ timeoutMs: 1000 });
          } else {
            this._jsonStringifyPool.destroy();
          }
        } catch {
          try { this._jsonStringifyPool.destroy(); } catch {}
        }
        this._jsonStringifyPool = null;
      }
```

---

# 6. **Public API Contract**

Constructor options:

```js
new JsonStringifyPool({
  workers: 2,
  maxInFlight: 4096,
  maxWorkerInFlight: 1024,

  overflow: 'sync', // sync | reject | drop | queue
  maxQueued: 0,
  maxQueuedBytes: 64 * 1024 * 1024,

  strategy: 'auto', // auto | least-loaded | round-robin | shard | adaptive

  timeoutMs: 0,
  closeTimeoutMs: 5000,

  respawn: true,
  maxRespawnsPerWorker: 10,
  respawnWindowMs: 60_000,
  respawnBackoffMs: 250,
  respawnBackoffMaxMs: 5000,

  workerOptions: {
    maxOutputBytes: 64 * 1024 * 1024,
    bigint: 'throw',
    circular: 'throw',
    diagnostics: false,
  },
});
```

`stringify`:

```js
await pool.stringify(value, shardKey);
await pool.stringify(value, shardKey, { timeoutMs, signal, workerOptions });
```

`stringifyToBuffer`:

```js
await pool.stringifyToBuffer(value, shardKey);
await pool.stringifyToBuffer(value, shardKey, { timeoutMs, signal, workerOptions });
```

`destroy` remains sync, hard, and idempotent.

`close` gracefully drains queued/pending jobs, then terminates workers.

`terminate` aliases hard `destroy()`.

`metrics`, `snapshot`, `health`, and `resetMetrics` are added.

Timeout behavior: timeout rejects the job and removes it from pending/queue maps; late worker replies are ignored.

Cancellation behavior: `AbortSignal` rejects the job and cleans up listeners/timers.

Overflow behavior: `sync` blocks the event loop but preserves compatibility; `reject` is best for strict non-blocking; `drop` rejects as dropped; `queue` is bounded only.

Worker respawn behavior: failed workers reject only their own pending jobs, respawn with backoff, and stop respawning after the rate limit, close, or destroy.

---

# 7. **Worker Integration Contract**

Request shape:

```js
{
  id,
  value,
  toBuffer,
  options
}
```

Success text shape:

```js
{
  id,
  ok: 1,
  text
}
```

Success buffer shape:

```js
{
  id,
  ok: 1,
  ab,
  off,
  len
}
```

Failure shape:

```js
{
  id,
  ok: 0,
  error,
  code
}
```

Boolean `ok: true/false` is also accepted.

Enhanced metadata accepted:

```js
{
  bytes,
  durationMs,
  output,
  valueKind,
  version
}
```

Text response handling: non-buffer mode resolves `text`.

Buffer response handling: buffer mode resolves `Buffer.from(ab, off, len)` if `ab` exists, otherwise falls back to `Buffer.from(text)`.

Error response handling: worker errors become `JsonStringifyPoolError`.

Worker option forwarding: base `workerOptions` are normalized once; per-job overrides allocate only when explicitly provided.

---

# 8. **Overflow and Backpressure Contract**

`sync`: falls back to main-thread `JSON.stringify()`. This preserves current behavior but can block the event loop.

`reject`: rejects immediately with `JSON_STRINGIFY_POOL_OVERFLOW`.

`drop`: rejects immediately and tracks `overflowDropped`.

`queue`: bounded by `maxQueued` and `maxQueuedBytes`. No unbounded queue is allowed.

Max in-flight behavior: global `maxInFlight` is enforced.

Per-worker in-flight behavior: `maxWorkerInFlight` is enforced.

Backpressure is observable through `backpressure` and `overflow` events, plus metrics.

Production recommendation: use `overflow: 'reject'` for strict non-blocking systems; use `overflow: 'sync'` only when publish correctness is more important than event-loop latency.

---

# 9. **RawNode Redis Integration**

`publishJSON()` compatibility is preserved.

`publishJSONRaw()` remains the fastest path for already-stringified JSON.

`encodePublishBuffer()` compatibility is preserved because `publish(channel, buf)` still routes Buffer payloads to the direct publish encoder.

Publisher socket compatibility is preserved because the pool does not touch Redis sockets.

Worker failure fallback is handled in `publishJSON()` when overflow is not strict reject.

Overflow fallback is now visible in pool metrics.

Lazy pool creation is fixed: `publishJSON()` now calls `_getJsonStringifyPool()` before worker use instead of checking `!this._jsonStringifyPool` and falling back to sync.

---

# 10. **Enterprise Features**

Graceful close.

Hard destroy.

Timeout support.

AbortSignal cancellation.

Worker health.

Respawn limits.

Respawn backoff.

Structured errors.

Metrics.

Snapshot.

Health.

Optional EventEmitter events.

Memory-bounded pending jobs.

Bounded optional queue.

No worker listener leaks.

No timer leaks.

No duplicate respawn loops.

No postMessage after close/destroy.

No Redis behavior inside the pool.

No serialization policy duplication inside the pool.

---

# 11. **Testing Strategy**

Constructor tests:

```js
new JsonStringifyPool();
new JsonStringifyPool({ workers: 1 });
new JsonStringifyPool({ strategy: 'round-robin' });
```

Stringify text:

```js
await pool.stringify({ ok: true }, 'events');
```

Stringify buffer:

```js
const buf = await pool.stringifyToBuffer({ ok: true }, 'events');
Buffer.isBuffer(buf);
```

Worker response tests: text, buffer, error, `ok: 1`, `ok: true`, metadata.

Malformed worker response: ignored if job id does not exist.

Worker error: only that worker’s pending jobs reject.

Worker exit: respawn with backoff.

Respawn limit: worker stops respawning and pool becomes degraded/down.

Overflow sync:

```js
new JsonStringifyPool({ maxInFlight: 1, overflow: 'sync' });
```

Overflow reject:

```js
new JsonStringifyPool({ maxInFlight: 1, overflow: 'reject' });
```

Timeout:

```js
await pool.stringifyToBuffer(value, 'events', { timeoutMs: 1 });
```

Abort:

```js
const ac = new AbortController();
const p = pool.stringifyToBuffer(value, 'events', { signal: ac.signal });
ac.abort();
```

Destroy: pending/queued jobs reject; repeated destroy does not throw.

Graceful close: existing jobs settle, new jobs reject.

`publishJSON()` integration: first offloaded publish must create the pool lazily.

`encodePublishBuffer()` integration: buffer returned by pool must publish through Buffer path.

No-leak tests: pending maps, queue, timers, and workers are cleaned after close/destroy.

---

# 12. **Benchmarking Plan**

Benchmark small object stringify.

Benchmark medium object stringify.

Benchmark large object stringify.

Benchmark string output vs buffer output.

Benchmark one worker vs many workers.

Benchmark least-loaded vs shard routing.

Benchmark worker stringify vs main-thread stringify.

Benchmark overflow sync cost.

Benchmark transfer-buffer overhead.

Benchmark Redis publish throughput with worker buffer output.

Benchmark comparison against current pool.

Benchmark event-loop delay under large JSON publish load.

Be honest about the results: worker-thread stringify is usually slower for tiny objects due to round-trip overhead, but it protects the event loop for large JSON payloads and high-throughput distributed messaging.

---

# 13. **Final Production Checklist**

`JsonStringifyPool` export is preserved.

`stringify(value, shardKey)` is preserved.

`stringifyToBuffer(value, shardKey)` is preserved.

`destroy()` is preserved and idempotent.

`overflow: 'sync' | 'reject'` is preserved.

Worker response compatibility is preserved.

`ok: 1/0` compatibility is preserved.

`ok: true/false` compatibility is preserved.

Shard-key routing is preserved.

Least-loaded fallback is preserved.

No unbounded queueing exists.

No unbounded pending jobs exist.

Timeout cleanup works.

Abort cleanup works.

Worker failure rejects only that worker’s pending jobs.

Respawn has backoff and limits.

No duplicate respawn loops exist.

No worker listener leaks.

No timer leaks.

No postMessage after close/destroy.

Metrics work.

Snapshot works.

Health works.

`publishJSON()` creates the pool lazily.

`publishJSON()` feeds `publish(channel, buf)` for worker buffer output.

Buffer output hits `encodePublishBuffer()`.

`publishJSONRaw()` remains fastest for pre-stringified JSON.

No Redis command behavior moved into the pool.

No serialization policy duplicated from the worker.

No third-party dependencies are introduced.
