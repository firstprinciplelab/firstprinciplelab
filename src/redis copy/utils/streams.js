'use strict';

// src/redis/utils/streams.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

const DEFAULT_MANAGER_OPTIONS = Object.freeze({
  strict: false,
  includePayloadInEvents: false,
  maxFieldCount: 100_000,
  maxConsumers: 10_000,
  observability: true,
  debug: false,
  jsonFields: false,
  fieldPrefix: '',
});

const DEFAULT_PROCESS_OPTIONS = Object.freeze({
  stream: undefined,
  group: undefined,
  consumer: undefined,

  batchSize: 1,
  blockMs: 2000,
  readId: '>',
  startId: '$',

  autoAck: true,
  handlerMode: 'auto', // auto | legacy | message
  concurrency: 1,
  maxInFlight: 1,

  readDelayMs: 0,
  idleDelayMs: 0,
  errorDelayMs: 1000,
  maxLoopErrors: Infinity,

  reclaimPending: false,
  minIdleMs: 60_000,
  claimBatchSize: 100,
  reclaimIntervalMs: 30_000,

  maxAttempts: 0,
  deadLetterStream: undefined,
  retryBackoffMs: 0,

  allowDuplicate: false,
  ensureGroup: true,

  signal: undefined,
  logger: undefined,
});

const STREAM_ID_RE = /^(\*|\$|>|0|0-0|\d+-\d+)$/;

export class StreamManagerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'StreamManagerError';
    this.code = options.code || 'STREAM_ERROR';
    this.stream = options.stream;
    this.group = options.group;
    this.consumer = options.consumer;
    this.messageId = options.messageId;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}

function now() {
  return Date.now();
}

function sleep(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve();

  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();

    const timer = setTimeout(resolve, ms);

    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    }
  });
}

function toPositiveInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function asString(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  }
  return String(value);
}

function maybeNumber(value) {
  const s = asString(value);
  const n = Number(s);
  return Number.isFinite(n) ? n : s;
}

function isBusyGroupError(err) {
  return String(err?.message || err || '').includes('BUSYGROUP') || String(err?.code || '') === 'BUSYGROUP';
}

function isNilReply(value) {
  return value === null || value === undefined;
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  return {
    strict: opts.strict === true,
    includePayloadInEvents: opts.includePayloadInEvents === true,
    maxFieldCount: toPositiveInteger(opts.maxFieldCount, DEFAULT_MANAGER_OPTIONS.maxFieldCount, 0),
    maxConsumers: toPositiveInteger(opts.maxConsumers, DEFAULT_MANAGER_OPTIONS.maxConsumers, 1),
    observability: opts.observability !== false,
    debug: opts.debug === true,
    jsonFields: opts.jsonFields === true,
    fieldPrefix: typeof opts.fieldPrefix === 'string' ? opts.fieldPrefix : '',
    events: opts.events,
    logger: opts.logger,
  };
}

function normalizeProcessOptions(raw = {}) {
  const opts = { ...DEFAULT_PROCESS_OPTIONS, ...(raw || {}) };
  const concurrency = Math.max(1, toPositiveInteger(opts.concurrency, DEFAULT_PROCESS_OPTIONS.concurrency, 1));

  return {
    ...opts,
    batchSize: Math.max(1, toPositiveInteger(opts.batchSize ?? opts.count, DEFAULT_PROCESS_OPTIONS.batchSize, 1)),
    blockMs: Math.max(0, toPositiveInteger(opts.blockMs, DEFAULT_PROCESS_OPTIONS.blockMs, 0)),
    concurrency,
    maxInFlight: Math.max(concurrency, toPositiveInteger(opts.maxInFlight, opts.maxInFlight || concurrency, 1)),
    readDelayMs: Math.max(0, toPositiveInteger(opts.readDelayMs, DEFAULT_PROCESS_OPTIONS.readDelayMs, 0)),
    idleDelayMs: Math.max(0, toPositiveInteger(opts.idleDelayMs, DEFAULT_PROCESS_OPTIONS.idleDelayMs, 0)),
    errorDelayMs: Math.max(0, toPositiveInteger(opts.errorDelayMs, DEFAULT_PROCESS_OPTIONS.errorDelayMs, 0)),
    maxLoopErrors: opts.maxLoopErrors === Infinity
      ? Infinity
      : Math.max(0, toPositiveInteger(opts.maxLoopErrors, Infinity, 0)),
    minIdleMs: Math.max(0, toPositiveInteger(opts.minIdleMs, DEFAULT_PROCESS_OPTIONS.minIdleMs, 0)),
    claimBatchSize: Math.max(1, toPositiveInteger(opts.claimBatchSize, DEFAULT_PROCESS_OPTIONS.claimBatchSize, 1)),
    reclaimIntervalMs: Math.max(0, toPositiveInteger(opts.reclaimIntervalMs, DEFAULT_PROCESS_OPTIONS.reclaimIntervalMs, 0)),
    maxAttempts: Math.max(0, toPositiveInteger(opts.maxAttempts, DEFAULT_PROCESS_OPTIONS.maxAttempts, 0)),
  };
}

function validateName(value, code, label, meta = {}) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new StreamManagerError(`${label} must be a non-empty string.`, {
      code,
      ...meta,
    });
  }
  return value;
}

function validateStreamKey(stream) {
  return validateName(stream, 'STREAM_INVALID_KEY', 'Stream key', { stream });
}

function validateGroup(group, stream) {
  return validateName(group, 'STREAM_INVALID_GROUP', 'Consumer group', { stream, group });
}

function validateConsumer(consumer, stream, group) {
  return validateName(consumer, 'STREAM_INVALID_CONSUMER', 'Consumer', { stream, group, consumer });
}

function validateId(id, stream) {
  if (typeof id !== 'string' || id.length === 0) {
    throw new StreamManagerError('Stream ID must be a non-empty string.', {
      code: 'STREAM_INVALID_ID',
      stream,
      messageId: id,
    });
  }
  return id;
}

function normalizeIds(ids) {
  if (Array.isArray(ids)) return ids.map((id) => asString(id));
  return [asString(ids)];
}

function createMetrics() {
  return {
    added: 0,
    groupsCreated: 0,
    groupsExisting: 0,
    consumersStarted: 0,
    consumersStopped: 0,

    messagesRead: 0,
    messagesReceived: 0,
    messagesProcessed: 0,
    messagesAcked: 0,
    messagesFailed: 0,
    messagesRetried: 0,
    messagesDeadlettered: 0,

    pendingClaimed: 0,
    pendingStale: 0,

    readErrors: 0,
    handlerErrors: 0,
    ackErrors: 0,
    claimErrors: 0,
    deadletterErrors: 0,
    loopErrors: 0,
    backpressureEvents: 0,

    activeConsumers: 0,
    inFlightHandlers: 0,

    lastError: null,
  };
}

function cloneMetrics(m) {
  return {
    added: m.added,
    groupsCreated: m.groupsCreated,
    groupsExisting: m.groupsExisting,
    consumersStarted: m.consumersStarted,
    consumersStopped: m.consumersStopped,
    messagesRead: m.messagesRead,
    messagesReceived: m.messagesReceived,
    messagesProcessed: m.messagesProcessed,
    messagesAcked: m.messagesAcked,
    messagesFailed: m.messagesFailed,
    messagesRetried: m.messagesRetried,
    messagesDeadlettered: m.messagesDeadlettered,
    pendingClaimed: m.pendingClaimed,
    pendingStale: m.pendingStale,
    readErrors: m.readErrors,
    handlerErrors: m.handlerErrors,
    ackErrors: m.ackErrors,
    claimErrors: m.claimErrors,
    deadletterErrors: m.deadletterErrors,
    loopErrors: m.loopErrors,
    backpressureEvents: m.backpressureEvents,
    activeConsumers: m.activeConsumers,
    inFlightHandlers: m.inFlightHandlers,
    lastError: m.lastError,
  };
}

function normalizeRedisInfoArray(raw) {
  if (!Array.isArray(raw)) return raw;

  const out = Object.create(null);
  for (let i = 0; i < raw.length; i += 2) {
    out[asString(raw[i])] = raw[i + 1];
  }
  return out;
}

function normalizePendingEntry(entry) {
  if (!Array.isArray(entry)) return entry;
  return {
    id: asString(entry[0]),
    consumer: entry[1] !== undefined ? asString(entry[1]) : undefined,
    idleMs: entry[2] !== undefined ? Number(asString(entry[2])) : undefined,
    deliveries: entry[3] !== undefined ? Number(asString(entry[3])) : undefined,
    raw: entry,
  };
}

function makeStreamConsumerKey(stream, group, consumer) {
  return `${stream}\u0000${group}\u0000${consumer}`;
}

function makeCallableController(controller) {
  const stop = (options) => controller.stop(options);

  stop.stop = controller.stop.bind(controller);
  stop.pause = controller.pause.bind(controller);
  stop.resume = controller.resume.bind(controller);
  stop.close = controller.stop.bind(controller);
  stop.destroy = controller.destroy.bind(controller);
  stop.metrics = controller.metrics.bind(controller);
  stop.snapshot = controller.snapshot.bind(controller);
  stop.health = controller.health.bind(controller);
  stop.isRunning = controller.isRunning.bind(controller);
  stop.isPaused = controller.isPaused.bind(controller);
  stop.isStopped = controller.isStopped.bind(controller);

  Object.defineProperty(stop, 'controller', {
    value: controller,
    enumerable: false,
  });

  return stop;
}

export class StreamConsumerController {
  constructor(manager, options, handler) {
    this.manager = manager;
    this.client = manager.client;
    this.handler = handler;
    this.options = options;

    this.stream = options.stream;
    this.group = options.group;
    this.consumer = options.consumer;

    this.running = false;
    this.paused = false;
    this.stopping = false;
    this.stopped = false;
    this.stopReason = '';

    this.inFlight = new Set();
    this.loopPromise = null;
    this.abortController = new AbortController();

    this.claimCursor = '0-0';
    this.lastReclaimAt = 0;
    this.lastReadAt = 0;
    this.lastProcessedAt = 0;
    this.lastError = null;
    this.loopErrors = 0;

    this._metrics = createMetrics();
  }

  start() {
    if (this.running || this.stopped) return this;

    this.running = true;
    this.manager._metrics.consumersStarted++;
    this.manager._metrics.activeConsumers++;
    this._metrics.consumersStarted++;
    this._metrics.activeConsumers = 1;

    this.manager._safeEmit('consumer:start', {
      stream: this.stream,
      group: this.group,
      consumer: this.consumer,
    });
    this.manager._forwardEvent('redis:stream:consumer:started', {
      stream: this.stream,
      group: this.group,
      consumer: this.consumer,
    });

    this.loopPromise = this._loop()
      .catch((err) => {
        this._recordLoopError(err);
      })
      .finally(() => {
        this.running = false;
        this.stopped = true;
        this.manager._metrics.consumersStopped++;
        this.manager._metrics.activeConsumers = Math.max(0, this.manager._metrics.activeConsumers - 1);
        this._metrics.consumersStopped++;
        this._metrics.activeConsumers = 0;

        this.manager._consumers.delete(makeStreamConsumerKey(this.stream, this.group, this.consumer));

        this.manager._safeEmit('consumer:stop', {
          stream: this.stream,
          group: this.group,
          consumer: this.consumer,
          reason: this.stopReason,
        });
        this.manager._forwardEvent('redis:stream:consumer:stopped', {
          stream: this.stream,
          group: this.group,
          consumer: this.consumer,
          reason: this.stopReason,
        });
      });

    return this;
  }

  isRunning() {
    return this.running && !this.stopped;
  }

  isPaused() {
    return this.paused;
  }

  isStopped() {
    return this.stopped;
  }

  pause() {
    if (this.stopped) return this;
    this.paused = true;
    this.manager._safeEmit('consumer:pause', {
      stream: this.stream,
      group: this.group,
      consumer: this.consumer,
    });
    return this;
  }

  resume() {
    if (this.stopped) return this;
    this.paused = false;
    this.manager._safeEmit('consumer:resume', {
      stream: this.stream,
      group: this.group,
      consumer: this.consumer,
    });
    return this;
  }

  async stop(options = {}) {
    if (this.stopped) return;

    const drain = options.drain !== false;
    const timeoutMs = Math.max(0, toPositiveInteger(options.timeoutMs, 10_000, 0));

    this.stopping = true;
    this.stopReason = options.reason || 'manual';

    if (!drain) {
      this.abortController.abort();
      this.inFlight.clear();
      return this._awaitLoop(timeoutMs);
    }

    const started = now();

    while (this.inFlight.size > 0 && !this.stopped) {
      if (timeoutMs > 0 && now() - started >= timeoutMs) {
        this.stopReason = 'timeout';
        this.abortController.abort();
        break;
      }
      await sleep(25);
    }

    return this._awaitLoop(timeoutMs);
  }

  destroy() {
    this.stopping = true;
    this.stopReason = 'destroy';
    this.abortController.abort();
    this.inFlight.clear();
  }

  metrics() {
    const m = cloneMetrics(this._metrics);
    m.inFlightHandlers = this.inFlight.size;
    m.running = this.running;
    m.paused = this.paused;
    m.stopped = this.stopped;
    return m;
  }

  snapshot() {
    return {
      stream: this.stream,
      group: this.group,
      consumer: this.consumer,
      running: this.running,
      paused: this.paused,
      stopping: this.stopping,
      stopped: this.stopped,
      stopReason: this.stopReason,
      inFlight: this.inFlight.size,
      lastReadAt: this.lastReadAt,
      lastProcessedAt: this.lastProcessedAt,
      lastError: this.lastError,
      loopErrors: this.loopErrors,
      claimCursor: this.claimCursor,
      options: {
        batchSize: this.options.batchSize,
        blockMs: this.options.blockMs,
        autoAck: this.options.autoAck,
        concurrency: this.options.concurrency,
        maxInFlight: this.options.maxInFlight,
        reclaimPending: this.options.reclaimPending,
        maxAttempts: this.options.maxAttempts,
        deadLetterStream: this.options.deadLetterStream,
      },
      metrics: this.metrics(),
    };
  }

  health() {
    let status = 'running';
    if (this.stopped) status = 'stopped';
    else if (this.paused) status = 'paused';
    else if (this.loopErrors > 0 || this.lastError) status = 'degraded';

    return {
      status,
      running: this.running,
      paused: this.paused,
      stopped: this.stopped,
      lastReadAt: this.lastReadAt,
      lastProcessedAt: this.lastProcessedAt,
      lastError: this.lastError,
      inFlight: this.inFlight.size,
      pendingLoopErrors: this.loopErrors,
    };
  }

  async _awaitLoop(timeoutMs) {
    if (!this.loopPromise) return;

    if (!timeoutMs || timeoutMs <= 0) {
      await this.loopPromise.catch(() => {});
      return;
    }

    await Promise.race([
      this.loopPromise.catch(() => {}),
      sleep(timeoutMs),
    ]);
  }

  async _loop() {
    while (!this.stopping && !this.abortController.signal.aborted) {
      if (this.paused) {
        await sleep(50, this.abortController.signal);
        continue;
      }

      if (this.inFlight.size >= this.options.maxInFlight) {
        this.manager._metrics.backpressureEvents++;
        this._metrics.backpressureEvents++;
        this.manager._safeEmit('backpressure', {
          stream: this.stream,
          group: this.group,
          consumer: this.consumer,
          inFlight: this.inFlight.size,
          maxInFlight: this.options.maxInFlight,
        });
        await sleep(10, this.abortController.signal);
        continue;
      }

      try {
        if (this.options.reclaimPending) {
          await this._maybeReclaimPending();
        }

        const res = await this.manager.readGroup({
          stream: this.stream,
          group: this.group,
          consumer: this.consumer,
          batchSize: this.options.batchSize,
          blockMs: this.options.blockMs,
          id: this.options.readId,
        });

        this.lastReadAt = now();

        if (!res || res.length === 0) {
          await sleep(this.options.idleDelayMs, this.abortController.signal);
          continue;
        }

        const parsed = this.manager.parseStreamReadResponse(res, {
          stream: this.stream,
          group: this.group,
          consumer: this.consumer,
        });

        for (const streamResult of parsed) {
          for (const message of streamResult.messages) {
            await this._waitForSlot();
            this._dispatchMessage(message);
          }
        }

        await sleep(this.options.readDelayMs, this.abortController.signal);
      } catch (err) {
        this._recordLoopError(err);

        if (this.options.maxLoopErrors !== Infinity && this.loopErrors >= this.options.maxLoopErrors) {
          this.stopReason = 'max-loop-errors';
          this.stopping = true;
          break;
        }

        await sleep(this.options.errorDelayMs, this.abortController.signal);
      }
    }
  }

  async _waitForSlot() {
    while (!this.stopping && this.inFlight.size >= this.options.maxInFlight) {
      await sleep(5, this.abortController.signal);
    }
  }

  _dispatchMessage(message) {
    this.manager._metrics.messagesReceived++;
    this._metrics.messagesReceived++;

    const p = this._processMessage(message)
      .catch((err) => {
        this._recordHandlerError(message, err);
      })
      .finally(() => {
        this.inFlight.delete(p);
        this.manager._metrics.inFlightHandlers = Math.max(0, this.manager._metrics.inFlightHandlers - 1);
        this._metrics.inFlightHandlers = this.inFlight.size;
      });

    this.inFlight.add(p);
    this.manager._metrics.inFlightHandlers++;
    this._metrics.inFlightHandlers = this.inFlight.size;
  }

  async _processMessage(message) {
    message.receivedAt = now();
    message.group = this.group;
    message.consumer = this.consumer;

    this.manager._metrics.messagesRead++;
    this._metrics.messagesRead++;

    const ctx = this._createContext(message);

    this.manager._safeEmit('message:received', this.manager._eventMessage(message));

    try {
      if (this.options.handlerMode === 'message' || (this.options.handlerMode === 'auto' && this.handler.length < 2)) {
        await this.handler(message, ctx);
      } else {
        await this.handler(message.id, message.data);
      }

      this.lastProcessedAt = now();

      if (this.options.autoAck !== false && !ctx.acked) {
        await ctx.ack();
      }

      this.manager._metrics.messagesProcessed++;
      this._metrics.messagesProcessed++;

      this.manager._safeEmit('message:processed', {
        stream: message.stream,
        group: this.group,
        consumer: this.consumer,
        id: message.id,
      });
      this.manager._forwardEvent('redis:stream:message:processed', {
        stream: message.stream,
        group: this.group,
        consumer: this.consumer,
        id: message.id,
      });
    } catch (err) {
      await this._handleMessageFailure(message, err);
    }
  }

  _createContext(message) {
    const controller = this;

    const ctx = {
      client: this.client,
      streams: this.manager,
      stream: message.stream,
      group: this.group,
      consumer: this.consumer,
      signal: this.abortController.signal,
      logger: this.options.logger || this.manager.options.logger,
      acked: false,

      ack: async () => {
        if (ctx.acked) return 0;
        const count = await this.manager.ack(message.stream, this.group, message.id);
        ctx.acked = true;
        controller.manager._metrics.messagesAcked += Number(count || 0);
        controller._metrics.messagesAcked += Number(count || 0);
        controller.manager._safeEmit('message:ack', {
          stream: message.stream,
          group: this.group,
          consumer: this.consumer,
          id: message.id,
          count,
        });
        return count;
      },

      fail: async (err) => {
        throw err || new StreamManagerError('Stream message failed.', {
          code: 'STREAM_HANDLER_FAILED',
          stream: message.stream,
          group: this.group,
          consumer: this.consumer,
          messageId: message.id,
        });
      },

      retry: async (delayMs = 0) => {
        await sleep(typeof delayMs === 'function' ? delayMs(message.attempts || 1) : Number(delayMs || 0), this.abortController.signal);
        controller.manager._metrics.messagesRetried++;
        controller._metrics.messagesRetried++;
        controller.manager._safeEmit('message:retry', {
          stream: message.stream,
          group: this.group,
          consumer: this.consumer,
          id: message.id,
          attempts: message.attempts,
        });
      },

      deadletter: async (reason = 'manual') => {
        const result = await this.manager.deadletter(message, {
          deadLetterStream: this.options.deadLetterStream,
          reason,
          error: reason instanceof Error ? reason : undefined,
        });
        await ctx.ack();
        return result;
      },
    };

    return ctx;
  }

  async _handleMessageFailure(message, err) {
    this._recordHandlerError(message, err);

    const attempts = Number(message.attempts || 1);
    const shouldDeadletter =
      this.options.deadLetterStream &&
      this.options.maxAttempts > 0 &&
      attempts >= this.options.maxAttempts;

    if (shouldDeadletter) {
      try {
        await this.manager.deadletter(message, {
          deadLetterStream: this.options.deadLetterStream,
          reason: 'max-attempts',
          error: err,
        });
        await this.manager.ack(message.stream, this.group, message.id);
      } catch (dlqErr) {
        this.manager._recordError('deadletterErrors', dlqErr);
        throw dlqErr;
      }
      return;
    }

    const backoff = typeof this.options.retryBackoffMs === 'function'
      ? this.options.retryBackoffMs(attempts)
      : Number(this.options.retryBackoffMs || 0);

    if (backoff > 0) {
      this.manager._metrics.messagesRetried++;
      this._metrics.messagesRetried++;
      this.manager._safeEmit('message:retry', {
        stream: message.stream,
        group: this.group,
        consumer: this.consumer,
        id: message.id,
        attempts,
        delayMs: backoff,
      });
      await sleep(backoff, this.abortController.signal);
    }

    // Important Redis Streams semantic:
    // no ack on handler failure unless DLQ path explicitly acked.
    // The message remains pending and can later be reclaimed.
  }

  async _maybeReclaimPending() {
    const due = this.options.reclaimIntervalMs <= 0 || now() - this.lastReclaimAt >= this.options.reclaimIntervalMs;
    if (!due) return;

    this.lastReclaimAt = now();

    try {
      const res = await this.manager.autoClaim(
        this.stream,
        this.group,
        this.consumer,
        this.options.minIdleMs,
        this.claimCursor,
        { count: this.options.claimBatchSize }
      );

      this.claimCursor = res.nextId || '0-0';

      for (const message of res.messages) {
        await this._waitForSlot();
        message.attempts = message.attempts || 2;
        this.manager._metrics.pendingClaimed++;
        this._metrics.pendingClaimed++;
        this.manager._safeEmit('pending:claimed', {
          stream: this.stream,
          group: this.group,
          consumer: this.consumer,
          id: message.id,
        });
        this._dispatchMessage(message);
      }
    } catch (err) {
      this.manager._recordError('claimErrors', err);
      this.manager._safeEmit('loop:error', {
        stream: this.stream,
        group: this.group,
        consumer: this.consumer,
        error: err,
      });
    }
  }

  _recordHandlerError(message, err) {
    this.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: now(),
      id: message?.id,
    };

    this.manager._metrics.messagesFailed++;
    this.manager._metrics.handlerErrors++;
    this._metrics.messagesFailed++;
    this._metrics.handlerErrors++;

    this.manager._safeEmit('message:failed', {
      stream: message.stream,
      group: this.group,
      consumer: this.consumer,
      id: message.id,
      error: this.lastError,
    });
    this.manager._forwardEvent('redis:stream:message:failed', {
      stream: message.stream,
      group: this.group,
      consumer: this.consumer,
      id: message.id,
      error: this.lastError,
    });
  }

  _recordLoopError(err) {
    this.loopErrors++;
    this.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: now(),
    };

    this.manager._metrics.loopErrors++;
    this._metrics.loopErrors++;
    this.manager._recordLastError(err);

    this.manager._safeEmit('loop:error', {
      stream: this.stream,
      group: this.group,
      consumer: this.consumer,
      error: this.lastError,
    });
  }
}

export class StreamManager extends EventEmitter {
  constructor(client, options = {}) {
    super();

    this.client = client;
    this.options = normalizeOptions(options);
    this._metrics = createMetrics();
    this._consumers = new Map();
  }

  /**
   * Appends a message to the stream.
   *
   * Backward-compatible:
   *   add(key, id, data)
   *
   * New:
   *   add(key, id, data, { maxLen, approximate })
   *   add(key, id, data, { trim: { strategy, threshold, approximate } })
   */
  async add(key, id = '*', data = {}, options = {}) {
    const stream = validateStreamKey(key);

    if (id && typeof id === 'object' && !Array.isArray(id) && !Buffer.isBuffer(id)) {
      options = data || {};
      data = id;
      id = '*';
    }

    validateId(id, stream);

    const args = ['XADD', stream];

    this._appendTrimArgs(args, options);

    args.push(id);

    const fields = this.encodeFields(data, options);
    args.push(...fields);

    const result = await this.client.sendCommand(args);

    this._metrics.added++;
    this._safeEmit('stream:add', {
      stream,
      id: asString(result),
    });

    return result;
  }

  encodeFields(data, options = {}) {
    const strict = options.strict ?? this.options.strict;
    const jsonFields = options.jsonFields ?? options.json ?? this.options.jsonFields;
    const fieldPrefix = options.fieldPrefix ?? this.options.fieldPrefix;

    if (data == null) {
      throw new StreamManagerError('Stream data must not be null or undefined.', {
        code: 'STREAM_INVALID_DATA',
      });
    }

    const out = [];

    const pushPair = (field, value) => {
      if (field === undefined || field === null || field === '') {
        throw new StreamManagerError('Stream field must be non-empty.', {
          code: 'STREAM_INVALID_DATA',
        });
      }

      if (value === undefined && strict) {
        throw new StreamManagerError(`Stream field '${String(field)}' is undefined.`, {
          code: 'STREAM_INVALID_DATA',
        });
      }

      const encodedField = fieldPrefix ? `${fieldPrefix}${asString(field)}` : field;
      let encodedValue = value;

      if (value === undefined) encodedValue = '';
      else if (jsonFields && value !== null && typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) {
        encodedValue = JSON.stringify(value);
      } else if (typeof value === 'boolean') {
        encodedValue = value ? 'true' : 'false';
      } else if (typeof value === 'bigint') {
        encodedValue = value.toString();
      }

      out.push(encodedField, encodedValue);
    };

    if (data instanceof Map) {
      for (const [field, value] of data.entries()) pushPair(field, value);
    } else if (Array.isArray(data)) {
      if (data.length > 0 && Array.isArray(data[0])) {
        for (const pair of data) {
          if (!Array.isArray(pair) || pair.length !== 2) {
            throw new StreamManagerError('Stream field pair arrays must contain [field, value].', {
              code: 'STREAM_INVALID_DATA',
            });
          }
          pushPair(pair[0], pair[1]);
        }
      } else {
        if (data.length % 2 !== 0) {
          throw new StreamManagerError('Flat stream field arrays must contain an even number of items.', {
            code: 'STREAM_INVALID_DATA',
          });
        }
        for (let i = 0; i < data.length; i += 2) pushPair(data[i], data[i + 1]);
      }
    } else if (typeof data === 'object') {
      for (const [field, value] of Object.entries(data)) pushPair(field, value);
    } else {
      throw new StreamManagerError('Stream data must be an object, Map, or field/value array.', {
        code: 'STREAM_INVALID_DATA',
      });
    }

    if (out.length === 0) {
      throw new StreamManagerError('Stream data must contain at least one field.', {
        code: 'STREAM_INVALID_DATA',
      });
    }

    if (out.length / 2 > this.options.maxFieldCount) {
      throw new StreamManagerError(`Stream data exceeds maxFieldCount (${out.length / 2} > ${this.options.maxFieldCount}).`, {
        code: 'STREAM_INVALID_DATA',
      });
    }

    return out;
  }

  decodeFields(rawFields, options = {}) {
    if (!Array.isArray(rawFields)) return Object.create(null);

    const out = Object.create(null);
    const parseJson = options.parseJson === true;

    for (let i = 0; i < rawFields.length; i += 2) {
      const field = asString(rawFields[i]);
      let value = rawFields[i + 1];

      if (parseJson && value !== undefined) {
        const s = Buffer.isBuffer(value) || value instanceof Uint8Array ? asString(value) : value;
        if (typeof s === 'string' && (s.startsWith('{') || s.startsWith('['))) {
          try { value = JSON.parse(s); } catch {}
        }
      }

      out[field] = value;
    }

    return out;
  }

  async createGroup(stream, group, startId = '$', options = {}) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);

    try {
      const args = ['XGROUP', 'CREATE', s, g, startId];
      if (options.mkstream !== false) args.push('MKSTREAM');

      const result = await this.client.sendCommand(args);
      this._metrics.groupsCreated++;
      this._safeEmit('group:created', { stream: s, group: g, startId });
      return result;
    } catch (err) {
      throw this._wrapError(err, 'STREAM_GROUP_CREATE_FAILED', {
        stream: s,
        group: g,
      });
    }
  }

  async ensureGroup(stream, group, startId = '$') {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);

    try {
      await this.createGroup(s, g, startId, { mkstream: true });
      return true;
    } catch (err) {
      if (isBusyGroupError(err) || err?.cause && isBusyGroupError(err.cause)) {
        this._metrics.groupsExisting++;
        this._safeEmit('group:exists', { stream: s, group: g });
        return false;
      }
      throw err;
    }
  }

  destroyGroup(stream, group) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    return this.client.sendCommand(['XGROUP', 'DESTROY', s, g]);
  }

  deleteConsumer(stream, group, consumer) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    const c = validateConsumer(consumer, s, g);
    return this.client.sendCommand(['XGROUP', 'DELCONSUMER', s, g, c]);
  }

  async process(options, handler) {
    if (typeof handler !== 'function') {
      throw new StreamManagerError('Stream process handler must be a function.', {
        code: 'STREAM_INVALID_HANDLER',
      });
    }

    const opts = normalizeProcessOptions(options);
    const stream = validateStreamKey(opts.stream);
    const group = validateGroup(opts.group, stream);
    const consumer = validateConsumer(opts.consumer, stream, group);

    opts.stream = stream;
    opts.group = group;
    opts.consumer = consumer;
    opts.logger = opts.logger || this.options.logger;

    const key = makeStreamConsumerKey(stream, group, consumer);

    if (!opts.allowDuplicate && this._consumers.has(key)) {
      throw new StreamManagerError('A consumer loop for this stream/group/consumer is already running.', {
        code: 'STREAM_CONSUMER_EXISTS',
        stream,
        group,
        consumer,
      });
    }

    if (this._consumers.size >= this.options.maxConsumers) {
      throw new StreamManagerError(`Stream consumer limit reached (${this.options.maxConsumers}).`, {
        code: 'STREAM_BACKPRESSURE',
        stream,
        group,
        consumer,
      });
    }

    if (opts.ensureGroup !== false) {
      await this.ensureGroup(stream, group, opts.startId);
    }

    const controller = new StreamConsumerController(this, opts, handler);
    this._consumers.set(key, controller);
    controller.start();

    return makeCallableController(controller);
  }

  read(options = {}) {
    const streams = options.streams || (options.stream ? [options.stream] : []);
    const ids = options.ids || (options.id ? [options.id] : []);

    if (!Array.isArray(streams) || streams.length === 0) {
      throw new StreamManagerError('read() requires streams.', { code: 'STREAM_INVALID_KEY' });
    }

    const args = ['XREAD'];

    if (options.blockMs !== undefined) args.push('BLOCK', Math.max(0, Number(options.blockMs)));
    if (options.count !== undefined || options.batchSize !== undefined) {
      args.push('COUNT', Math.max(1, Number(options.count ?? options.batchSize)));
    }

    args.push('STREAMS', ...streams.map(validateStreamKey));

    const streamIds = ids.length ? ids : streams.map(() => '$');
    args.push(...streamIds.map((id) => validateId(asString(id))));

    return this.client.sendCommand(args);
  }

  readGroup(options = {}) {
    const stream = validateStreamKey(options.stream);
    const group = validateGroup(options.group, stream);
    const consumer = validateConsumer(options.consumer, stream, group);

    const batchSize = Math.max(1, Number(options.batchSize ?? options.count ?? 1));
    const blockMs = Math.max(0, Number(options.blockMs ?? 2000));
    const id = options.id || options.readId || '>';

    const args = [
      'XREADGROUP', 'GROUP', group, consumer,
      'BLOCK', blockMs,
      'COUNT', batchSize,
      'STREAMS', stream, id,
    ];

    return this.client.sendCommand(args);
  }

  parseStreamReadResponse(res, meta = {}) {
    if (!Array.isArray(res)) return [];

    const out = [];

    for (const streamEntry of res) {
      if (!Array.isArray(streamEntry)) continue;

      const stream = asString(streamEntry[0]);
      const messages = Array.isArray(streamEntry[1]) ? streamEntry[1] : [];

      out.push({
        stream,
        messages: messages.map((item) => {
          const id = asString(item[0]);
          const rawFields = item[1] || [];
          return {
            id,
            stream,
            group: meta.group,
            consumer: meta.consumer,
            data: this.decodeFields(rawFields, meta),
            rawFields,
            attempts: item.__attempts || 1,
            receivedAt: 0,
          };
        }),
      });
    }

    return out;
  }

  ack(stream, group, ids) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    const list = normalizeIds(ids);
    return this.client.sendCommand(['XACK', s, g, ...list]);
  }

  /**
   * Redis Streams has no native XNACK command.
   * This helper intentionally does NOT ack by default; the message stays pending.
   */
  async nack(stream, group, ids, options = {}) {
    if (options.deadLetterStream) {
      const list = normalizeIds(ids);
      for (const id of list) {
        await this.deadletter({
          id,
          stream,
          group,
          data: options.data || {},
          rawFields: [],
          attempts: options.attempts || 1,
        }, options);
      }
      if (options.ack !== false) return this.ack(stream, group, list);
    }

    return 0;
  }

  del(stream, ids) {
    const s = validateStreamKey(stream);
    return this.client.sendCommand(['XDEL', s, ...normalizeIds(ids)]);
  }

  trim(stream, options = {}) {
    const s = validateStreamKey(stream);
    const trim = options.trim || options;

    const strategy = trim.strategy || (trim.minId !== undefined ? 'MINID' : 'MAXLEN');
    const threshold = trim.threshold ?? trim.maxLen ?? trim.minId;

    if (threshold === undefined) {
      throw new StreamManagerError('trim() requires threshold, maxLen, or minId.', {
        code: 'STREAM_INVALID_DATA',
        stream: s,
      });
    }

    const args = ['XTRIM', s, strategy];
    if (trim.approximate === true) args.push('~');
    args.push(threshold);

    return this.client.sendCommand(args);
  }

  len(stream) {
    return this.client.sendCommand(['XLEN', validateStreamKey(stream)]);
  }

  range(stream, start = '-', end = '+', options = {}) {
    const args = ['XRANGE', validateStreamKey(stream), start, end];
    if (options.count !== undefined) args.push('COUNT', Math.max(1, Number(options.count)));
    return this.client.sendCommand(args);
  }

  revRange(stream, end = '+', start = '-', options = {}) {
    const args = ['XREVRANGE', validateStreamKey(stream), end, start];
    if (options.count !== undefined) args.push('COUNT', Math.max(1, Number(options.count)));
    return this.client.sendCommand(args);
  }

  pendingSummary(stream, group) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    return this.client.sendCommand(['XPENDING', s, g]);
  }

  async pending(stream, group, options = {}) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);

    if (!options || Object.keys(options).length === 0) {
      return this.pendingSummary(s, g);
    }

    const start = options.start || '-';
    const end = options.end || '+';
    const count = Math.max(1, Number(options.count || 10));

    const args = ['XPENDING', s, g, start, end, count];

    if (options.consumer) args.push(validateConsumer(options.consumer, s, g));

    const res = await this.client.sendCommand(args);
    return Array.isArray(res) ? res.map(normalizePendingEntry) : res;
  }

  claim(stream, group, consumer, minIdleMs, ids, options = {}) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    const c = validateConsumer(consumer, s, g);

    const args = ['XCLAIM', s, g, c, Math.max(0, Number(minIdleMs || 0)), ...normalizeIds(ids)];

    if (options.idle !== undefined) args.push('IDLE', Number(options.idle));
    if (options.time !== undefined) args.push('TIME', Number(options.time));
    if (options.retryCount !== undefined) args.push('RETRYCOUNT', Number(options.retryCount));
    if (options.force === true) args.push('FORCE');
    if (options.justId === true) args.push('JUSTID');

    return this.client.sendCommand(args);
  }

  async autoClaim(stream, group, consumer, minIdleMs, start = '0-0', options = {}) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    const c = validateConsumer(consumer, s, g);

    const args = ['XAUTOCLAIM', s, g, c, Math.max(0, Number(minIdleMs || 0)), start];

    if (options.count !== undefined) args.push('COUNT', Math.max(1, Number(options.count)));
    if (options.justId === true) args.push('JUSTID');

    try {
      const res = await this.client.sendCommand(args);

      if (!Array.isArray(res)) {
        return { nextId: '0-0', messages: [], deleted: [] };
      }

      const nextId = asString(res[0] || '0-0');
      const rawMessages = Array.isArray(res[1]) ? res[1] : [];
      const deleted = Array.isArray(res[2]) ? res[2].map(asString) : [];

      return {
        nextId,
        messages: rawMessages.map((item) => {
          if (options.justId === true) {
            return {
              id: asString(item),
              stream: s,
              group: g,
              consumer: c,
              data: Object.create(null),
              rawFields: [],
              attempts: 2,
              receivedAt: 0,
            };
          }

          const id = asString(item[0]);
          const rawFields = item[1] || [];
          return {
            id,
            stream: s,
            group: g,
            consumer: c,
            data: this.decodeFields(rawFields),
            rawFields,
            attempts: 2,
            receivedAt: 0,
          };
        }),
        deleted,
      };
    } catch (err) {
      throw this._wrapError(err, 'STREAM_CLAIM_FAILED', {
        stream: s,
        group: g,
        consumer: c,
      });
    }
  }

  infoStream(stream) {
    return this.client.sendCommand(['XINFO', 'STREAM', validateStreamKey(stream)])
      .then(normalizeRedisInfoArray);
  }

  infoGroups(stream) {
    return this.client.sendCommand(['XINFO', 'GROUPS', validateStreamKey(stream)]);
  }

  infoConsumers(stream, group) {
    const s = validateStreamKey(stream);
    const g = validateGroup(group, s);
    return this.client.sendCommand(['XINFO', 'CONSUMERS', s, g]);
  }

  async deadletter(message, options = {}) {
    const deadLetterStream = options.deadLetterStream || `${message.stream}:dead`;

    try {
      const error = options.error;
      const data = {
        stream: message.stream,
        group: message.group || '',
        consumer: message.consumer || '',
        id: message.id,
        reason: options.reason || error?.message || 'failed',
        attempts: String(message.attempts || 1),
        payload: JSON.stringify(message.data || {}),
        failedAt: String(now()),
      };

      const result = await this.add(deadLetterStream, '*', data);

      this._metrics.messagesDeadlettered++;
      this._safeEmit('message:deadletter', {
        stream: message.stream,
        deadLetterStream,
        id: message.id,
        deadLetterId: asString(result),
      });
      this._forwardEvent('redis:stream:deadlettered', {
        stream: message.stream,
        deadLetterStream,
        id: message.id,
        deadLetterId: asString(result),
      });

      return result;
    } catch (err) {
      throw this._wrapError(err, 'STREAM_DEADLETTER_FAILED', {
        stream: message.stream,
        group: message.group,
        consumer: message.consumer,
        messageId: message.id,
      });
    }
  }

  metrics() {
    const m = cloneMetrics(this._metrics);
    m.activeConsumers = this._consumers.size;
    return m;
  }

  resetMetrics() {
    this._metrics = createMetrics();
    return this;
  }

  snapshot() {
    return {
      consumers: Array.from(this._consumers.values()).map((c) => c.snapshot()),
      metrics: this.metrics(),
      options: {
        strict: this.options.strict,
        observability: this.options.observability,
        includePayloadInEvents: this.options.includePayloadInEvents,
        maxConsumers: this.options.maxConsumers,
      },
    };
  }

  health() {
    const consumers = Array.from(this._consumers.values());
    const degraded = consumers.some((c) => c.health().status === 'degraded');

    return {
      status: degraded ? 'degraded' : 'ok',
      activeConsumers: consumers.length,
      inFlightHandlers: consumers.reduce((sum, c) => sum + c.inFlight.size, 0),
      lastError: this._metrics.lastError,
      consumers: consumers.map((c) => c.health()),
    };
  }

  async stopAll(options = {}) {
    const consumers = Array.from(this._consumers.values());
    await Promise.allSettled(consumers.map((consumer) => consumer.stop(options)));
  }

  _appendTrimArgs(args, options = {}) {
    const trim = options.trim || (options.maxLen !== undefined ? {
      strategy: 'MAXLEN',
      threshold: options.maxLen,
      approximate: options.approximate,
    } : null);

    if (!trim) return;

    const strategy = trim.strategy || 'MAXLEN';
    const threshold = trim.threshold ?? trim.maxLen ?? trim.minId;

    if (threshold === undefined) {
      throw new StreamManagerError('Stream trim requires a threshold.', {
        code: 'STREAM_INVALID_DATA',
      });
    }

    args.push(strategy);
    if (trim.approximate === true) args.push('~');
    args.push(threshold);
  }

  _eventMessage(message) {
    const out = {
      stream: message.stream,
      group: message.group,
      consumer: message.consumer,
      id: message.id,
      attempts: message.attempts,
    };

    if (this.options.includePayloadInEvents) {
      out.data = message.data;
    }

    return out;
  }

  _safeEmit(event, payload) {
    if (!this.options.observability) return false;

    const listeners = this.listeners(event);
    for (const listener of listeners) {
      try {
        listener(payload);
      } catch (err) {
        this._log('error', 'StreamManager listener failed', err);
      }
    }

    return listeners.length > 0;
  }

  _forwardEvent(name, payload) {
    const dispatcher = this.options.events;
    if (!dispatcher) return;

    try {
      if (typeof dispatcher.dispatch === 'function') {
        Promise.resolve(dispatcher.dispatch(name, payload)).catch((err) => {
          this._log('error', `RawNode event dispatch failed: ${name}`, err);
        });
      } else if (typeof dispatcher.emit === 'function') {
        dispatcher.emit(name, payload);
      }
    } catch (err) {
      this._log('error', `RawNode event forwarding failed: ${name}`, err);
    }
  }

  _recordLastError(err) {
    this._metrics.lastError = {
      code: err?.code,
      message: err?.message || String(err),
      at: now(),
    };
  }

  _recordError(metric, err) {
    if (metric && typeof this._metrics[metric] === 'number') {
      this._metrics[metric]++;
    }
    this._recordLastError(err);
  }

  _wrapError(err, code, meta = {}) {
    const wrapped = new StreamManagerError(err?.message || String(err), {
      code,
      cause: err,
      ...meta,
    });
    this._recordLastError(wrapped);
    return wrapped;
  }

  _log(level, message, err) {
    const logger = this.options.logger;
    if (!logger) return;

    try {
      const fn = logger[level] || logger.error || logger.log;
      if (typeof fn === 'function') fn.call(logger, message, err);
    } catch {}
  }
}

export default StreamManager;
