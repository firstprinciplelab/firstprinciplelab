'use strict';

import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import v8 from 'node:v8';
import { MemoryStore } from './store/index.js';
import { MinHeap } from './ttl/min-heap.js';
import { TimingWheelTTL } from './ttl/timing-wheel.js';
import { createClient } from '#redis';
import { parseDurationSeconds, applyTtlJitterMs, secondsFromMs, parseDurationMs } from './support/duration.js';
import { prepareForCacheSet, prepareForCacheGet } from './support/clone.js';
import { CacheMetrics } from './observability/metrics.js';
import { CacheFlightRecorder } from './observability/flight-recorder.js';
import { MemoryPressureController } from './memory/MemoryPressureController.js';
import { CacheHealth } from './observability/health.js';
import { CacheConfiguration } from './config/CacheConfiguration.js';
import { resolveCacheCompatibilityProfile } from './compatibility/CompatibilityProfile.js';
import { CacheCodecRegistry } from './codecs/CacheCodecRegistry.js';
import { CodecWorkerPool } from './codecs/CodecWorkerPool.js';
import { CacheEnvelope } from './codecs/CacheEnvelope.js';
import { CacheEncryption } from './security/CacheEncryption.js';
import { InFlightRegistry } from './core/InFlightRegistry.js';
import { L2WriteBuffer } from './l2/L2WriteBuffer.js';
import {
  CacheClosedError,
  CacheKeyError,
  CacheL2UnavailableError,
  CacheSerializationError,
  CacheValueTooLargeError,
  CacheOperationAbortedError,
} from './errors.js';

// Legacy value markers remain decodable forever within the v1 compatibility contract.
const M_BUF = 0x00;
const M_JSON = 0x01;
const M_STR = 0x02;
const M_NUM = 0x03;
const M_BOOL = 0x04;
const M_NULL = 0x05;
const M_BIGINT = 0x07;
const M_DATE = 0x08;
const M_STRUCTURED = 0x09;

const INTERNAL_UNDEFINED = Object.freeze({ __rawnodeCacheInternal: 'undefined:v1' });
function isInternalUndefined(value) { return value?.__rawnodeCacheInternal === 'undefined:v1' && Object.keys(value).length === 1; }
function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
function commandKey(args) {
  const value = args?.[1];
  if (value == null) return null;
  return Buffer.isBuffer(value) ? `b:${value.toString('base64')}` : `s:${String(value)}`;
}
function byteLengthMaybe(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof ArrayBuffer) return value.byteLength;
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return 0; }
}
function safeErrorEmit(emitter, error) {
  if (emitter.listenerCount('error') > 0) emitter.emit('error', error);
  else emitter.emit('cacheError', error);
}

/**
 * RawNodeCache enterprise engine.
 *
 * Compatibility guarantees:
 * - synchronous L1 get()/set()/del() remain available;
 * - legacy value markers and L2 envelopes remain readable;
 * - Redis remains optional;
 * - existing events and stats remain present;
 * - new durability, metadata and lifecycle APIs are additive.
 */
export class RawNodeCache extends EventEmitter {
  constructor(options = {}) {
    super();

    this.configuration = new CacheConfiguration(options);
    this.options = this.configuration.value;
    this.compatibility = resolveCacheCompatibilityProfile(this.options.profile);
    this.clock = this.options.clock && typeof this.options.clock.now === 'function' ? this.options.clock : Date;
    this.random = typeof this.options.random === 'function' ? this.options.random : Math.random;
    this.state = 'ready';
    this.startedAt = this._now();
    this.closedAt = 0;
    this._closePromise = null;
    this._extensionsFrozen = false;
    this._autoUnref = this.options.lifecycle.autoUnref;
    this._plugins = null;
    this._pluginMax = Math.max(1, Number(options.plugins?.max || 256));
    this._backgroundTasks = new Set();

    this.metricsCollector = new CacheMetrics(this.options.metrics || {});
    this.flightRecorder = this.options.flightRecorder?.enabled
      ? new CacheFlightRecorder(this.options.flightRecorder)
      : null;
    this.codecs = options.codecs instanceof CacheCodecRegistry ? options.codecs : new CacheCodecRegistry(options.codecs || {});
    this.codecWorkers = options.codecWorkers instanceof CodecWorkerPool
      ? options.codecWorkers
      : new CodecWorkerPool({
          ...(this.options.codecWorkers || {}),
          onEvent: (type, payload) => {
            this.flightRecorder?.record(`codec-worker:${type}`, { store: this.options.storeName, error: payload?.error });
            this._hook?.('onCodecWorkerEvent', type, payload);
          },
        });
    this.ownsEncryption = !(options.encryption instanceof CacheEncryption);
    this.encryption = this.ownsEncryption
      ? new CacheEncryption(this.options.encryption || {})
      : options.encryption;
    for (const codec of options.customCodecs || []) this.codecs.register(codec);
    if (this.options.profile === 'production' || this.options.profile === 'strict') this.codecs.freeze();

    this.store = new MemoryStore(this.options);
    this.memoryPressure = new MemoryPressureController({
      ...(this.options.memoryPressure || {}),
      onEvent: (type, payload) => {
        this.flightRecorder?.record(`memory:${type}`, { store: this.options.storeName, value: payload?.evicted, durationMs: payload?.durationMs });
        this._hook?.('onMemoryPressure', type, payload);
      },
    });
    this._pressureWriteCounter = 0;
    this.ttlHeap = new MinHeap();
    this._ttlIndex = new Map();
    this._ttlHeapKeys = new Set();
    this._expiryTimer = null;
    this._expiryTimerDueAt = 0;
    this._sweepScheduled = false;
    this._sweepImmediate = null;
    this._housekeepingInterval = null;
    this._compaction = null;
    this._compactionImmediate = null;

    this.ttlWheel = this.options.ttlEngine === 'wheel'
      ? new TimingWheelTTL({
          ...this.options.ttlWheel,
          clock: this.clock,
          autoUnref: this._autoUnref,
          budgetMs: this.options.ttlBudgetMs,
          maxPerTick: this.options.ttlMaxPerTick,
          onExpire: (key, expectedExpiryMs) => this._expireFromWheel(key, expectedExpiryMs),
          onOverflow: (key, expiryMs) => this._scheduleHeapOnly(key, expiryMs),
          onError: (error, key) => this._hook('onTTLError', { error, key }),
        })
      : null;

    this._expiryTimerCb = () => {
      this._expiryTimer = null;
      this._expiryTimerDueAt = 0;
      this._checkExpiryBudgeted();
      this._armExpiryTimer(true);
    };
    this._sweepImmediateCb = () => {
      this._sweepScheduled = false;
      this._sweepImmediate = null;
      this._checkExpiryBudgeted();
      this._armExpiryTimer();
    };

    this.stats = { l2Errors: 0, lastError: null }; // available during eager Redis initialization

    this.redis = null;
    this.useRedis = false;
    this.ownsRedis = false;
    this.l2Writer = null;
    this._l2WritePolicy = this.options.l2;
    this._mutationSequence = 0;
    if (this.options.redis) this._initRedis(this.options.redis);

    // The compatibility profile keeps the original synchronous L1 path free
    // from enterprise coordination work when Redis and the optional background
    // subsystems are not active. The richer async APIs continue through the
    // canonical mutation coordinator below.
    this._compatL1Fast = this.options.profile === 'compat'
      && !this.useRedis
      && !this.encryption.enabled
      && !this.codecWorkers.enabled
      && !this.memoryPressure.enabled
      && !this.flightRecorder
      && (this.options.consistency === 'eventual' || this.options.consistency === 'local');

    this.inflight = new InFlightRegistry({
      ...this.options.inflight,
      clock: this.clock,
      onEvent: (type, payload) => this._onInflightEvent(type, payload),
    });
    // Public v1 compatibility map. It contains the same producer promises that
    // are coordinated by the bounded registry.
    this.pending = new Map();

    const earlyL2Errors = this.stats.l2Errors || 0;
    const earlyLastError = this.stats.lastError || null;
    this.stats = {
      hits: 0,
      misses: 0,
      l2Hits: 0,
      l2Misses: 0,
      sets: 0,
      dels: 0,
      evictions: 0,
      expirations: 0,
      staleHits: 0,
      staleIfErrorHits: 0,
      revalidations: 0,
      coalescedFetches: 0,
      producerErrors: 0,
      producerTimeouts: 0,
      producerAborts: 0,
      l2Errors: earlyL2Errors,
      l2Writes: 0,
      l2WritesQueued: 0,
      l2WritesDropped: 0,
      l2QueueMax: 0,
      l2QueueBytesMax: 0,
      l2ReadRepairs: 0,
      l2EncryptionRepairs: 0,
      corruptEntries: 0,
      serializationErrors: 0,
      admissionRejections: 0,
      memoryPressureEvents: 0,
      memoryPressureEvictions: 0,
      bulkGets: 0,
      bulkSets: 0,
      touches: 0,
      increments: 0,
      atomicIncrements: 0,
      clears: 0,
      compactions: 0,
      compactionYields: 0,
      compactionMs: 0,
      lastError: earlyLastError,
    };

    if (this.options.checkperiod > 0) this._startHousekeeping();
  }

  // -------------------------------------------------------------------------
  // Lifecycle and extensions
  // -------------------------------------------------------------------------

  async start() {
    this._assertOpen('start');
    if (this.redis && typeof this.redis.connect === 'function' && this.redis.isClosed?.()) await this.redis.connect();
    this.state = 'ready';
    return this;
  }

  ready() { return this.state === 'ready'; }
  isReady() { return this.ready(); }
  isClosed() { return this.state === 'closed' || this.state === 'closing'; }

  _assertOpen(operation) {
    if (!this.isClosed()) return;
    if (this.options.lifecycle.failWhenClosed) throw new CacheClosedError(operation);
  }

  use(plugin) {
    this._assertOpen('use');
    if (!plugin) return this;
    if (this._extensionsFrozen && !this.compatibility.permissivePlugins) throw new CacheSerializationError('Cache extensions are frozen.', { code: 'CACHE_EXTENSIONS_FROZEN' });
    if (!this._plugins) this._plugins = [];
    if (this._plugins.length >= this._pluginMax) throw new CacheSerializationError(`Cache plugin count exceeds [${this._pluginMax}].`, { code: 'CACHE_PLUGIN_LIMIT' });
    this._plugins.push(plugin);
    return this;
  }

  freezeExtensions() { this._extensionsFrozen = true; this.codecs.freeze(); return this; }

  _hook(name, ...args) {
    const list = this._plugins;
    if (!list) return;
    for (let index = 0; index < list.length; index++) {
      const fn = list[index]?.[name];
      if (typeof fn !== 'function') continue;
      try {
        const result = fn(...args);
        if (result && typeof result.then === 'function') result.catch((error) => this._recordError(error, `hook:${name}`));
      } catch (error) { this._recordError(error, `hook:${name}`); }
    }
  }

  _recordError(error, stage = null) {
    if (!this.stats) this.stats = { l2Errors: 0, lastError: null };
    this.stats.lastError = { at: this._now(), stage, code: error?.code || null, message: error?.message || String(error) };
    this.flightRecorder?.record('error', { store: this.options.storeName, error, message: stage });
    this._hookSafe('onError', error, stage);
  }

  _trackBackground(promise, stage = 'background') {
    if (!promise || typeof promise.then !== 'function') return null;
    const task = Promise.resolve(promise)
      .catch((error) => {
        this._recordError(error, stage);
        return undefined;
      })
      .finally(() => this._backgroundTasks.delete(task));
    this._backgroundTasks.add(task);
    return task;
  }

  async drainBackground(options = {}) {
    const timeoutMs = parseDurationMs(options.timeoutMs ?? this.options.lifecycle.closeTimeoutMs, this.options.lifecycle.closeTimeoutMs, { numberUnit: 'ms' });
    const startedAt = this._now();
    let completed = 0;
    while (this._backgroundTasks.size > 0) {
      const tasks = Array.from(this._backgroundTasks);
      if (timeoutMs > 0) {
        const remaining = Math.max(0, timeoutMs - (this._now() - startedAt));
        if (remaining <= 0) break;
        let timer;
        await Promise.race([
          Promise.allSettled(tasks),
          new Promise((resolve) => {
            timer = setTimeout(resolve, remaining);
            if (this._autoUnref) timer.unref?.();
          }),
        ]).finally(() => { if (timer) clearTimeout(timer); });
      } else {
        await Promise.allSettled(tasks);
      }
      completed += tasks.length;
      if (timeoutMs > 0 && this._now() - startedAt >= timeoutMs) break;
    }
    return { completed, pending: this._backgroundTasks.size, timedOut: this._backgroundTasks.size > 0 };
  }

  _hookSafe(name, ...args) {
    const list = this._plugins;
    if (!list) return;
    for (const plugin of list) { try { plugin?.[name]?.(...args); } catch {} }
  }

  ref() {
    this._autoUnref = false;
    this._expiryTimer?.ref?.();
    this._housekeepingInterval?.ref?.();
    this.ttlWheel?.ref?.();
    return this;
  }

  unref() {
    this._autoUnref = true;
    this._expiryTimer?.unref?.();
    this._housekeepingInterval?.unref?.();
    this.ttlWheel?.unref?.();
    return this;
  }

  // -------------------------------------------------------------------------
  // Redis and L2
  // -------------------------------------------------------------------------

  _initRedis(redisOptions) {
    try {
      if (redisOptions && typeof redisOptions.sendCommand === 'function') {
        this.redis = redisOptions;
        this.ownsRedis = false;
      } else {
        this.redis = createClient(redisOptions || {});
        this.ownsRedis = true;
      }
      this.useRedis = true;
      this.redis.on?.('error', (error) => { this.stats.l2Errors = (this.stats.l2Errors || 0) + 1; this._recordError(error, 'redis'); safeErrorEmit(this, error); });
      this.redis.on?.('ready', () => this.emit('redis:ready'));
      this.redis.on?.('reconnecting', () => this.emit('redis:reconnecting'));
      this.l2Writer = new L2WriteBuffer(this.redis, {
        ...this.options.l2,
        clock: this.clock,
        onEvent: (type, payload) => this._onL2WriterEvent(type, payload),
      });
      this._l2Queue = this.l2Writer.queue;
      Object.defineProperty(this, '_l2CircuitOpenUntil', { configurable: true, enumerable: false, get: () => this.l2Writer?.circuitOpenUntil || 0 });
      Object.defineProperty(this, '_l2ConsecutiveErrors', { configurable: true, enumerable: false, get: () => this.l2Writer?.consecutiveErrors || 0 });
    } catch (error) {
      this.redis = null;
      this.useRedis = false;
      this.ownsRedis = false;
      this._l2Queue = [];
      this._recordError(error, 'redis:init');
      safeErrorEmit(this, error);
    }
  }

  _onL2WriterEvent(type, payload) {
    this.flightRecorder?.record(`l2:${type}`, { store: this.options.storeName, key: payload?.key, error: payload?.error });
    const snapshot = this.l2Writer?.snapshot?.();
    if (snapshot) {
      this.stats.l2QueueMax = Math.max(this.stats.l2QueueMax, snapshot.stats.maxDepth || 0);
      this.stats.l2QueueBytesMax = Math.max(this.stats.l2QueueBytesMax, snapshot.stats.maxBytes || 0);
      this.stats.l2WritesDropped = snapshot.stats.dropped || 0;
      this.stats.l2WritesQueued = snapshot.stats.queued || 0;
      this.stats.l2Writes = snapshot.stats.executed || 0;
    }
    if (type === 'error') {
      this.stats.l2Errors = (this.stats.l2Errors || 0) + 1;
      this._hook('onL2Error', payload.error);
    } else if (type === 'circuitOpen') this._hook('onL2Degraded', payload.error);
  }

  _onInflightEvent(type, payload) {
    this.flightRecorder?.record(`producer:${type}`, { store: this.options.storeName, key: payload?.key, error: payload?.error, durationMs: payload?.ageMs });
    if (type === 'joined') this.stats.coalescedFetches++;
    if (type === 'failed') {
      this.stats.producerErrors++;
      if (payload.error?.code === 'CACHE_OPERATION_TIMEOUT') this.stats.producerTimeouts++;
      if (payload.error?.code === 'CACHE_OPERATION_ABORTED' || payload.error?.code === 'CACHE_PRODUCER_INVALIDATED') this.stats.producerAborts++;
    }
    this._hook(`onProducer${type[0].toUpperCase()}${type.slice(1)}`, payload);
  }

  _now() { return Number(this.clock.now()); }

  _l2Key(key) {
    if (typeof key === 'string') return this.options.l2Prefix ? this.options.l2Prefix + key : key;
    if (Buffer.isBuffer(key)) {
      if (!this.options.l2Prefix) return key;
      const prefix = Buffer.from(this.options.l2Prefix);
      const out = Buffer.allocUnsafe(prefix.length + key.length);
      prefix.copy(out, 0);
      key.copy(out, prefix.length);
      return out;
    }
    return null;
  }

  _encryptionAad(l2Key) {
    const base = this.options.encryption?.aad || `${this.options.storeName || 'default'}:${this.options.l2Prefix || ''}`;
    const identity = Buffer.isBuffer(l2Key)
      ? `buffer:${l2Key.toString('base64')}`
      : `string:${String(l2Key)}`;
    return `${base}\0${identity}`;
  }

  _validateKey(key) {
    const l2Key = this._l2Key(key);
    if (l2Key == null && this.useRedis) throw new CacheKeyError('Redis-backed cache keys must be strings or Buffers.', { details: { type: typeof key } });
    const bytes = typeof key === 'string' ? Buffer.byteLength(key) : Buffer.isBuffer(key) ? key.length : 0;
    if (this.options.maxKeyBytes > 0 && bytes > this.options.maxKeyBytes) {
      throw new CacheKeyError(`Cache key exceeds maxKeyBytes (${bytes} > ${this.options.maxKeyBytes}).`, { code: 'CACHE_KEY_TOO_LARGE', details: { bytes, maximum: this.options.maxKeyBytes } });
    }
    return l2Key;
  }

  // -------------------------------------------------------------------------
  // Core writes
  // -------------------------------------------------------------------------

  set(key, value, ttl, options = null) {
    if (this._compatL1Fast && !options?.consistency && options?.waitL2 !== true) {
      this._setCompatL1(key, value, ttl, options);
      return true;
    }
    const result = this._setInternal(key, value, ttl, options || {});
    this._trackBackground(result.l2Promise, 'l2:set');
    return true;
  }

  _setCompatL1(key, value, ttl, options = null) {
    if ((this.state === 'closed' || this.state === 'closing') && this.options.lifecycle.failWhenClosed) {
      throw new CacheClosedError('set');
    }
    if (value === undefined && options?.cacheUndefined !== true) {
      this.del(key, options);
      return;
    }

    const actualValue = value === undefined ? INTERNAL_UNDEFINED : value;
    const rawValue = prepareForCacheSet(actualValue, this.options);
    if (this.options.maxValueBytes > 0) {
      const bytes = byteLengthMaybe(rawValue);
      if (bytes > this.options.maxValueBytes) {
        throw new CacheValueTooLargeError(bytes, this.options.maxValueBytes, { operation: 'set' });
      }
    }

    const appliedTTL = parseDurationSeconds(ttl !== undefined ? ttl : this.options.stdTTL, this.options.stdTTL);
    const ttlMs = appliedTTL > 0
      ? applyTtlJitterMs(appliedTTL * 1000, options?.jitter ?? this.options.ttlJitter, this.random)
      : 0;
    const now = this._now();
    const freshUntil = ttlMs > 0 ? now + ttlMs : 0;
    const swr = options?.swr ?? this.options.swr;
    const staleSeconds = parseDurationSeconds(swr?.staleFor, 0);
    const staleUntil = freshUntil > 0 && staleSeconds > 0
      ? freshUntil + staleSeconds * 1000
      : freshUntil;
    const encoded = this.options.useBuffer;
    const packed = encoded ? this._packLegacy(rawValue) : rawValue;
    const negative = options?.negative === true;
    const record = (!encoded && !negative)
      ? { value: packed, expiry: freshUntil, staleUntil }
      : { value: packed, encoded, expiry: freshUntil, staleUntil, writtenAt: now, negative };
    const admission = this.store.set(key, record);

    const evictedKeys = admission.evictedKeys;
    if (evictedKeys?.length) {
      this.stats.evictions += evictedKeys.length;
      for (let index = 0; index < evictedKeys.length; index++) {
        const evictedKey = evictedKeys[index];
        this._unschedule(evictedKey);
        if (options?.emit !== false) this.emit('evicted', evictedKey);
        this._hook('onEvict', evictedKey);
      }
    }

    if (admission.admitted !== false) {
      const finalExpiry = staleUntil || freshUntil;
      if (finalExpiry > 0) this._schedule(key, finalExpiry);
      else this._unschedule(key);
    } else {
      this.stats.admissionRejections++;
      this._unschedule(key);
      this._hook('onAdmissionRejected', key, admission);
    }

    this.stats.sets++;
    if (options?.emit !== false) {
      this.emit('set', key, value);
      this._hook('onSet', key, value);
    }
    this._armExpiryTimer(true);
  }

  async setAsync(key, value, ttl, options = {}) {
    const codec = options.codec || (value && typeof value === 'object' ? 'json' : null);
    const offload = this.useRedis && this.codecWorkers.shouldEncode(value, codec);
    const result = this._setInternal(key, value, ttl, {
      ...options,
      waitL2: options.waitL2 ?? this._requiresL2Ack(options),
      deferL2: offload,
    });
    let l2Promise = result.l2Promise;
    if (offload) {
      l2Promise = this._writeL2ValueAsync(key, result.rawValue, result.freshUntil, result.staleUntil, {
        ...options,
        codec,
        sequence: result.sequence,
        waitL2: options.waitL2 ?? this._requiresL2Ack(options),
      });
    }
    if (l2Promise) await l2Promise;
    else if (this._requiresL2(options) && !this.useRedis) throw new CacheL2UnavailableError('This cache operation requires Redis L2.', { operation: 'set' });
    return true;
  }

  _requiresL2Ack(options = {}) {
    const consistency = options.consistency || this.options.consistency;
    return consistency === 'write-through' || consistency === 'l2-required' || this.options.l2.writeMode === 'write-through';
  }

  _requiresL2(options = {}) {
    const consistency = options.consistency || this.options.consistency;
    return consistency === 'l2-required' || consistency === 'atomic-per-key';
  }

  _setInternal(key, value, ttl, options = {}) {
    this._assertOpen('set');
    this._validateKey(key);
    if (value === undefined && options.cacheUndefined !== true) {
      if (!this.compatibility.undefinedMeansDelete) throw new CacheSerializationError('Undefined cache values require cacheUndefined=true in strict mode.', { code: 'CACHE_UNDEFINED_VALUE' });
      this.del(key, options);
      return { admitted: false, l2Promise: null };
    }

    const actualValue = value === undefined ? INTERNAL_UNDEFINED : value;
    const rawValue = prepareForCacheSet(actualValue, this.options);
    if (this.options.maxValueBytes > 0) {
      const bytes = byteLengthMaybe(rawValue);
      if (bytes > this.options.maxValueBytes) throw new CacheValueTooLargeError(bytes, this.options.maxValueBytes, { operation: 'set' });
    }

    const appliedTTL = parseDurationSeconds(ttl !== undefined ? ttl : this.options.stdTTL, this.options.stdTTL);
    const ttlMs = appliedTTL > 0 ? applyTtlJitterMs(appliedTTL * 1000, options.jitter ?? this.options.ttlJitter, this.random) : 0;
    const now = this._now();
    const freshUntil = ttlMs > 0 ? now + ttlMs : 0;
    const swr = options.swr ?? this.options.swr;
    const staleSeconds = parseDurationSeconds(swr?.staleFor, 0);
    const staleUntil = freshUntil > 0 && staleSeconds > 0 ? freshUntil + staleSeconds * 1000 : freshUntil;
    const encoded = this.options.useBuffer;
    const packed = encoded ? this._packLegacy(rawValue) : rawValue;
    const record = { value: packed, encoded, expiry: freshUntil, staleUntil, writtenAt: now, negative: options.negative === true };
    const admission = this.store.set(key, record);

    if (admission.evictedKeys?.length) {
      this.stats.evictions += admission.evictedKeys.length;
      for (const evictedKey of admission.evictedKeys) {
        this._unschedule(evictedKey);
        this.emit('evicted', evictedKey);
        this._hook('onEvict', evictedKey);
      }
    }
    if (admission.admitted) {
      const finalExpiry = staleUntil || freshUntil;
      if (finalExpiry > 0) this._schedule(key, finalExpiry);
      else this._unschedule(key);
    } else {
      this.stats.admissionRejections++;
      this._unschedule(key);
      this._hook('onAdmissionRejected', key, admission);
    }

    const sequence = ++this._mutationSequence;
    const writeL2 = options.l2 !== false && this.useRedis && options.deferL2 !== true;
    let l2Promise = null;
    if (writeL2) l2Promise = this._writeL2Value(key, rawValue, freshUntil, staleUntil, { ...options, sequence });
    else if (this._requiresL2(options)) throw new CacheL2UnavailableError('This cache operation requires Redis L2.', { operation: 'set' });

    this.stats.sets++;
    this.flightRecorder?.record('set', { store: this.options.storeName, key });
    if (options.emit !== false) {
      this.emit('set', key, value);
      this._hook('onSet', key, value);
    }
    this._armExpiryTimer(true);
    if (this.memoryPressure.enabled && ++this._pressureWriteCounter >= this.options.memoryPressure.sampleEveryWrites) {
      this._pressureWriteCounter = 0;
      this._sampleMemoryPressure();
    }
    return { admitted: admission.admitted, admission, l2Promise, sequence, rawValue, freshUntil, staleUntil };
  }

  _writeL2Value(key, value, freshUntil, staleUntil, options = {}) {
    const l2Key = this._l2Key(key);
    if (!l2Key || !this.l2Writer || this.options.l2.writeMode === 'disabled') return null;
    let envelope;
    try {
      const encoded = this.codecs.encode(value, { codec: options.codec });
      const maximum = this.options.serialization.maxPayloadBytes || this.options.maxValueBytes;
      if (maximum > 0 && encoded.payload.length > maximum) throw new CacheValueTooLargeError(encoded.payload.length, maximum, { stage: 'l2-encode' });
      envelope = CacheEnvelope.encode({
        payload: encoded.payload,
        codecId: encoded.codecId,
        codecVersion: encoded.codecVersion,
        writtenAt: this._now(),
        freshUntil,
        staleUntil,
        checksum: this.options.serialization.checksum,
      });
    } catch (error) {
      this.stats.serializationErrors++;
      this._hook('onSerializationError', error, key);
      const policy = this.options.serialization.onUnsupported;
      if (policy === 'throw' || this._requiresL2(options)) throw error;
      return null; // l1-only / skip
    }

    if (this.encryption.enabled) {
      return this.encryption
        .seal(envelope, { aad: this._encryptionAad(l2Key) })
        .then((protectedEnvelope) => this._queueL2Envelope(l2Key, protectedEnvelope, freshUntil, staleUntil, options));
    }
    return this._queueL2Envelope(l2Key, envelope, freshUntil, staleUntil, options);
  }

  _queueL2Envelope(l2Key, envelope, freshUntil, staleUntil, options = {}) {
    const args = ['SET', l2Key, envelope];
    const finalExpiry = staleUntil || freshUntil;
    if (finalExpiry > 0) {
      const remaining = finalExpiry - this._now();
      if (remaining <= 0) return null;
      args.push('PX', Math.max(1, Math.trunc(remaining)));
    }
    const wait = options.waitL2 === true || this._requiresL2Ack(options);
    const result = this.l2Writer.enqueue(args, { wait, key: commandKey(args), kind: 'SET', epoch: options.sequence });
    return result && typeof result.then === 'function' ? result : null;
  }

  async _writeL2ValueAsync(key, value, freshUntil, staleUntil, options = {}) {
    const l2Key = this._l2Key(key);
    if (!l2Key || !this.l2Writer || this.options.l2.writeMode === 'disabled') return null;
    let encoded;
    try {
      encoded = await this.codecWorkers.encode(value, options.codec || 'json');
      const maximum = this.options.serialization.maxPayloadBytes || this.options.maxValueBytes;
      if (maximum > 0 && encoded.payload.length > maximum) throw new CacheValueTooLargeError(encoded.payload.length, maximum, { stage: 'l2-encode-worker' });
    } catch (error) {
      this.stats.serializationErrors++;
      this._hook('onSerializationError', error, key);
      const policy = this.options.serialization.onUnsupported;
      if (policy === 'throw' || this._requiresL2(options)) throw error;
      return null;
    }
    const envelope = CacheEnvelope.encode({
      payload: encoded.payload,
      codecId: encoded.codecId,
      codecVersion: encoded.codecVersion,
      writtenAt: this._now(),
      freshUntil,
      staleUntil,
      checksum: this.options.serialization.checksum,
    });
    const protectedEnvelope = this.encryption.enabled
      ? await this.encryption.seal(envelope, { aad: this._encryptionAad(l2Key) })
      : envelope;
    return this._queueL2Envelope(l2Key, protectedEnvelope, freshUntil, staleUntil, options);
  }

  // -------------------------------------------------------------------------
  // Reads and metadata
  // -------------------------------------------------------------------------

  get(key, options = null) {
    // Keep the compatibility L1 read path allocation-free. Rich metadata is
    // intentionally isolated behind getWithMeta()/getAsyncWithMeta(). This is
    // the dominant cache hot path and must remain comparable to the original
    // RawNode cache implementation even as enterprise features are added.
    this._assertOpen('get');
    const quiet = options?.quiet === true;
    const allowStale = options?.allowStale === true;
    const record = options?.touch === false ? this.store.peek(key) : this.store.get(key);

    if (record === undefined) {
      if (!quiet) this.stats.misses++;
      return undefined;
    }

    const expiry = record.expiry || 0;
    if (expiry > 0) {
      const now = this._now();
      if (now > expiry) {
        const staleUntil = record.staleUntil || expiry;
        if (staleUntil > 0 && now <= staleUntil) {
          if (!allowStale) {
            if (!quiet) this.stats.misses++;
            return undefined;
          }
          if (!quiet) this.stats.staleHits++;
          return this._presentValue(prepareForCacheGet(this._recordValue(record), this.options));
        }

        this._deleteInternal(key, 'expired', { l2: false });
        if (!quiet) this.stats.misses++;
        return undefined;
      }
    }

    if (!quiet) this.stats.hits++;
    return this._presentValue(prepareForCacheGet(this._recordValue(record), this.options));
  }

  getWithMeta(key, options = {}) { return this._getL1Meta(key, options); }
  getEntry(key, options = {}) { return this.getWithMeta(key, options); }

  _getL1Meta(key, options = {}) {
    this._assertOpen('get');
    const quiet = options.quiet === true;
    const allowStale = options.allowStale === true;
    const rec = options.touch === false ? this.store.peek(key) : this.store.get(key);
    if (!rec) {
      if (!quiet) this.stats.misses++;
      return { hit: false, value: undefined, source: 'l1', stale: false, negative: false };
    }
    const now = this._now();
    const freshUntil = rec.expiry || 0;
    const staleUntil = rec.staleUntil || freshUntil;
    const stale = freshUntil > 0 && now > freshUntil;
    if (stale) {
      if (staleUntil > 0 && now <= staleUntil) {
        if (!allowStale) {
          if (!quiet) this.stats.misses++;
          return { hit: false, value: undefined, source: 'l1', stale: true, available: true, ageMs: now - (rec.writtenAt || now), freshUntil, staleUntil };
        }
        if (!quiet) this.stats.staleHits++;
        const value = this._presentValue(prepareForCacheGet(this._recordValue(rec), this.options));
        return { hit: true, value, source: 'l1', stale: true, negative: rec.negative === true, ageMs: now - (rec.writtenAt || now), freshUntil, staleUntil, ttlMs: 0, staleTtlMs: Math.max(0, staleUntil - now) };
      }
      this._deleteInternal(key, 'expired', { l2: false });
      if (!quiet) this.stats.misses++;
      return { hit: false, value: undefined, source: 'l1', stale: false, expired: true };
    }
    if (!quiet) this.stats.hits++;
    const value = this._presentValue(prepareForCacheGet(this._recordValue(rec), this.options));
    return {
      hit: true,
      value,
      source: 'l1',
      stale: false,
      negative: rec.negative === true,
      ageMs: now - (rec.writtenAt || now),
      freshUntil,
      staleUntil,
      ttlMs: freshUntil > 0 ? Math.max(0, freshUntil - now) : -1,
      staleTtlMs: staleUntil > 0 ? Math.max(0, staleUntil - now) : -1,
    };
  }

  _recordValue(record) { return record.encoded ? this._unpackLegacy(record.value, true) : record.value; }
  _presentValue(value) { return isInternalUndefined(value) ? undefined : value; }

  async getAsync(key, options = null) {
    const started = performance.now();
    const l1 = this._getL1Meta(key, options || {});
    if (l1.hit) { this.metricsCollector.observe('get', performance.now() - started); return l1.value; }
    const l2 = await this._readL2Meta(key, options || {});
    this.metricsCollector.observe('get', performance.now() - started);
    return l2.hit ? l2.value : undefined;
  }

  async getAsyncWithMeta(key, options = {}) {
    const l1 = this._getL1Meta(key, options);
    if (l1.hit) return l1;
    return this._readL2Meta(key, options);
  }

  async _readL2Meta(key, options = {}) {
    if (!this.useRedis || !this.redis) return { hit: false, source: 'l2', value: undefined };
    const l2Key = this._l2Key(key);
    if (!l2Key) return { hit: false, source: 'l2', value: undefined };
    try {
      const raw = await this.redis.sendCommand(['GET', l2Key]);
      return await this._hydrateFromL2Payload(key, raw, options);
    } catch (error) {
      this.stats.l2Errors = (this.stats.l2Errors || 0) + 1;
      this._hook('onL2Error', error);
      if (this._requiresL2(options)) throw new CacheL2UnavailableError('Redis L2 read failed.', { cause: error, operation: 'get' });
      return { hit: false, source: 'l2', value: undefined, error };
    }
  }

  async _hydrateFromL2Payload(key, raw, options = {}) {
    if (raw == null) { this.stats.l2Misses++; return { hit: false, source: 'l2', value: undefined }; }
    const l2Key = this._l2Key(key);
    let bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    const now = this._now();
    let envelope;
    let value;
    let legacy = false;
    let encryptionRepair = false;
    try {
      const opened = await this.encryption.open(bytes, { aad: this._encryptionAad(l2Key) });
      bytes = opened.payload;
      encryptionRepair = opened.rotationNeeded === true
        || (opened.encrypted === false && this.encryption.enabled && this.encryption.readRepair);
      envelope = CacheEnvelope.decode(bytes, { verifyChecksum: true });
      if (envelope) {
        legacy = envelope.legacy;
        value = legacy
          ? this._unpackLegacy(envelope.payload, true)
          : (this.codecWorkers.shouldDecode(envelope.codecId, envelope.payload.length)
              ? await this.codecWorkers.decode(envelope.codecId, envelope.payload, { version: envelope.codecVersion })
              : this.codecs.decode(envelope.codecId, envelope.payload, { version: envelope.codecVersion }));
      } else {
        // Pre-envelope and current-v1 direct marker compatibility.
        legacy = true;
        envelope = { freshUntil: 0, staleUntil: 0, writtenAt: 0, payload: bytes, legacy: true };
        value = this._unpackLegacy(bytes, true);
      }
    } catch (error) {
      this.stats.corruptEntries++;
      this._hook('onCorruptEntry', error, key);
      const unreadable = error?.code === 'CACHE_ENCRYPTION_KEY_UNAVAILABLE'
        || error?.code === 'CACHE_ENCRYPTION_DISABLED';
      const deleteEntry = unreadable
        ? this.encryption.deleteUnreadable === true
        : this.encryption.deleteCorrupt !== false;
      if (l2Key && deleteEntry) this._enqueueL2Command(['DEL', l2Key], { kind: 'DEL', priority: 10 });
      return { hit: false, source: 'l2', value: undefined, corrupt: true, error };
    }

    const freshUntil = envelope.freshUntil || envelope.expiryMs || 0;
    const staleUntil = envelope.staleUntil || freshUntil;
    const finalExpiry = staleUntil || freshUntil;
    if (finalExpiry > 0 && now > finalExpiry) {
      const l2Key = this._l2Key(key);
      if (l2Key) this._enqueueL2Command(['DEL', l2Key], { kind: 'DEL', priority: 10 });
      this.stats.l2Misses++;
      return { hit: false, source: 'l2', value: undefined, expired: true };
    }

    const stale = freshUntil > 0 && now > freshUntil;
    this._hydrateL1Absolute(key, value, freshUntil, staleUntil, envelope.writtenAt || now, options);
    this.stats.l2Hits++;

    const serializationRepair = legacy && this.options.serialization.readRepair;
    if ((serializationRepair || encryptionRepair) && options.readRepair !== false) {
      const repair = this._writeL2Value(key, value, freshUntil, staleUntil, { l2: true });
      this._trackBackground(repair, 'l2:read-repair');
      this.stats.l2ReadRepairs++;
      if (encryptionRepair) this.stats.l2EncryptionRepairs++;
    }

    if (stale && options.allowStale !== true) {
      return { hit: false, source: 'l2', value: undefined, stale: true, available: true, freshUntil, staleUntil, legacy };
    }
    if (stale) this.stats.staleHits++;
    return {
      hit: true,
      source: 'l2',
      value: this._presentValue(prepareForCacheGet(value, this.options)),
      stale,
      negative: options.negative === true,
      freshUntil,
      staleUntil,
      ttlMs: freshUntil > 0 ? Math.max(0, freshUntil - now) : -1,
      staleTtlMs: staleUntil > 0 ? Math.max(0, staleUntil - now) : -1,
      legacy,
      codecId: envelope.codecId || 0,
    };
  }

  _hydrateL1Absolute(key, value, freshUntil, staleUntil, writtenAt, options = {}) {
    const encoded = this.options.useBuffer;
    const record = {
      value: encoded ? this._packLegacy(value) : value,
      encoded,
      expiry: freshUntil,
      staleUntil: staleUntil || freshUntil,
      writtenAt,
      negative: options.negative === true,
    };
    const admission = this.store.set(key, record);
    for (const evictedKey of admission.evictedKeys || []) this._unschedule(evictedKey);
    if (admission.admitted) {
      const finalExpiry = record.staleUntil || record.expiry;
      if (finalExpiry > 0) this._schedule(key, finalExpiry);
      else this._unschedule(key);
      this._armExpiryTimer(true);
    }
  }

  async many(keys, options = null) {
    this.stats.bulkGets++;
    const list = Array.from(keys || []);
    const output = Object.create(null);
    const misses = [];
    for (const key of list) {
      const meta = this._getL1Meta(key, options || {});
      if (meta.hit) output[String(key)] = meta.value;
      else misses.push(key);
    }
    if (!misses.length || !this.useRedis) {
      for (const key of misses) output[String(key)] = undefined;
      return output;
    }
    const l2Keys = misses.map((key) => this._l2Key(key));
    if (l2Keys.some((key) => key == null)) {
      for (const key of misses) output[String(key)] = undefined;
      return output;
    }
    try {
      const raws = await this.redis.sendCommand(['MGET', ...l2Keys]);
      const values = Array.isArray(raws) ? raws : [];
      for (let index = 0; index < misses.length; index++) {
        const meta = await this._hydrateFromL2Payload(misses[index], values[index], options || {});
        output[String(misses[index])] = meta.hit ? meta.value : undefined;
      }
    } catch (error) {
      this.stats.l2Errors = (this.stats.l2Errors || 0) + 1;
      this._hook('onL2Error', error);
      for (const key of misses) output[String(key)] = undefined;
    }
    return output;
  }

  putMany(entries, ttl, options = null) {
    this.stats.bulkSets++;
    if (!entries) return 0;
    const iterable = entries instanceof Map ? entries.entries() : Array.isArray(entries) ? entries : Object.entries(entries);
    let count = 0;
    for (const [key, value] of iterable) { this.set(key, value, ttl, options); count++; }
    return count;
  }

  async putManyAsync(entries, ttl, options = {}) {
    if (!entries) return 0;
    const iterable = entries instanceof Map ? entries.entries() : Array.isArray(entries) ? entries : Object.entries(entries);
    let count = 0;
    for (const [key, value] of iterable) { await this.setAsync(key, value, ttl, options); count++; }
    this.stats.bulkSets++;
    return count;
  }

  delMany(keys, options = null) {
    let count = 0;
    for (const key of Array.from(keys || [])) if (this.del(key, options)) count++;
    return count;
  }

  // -------------------------------------------------------------------------
  // Fetching, SWR and single-flight
  // -------------------------------------------------------------------------

  async getOrFetch(key, fetcher, ttl, options = null) {
    if (typeof fetcher !== 'function') throw new TypeError('RawNodeCache.getOrFetch() requires a fetcher function.');
    const opts = options || {};
    const fresh = this._getL1Meta(key, { quiet: false });
    if (fresh.hit) return fresh.value;

    let stale = this._getL1Meta(key, { allowStale: true, quiet: true });
    if (!stale.hit && this.useRedis) {
      const l2 = await this._readL2Meta(key, { ...opts, allowStale: true });
      if (l2.hit && !l2.stale) return l2.value;
      if (l2.hit && l2.stale) stale = l2;
    }

    const swrEnabled = opts.staleWhileRevalidate === true || !!opts.swr || !!this.options.swr;
    if (stale.hit && stale.stale && swrEnabled) {
      this.stats.staleHits++;
      this._hook('onHitStale', key);
      if (!this.inflight.has(key)) {
        this.stats.revalidations++;
        this._hook('onRevalidate', key);
        this._runProducer(key, fetcher, ttl, { ...opts, background: true, stale }).catch(() => {});
      }
      return stale.value;
    }

    try {
      return await this._runProducer(key, fetcher, ttl, { ...opts, stale });
    } catch (error) {
      if (stale.hit && opts.staleIfError) {
        this.stats.staleIfErrorHits++;
        this._hook('onStaleIfError', key, error);
        return stale.value;
      }
      throw error;
    }
  }

  _runProducer(key, fetcher, ttl, options) {
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const promise = this.inflight.run(key, async ({ signal, entry }) => {
      const value = await fetcher({ signal, key, cache: this });
      if (entry.invalidated || signal.aborted) throw new CacheOperationAbortedError(`Cache producer for [${String(key)}] was invalidated before commit.`, { code: 'CACHE_PRODUCER_INVALIDATED' });
      if (value === undefined && options.cacheUndefined !== true) return undefined;
      await this.setAsync(key, value, ttl, {
        ...options,
        cacheUndefined: options.cacheUndefined === true,
        swr: options.swr,
        jitter: options.jitter,
        signal,
      });
      return value;
    }, {
      signal: options.signal,
      timeoutMs: options.timeoutMs,
      background: options.background === true,
    });
    this.pending.set(key, promise);
    promise.then(() => this.pending.delete(key), () => this.pending.delete(key));
    return promise;
  }

  // -------------------------------------------------------------------------
  // Delete, clear, TTL and atomic helpers
  // -------------------------------------------------------------------------

  del(key, options = null) {
    this._assertOpen('del');
    const opts = options || {};
    this.stats.dels++;
    this.flightRecorder?.record('delete', { store: this.options.storeName, key });
    this.inflight.invalidate(key, opts.reason || 'deleted');
    const deleted = this._deleteInternal(key, 'del', opts);
    const sequence = ++this._mutationSequence;
    if (this.useRedis && opts.l2 !== false) {
      const l2Key = this._l2Key(key);
      if (l2Key) this._enqueueL2Command(['DEL', l2Key], { kind: 'DEL', priority: 10, epoch: sequence, wait: opts.waitL2 === true });
    }
    this._hook('onDel', key);
    return deleted;
  }

  clear(options = null) {
    this._assertOpen('clear');
    const opts = options || {};
    this.inflight.invalidateAll(opts.reason || 'cache cleared');
    this._mutationSequence++;
    this.l2Writer?.invalidateBefore?.(this.l2Writer.sequence, 'cache-clear-barrier');
    this.store.clear();
    this.ttlHeap.clear();
    this._ttlIndex.clear();
    this._ttlHeapKeys.clear();
    this.ttlWheel?.clear?.();
    if (this._expiryTimer) clearTimeout(this._expiryTimer);
    this._expiryTimer = null;
    this._expiryTimerDueAt = 0;
    this.stats.clears++;
    this.emit('clear', opts);
    this._hook('onClear', opts);
    return true;
  }

  flush(options = null) { return this.clear(options); }

  pull(key, fallback = undefined) {
    const meta = this._getL1Meta(key, {});
    if (!meta.hit) return fallback;
    this.del(key);
    return meta.value;
  }

  touch(key, ttl, options = {}) {
    const record = this.store.peek(key);
    if (!record) return false;
    const appliedTTL = parseDurationSeconds(ttl !== undefined ? ttl : this.options.stdTTL, this.options.stdTTL);
    if (appliedTTL <= 0) return this.persist(key, options);
    const ttlMs = applyTtlJitterMs(appliedTTL * 1000, options.jitter ?? this.options.ttlJitter, this.random);
    const freshUntil = this._now() + ttlMs;
    const staleSeconds = parseDurationSeconds((options.swr ?? this.options.swr)?.staleFor, 0);
    const staleUntil = staleSeconds > 0 ? freshUntil + staleSeconds * 1000 : freshUntil;
    record.expiry = freshUntil;
    record.staleUntil = staleUntil;
    this._schedule(key, staleUntil);
    this._armExpiryTimer(true);
    this.stats.touches++;
    if (this.useRedis && options.l2 !== false) {
      const value = this._recordValue(record);
      const promise = this._writeL2Value(key, value, freshUntil, staleUntil, options);
      promise?.catch?.((error) => this._recordError(error, 'l2:touch'));
    }
    return true;
  }

  ttlOf(key) {
    const record = this.store.peek(key);
    if (!record) return -2;
    if (!record.expiry) return -1;
    const remaining = record.expiry - this._now();
    return remaining <= 0 ? 0 : Math.ceil(remaining / 1000);
  }

  ttlMs(key) {
    const record = this.store.peek(key);
    if (!record) return -2;
    if (!record.expiry) return -1;
    return Math.max(0, record.expiry - this._now());
  }

  persist(key, options = {}) {
    const record = this.store.peek(key);
    if (!record) return false;
    record.expiry = 0;
    record.staleUntil = 0;
    this._unschedule(key);
    if (this.useRedis && options.l2 !== false) {
      const promise = this._writeL2Value(key, this._recordValue(record), 0, 0, options);
      promise?.catch?.((error) => this._recordError(error, 'l2:persist'));
    }
    return true;
  }

  forever(key, value, options = null) { return this.set(key, value, 0, options); }

  async add(key, value, ttl, options = null) {
    const opts = options || {};
    if (this.has(key)) return false;
    if (this.useRedis) {
      const appliedTTL = parseDurationSeconds(ttl !== undefined ? ttl : this.options.stdTTL, this.options.stdTTL);
      const ttlMs = appliedTTL > 0 ? applyTtlJitterMs(appliedTTL * 1000, opts.jitter ?? this.options.ttlJitter, this.random) : 0;
      const now = this._now();
      const freshUntil = ttlMs > 0 ? now + ttlMs : 0;
      const staleSeconds = parseDurationSeconds((opts.swr ?? this.options.swr)?.staleFor, 0);
      const staleUntil = freshUntil > 0 && staleSeconds > 0 ? freshUntil + staleSeconds * 1000 : freshUntil;
      const l2Key = this._l2Key(key);
      if (l2Key) {
        const encoded = this.codecs.encode(value, { codec: opts.codec });
        const envelope = CacheEnvelope.encode({ payload: encoded.payload, codecId: encoded.codecId, codecVersion: encoded.codecVersion, writtenAt: now, freshUntil, staleUntil, checksum: this.options.serialization.checksum });
        const args = ['SET', l2Key, envelope, 'NX'];
        if (staleUntil > 0) args.push('PX', Math.max(1, staleUntil - now));
        try {
          const response = await this.redis.sendCommand(args);
          if (!(response === 'OK' || response === true)) return false;
          this._setInternal(key, value, ttl, { ...opts, l2: false });
          return true;
        } catch (error) {
          this.stats.l2Errors = (this.stats.l2Errors || 0) + 1;
          this._hook('onL2Error', error);
          if (this._requiresL2(opts)) throw error;
        }
      }
    }
    if (this.has(key)) return false;
    this.set(key, value, ttl, opts);
    return true;
  }

  increment(key, amount = 1, ttl, options = {}) {
    const current = this.get(key, { quiet: true });
    const next = (Number(current || 0) || 0) + Number(amount || 0);
    this.set(key, next, ttl, options);
    this.stats.increments++;
    return next;
  }

  decrement(key, amount = 1, ttl, options = {}) { return this.increment(key, -Math.abs(Number(amount || 1)), ttl, options); }

  async incrementAsync(key, amount = 1, ttl, options = {}) {
    if (!this.useRedis || options.atomic === false) return this.increment(key, amount, ttl, options);
    const l2Key = this._l2Key(key);
    if (!l2Key) return this.increment(key, amount, ttl, options);
    const ttlSeconds = parseDurationSeconds(ttl !== undefined ? ttl : this.options.stdTTL, this.options.stdTTL);
    const ttlMs = ttlSeconds > 0 ? ttlSeconds * 1000 : 0;
    const script = "local value = redis.call('INCRBY', KEYS[1], ARGV[1]); if tonumber(ARGV[2]) > 0 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end; return value";
    try {
      const result = await this.redis.sendCommand(['EVAL', script, 1, l2Key, Math.trunc(Number(amount || 0)), ttlMs]);
      const value = Number(result);
      this._setInternal(key, value, ttlSeconds, { ...options, l2: false, emit: options.emit });
      this.stats.increments++;
      this.stats.atomicIncrements++;
      return value;
    } catch (error) {
      this.stats.l2Errors = (this.stats.l2Errors || 0) + 1;
      this._hook('onL2Error', error);
      if (this._requiresL2(options) || options.atomic === true) throw error;
      return this.increment(key, amount, ttl, options);
    }
  }

  async decrementAsync(key, amount = 1, ttl, options = {}) { return this.incrementAsync(key, -Math.abs(Number(amount || 1)), ttl, options); }

  compareAndSet(key, expected, value, ttl, options = {}) {
    const current = this.get(key, { quiet: true });
    if (!Object.is(current, expected)) return false;
    this.set(key, value, ttl, options);
    return true;
  }

  setIfAbsent(key, value, ttl, options = {}) { return this.add(key, value, ttl, options); }

  swap(key, value, ttl, options = {}) {
    const previous = this.get(key, { quiet: true });
    this.set(key, value, ttl, options);
    return previous;
  }

  has(key) {
    const record = this.store.peek(key);
    if (!record) return false;
    const now = this._now();
    if (record.expiry > 0 && now > record.expiry) {
      const staleUntil = record.staleUntil || record.expiry;
      if (staleUntil > now) return false;
      this._deleteInternal(key, 'expired', { l2: false });
      return false;
    }
    return true;
  }

  keys() { return this.store.keys(); }

  // -------------------------------------------------------------------------
  // TTL scheduling
  // -------------------------------------------------------------------------

  _deleteInternal(key, reason = 'delete', options = {}) {
    const deleted = this.store.delete(key);
    this._unschedule(key);
    if (!deleted) return false;
    if (reason === 'expired') {
      this.stats.expirations++;
      this.emit('expired', key);
      this._hook('onExpire', key);
    } else if (reason === 'evicted') {
      this.stats.evictions++;
      this.emit('evicted', key);
      this._hook('onEvict', key);
    } else if (options.emit !== false) this.emit('del', key);
    return true;
  }

  _expireFromWheel(key, expectedExpiryMs) {
    if (this._ttlIndex.get(key) !== expectedExpiryMs) return;
    const record = this.store.peek(key);
    if (!record) { this._unschedule(key); return; }
    const finalExpiry = record.staleUntil || record.expiry || 0;
    if (finalExpiry > 0 && finalExpiry <= this._now()) this._deleteInternal(key, 'expired', { l2: false });
  }

  _schedule(key, expiryMs) {
    if (!expiryMs || expiryMs <= 0) return;
    this._ttlIndex.set(key, expiryMs);
    if (this._compaction) this._compaction.dirty.add(key);
    if (this.ttlWheel && this.ttlWheel.schedule(key, expiryMs)) {
      this._ttlHeapKeys.delete(key);
      return;
    }
    this._scheduleHeapOnly(key, expiryMs);
    this._maybeCompact();
  }

  _scheduleHeapOnly(key, expiryMs) {
    if (this._ttlIndex.get(key) !== expiryMs) return;
    this._ttlHeapKeys.add(key);
    this.ttlHeap.push({ key, expiry: expiryMs });
    this._armExpiryTimer(true);
  }

  _unschedule(key) {
    this._ttlIndex.delete(key);
    this._ttlHeapKeys.delete(key);
    this.ttlWheel?.unschedule(key);
    if (this._compaction) this._compaction.dirty.add(key);
  }

  _maybeCompact(force = false) {
    if (this._compaction) return;
    const live = this._ttlHeapKeys.size;
    const heapSize = this.ttlHeap.size();
    if (!force && (heapSize < 256 || heapSize <= live * this.options.ttlCompactFactor)) return;
    this._compaction = {
      iterator: this._ttlHeapKeys.values(),
      dirty: new Set(),
      nextHeap: new MinHeap(),
      phase: 'live',
      startedAt: performance.now(),
      processed: 0,
    };
    this._scheduleCompactionSlice();
  }

  _scheduleCompactionSlice() {
    if (!this._compaction || this._compactionImmediate) return;
    this._compactionImmediate = setImmediate(() => {
      this._compactionImmediate = null;
      this._runCompactionSlice();
    });
    if (this._autoUnref) this._compactionImmediate.unref?.();
  }

  _runCompactionSlice() {
    const state = this._compaction;
    if (!state) return;
    const deadline = performance.now() + this.options.ttlBudgetMs;
    let work = 0;
    while (work < this.options.ttlMaxPerTick && performance.now() < deadline) {
      const step = state.iterator.next();
      if (step.done) {
        if (state.phase === 'live' && state.dirty.size) {
          state.phase = 'dirty';
          state.iterator = state.dirty.values();
          state.dirty = new Set();
          continue;
        }
        if (state.phase === 'dirty' && state.dirty.size) {
          state.iterator = state.dirty.values();
          state.dirty = new Set();
          continue;
        }
        this.ttlHeap = state.nextHeap;
        this._compaction = null;
        this.stats.compactions++;
        this.stats.compactionMs += performance.now() - state.startedAt;
        this._armExpiryTimer(true);
        return;
      }
      const key = step.value;
      const expiry = this._ttlIndex.get(key);
      if (expiry && this._ttlHeapKeys.has(key)) state.nextHeap.push({ key, expiry });
      state.processed++;
      work++;
    }
    this.stats.compactionYields++;
    this._scheduleCompactionSlice();
  }

  _sampleMemoryPressure(options = {}) {
    if (!this.memoryPressure.enabled) return Promise.resolve({ pressured: false, evicted: 0, disabled: true });
    const work = this.memoryPressure.sample(this.store, {
      ...options,
      onEvict: (key) => {
        this._unschedule(key);
        this.stats.evictions++;
        this.stats.memoryPressureEvictions++;
        this.emit('evicted', key);
        this._hook('onEvict', key);
      },
    });
    work.then((result) => { if (result.pressured) this.stats.memoryPressureEvents++; }).catch((error) => this._recordError(error, 'memory-pressure'));
    return work;
  }

  trimMemory(options = {}) { return this._sampleMemoryPressure({ ...options, force: true }); }

  /**
   * Cooperatively trim the process-local L1 store without deleting Redis/L2.
   * This is an explicit operational primitive and remains bounded by both a
   * time budget and a maximum number of evictions per scheduler slice.
   */
  async prune(options = {}) {
    this._assertOpen('prune');
    const startedAt = performance.now();
    const beforeItems = this.store.map?.size || 0;
    const beforeBytes = Number.isFinite(this.store.currentSize) ? this.store.currentSize : 0;
    const ratioInput = Number(options.targetRatio ?? options.ratio ?? 0.75);
    const ratio = Number.isFinite(ratioInput) ? Math.max(0, Math.min(1, ratioInput)) : 0.75;
    const requestedItems = Number(options.targetItems);
    const requestedBytes = Number(options.targetBytes);
    const targetItems = Number.isFinite(requestedItems) && requestedItems >= 0
      ? Math.min(beforeItems, Math.trunc(requestedItems))
      : Math.floor(beforeItems * ratio);
    const targetBytes = Number.isFinite(requestedBytes) && requestedBytes >= 0
      ? Math.min(beforeBytes, Math.trunc(requestedBytes))
      : Math.floor(beforeBytes * ratio);
    const budgetMs = Math.max(1, Number(options.budgetMs) || this.options.memoryPressure?.budgetMs || this.options.ttlBudgetMs || 4);
    const maxPerSlice = Math.max(1, Math.trunc(Number(options.maxPerSlice) || this.options.memoryPressure?.maxPerSlice || 256));
    let evicted = 0;
    let yields = 0;

    while ((this.store.map?.size || 0) > targetItems || (Number.isFinite(this.store.currentSize) && this.store.currentSize > targetBytes)) {
      const sliceStartedAt = performance.now();
      let slice = 0;
      while (((this.store.map?.size || 0) > targetItems || (Number.isFinite(this.store.currentSize) && this.store.currentSize > targetBytes))
        && slice < maxPerSlice
        && performance.now() - sliceStartedAt < budgetMs) {
        const result = this.store.evictOne?.();
        if (!result) break;
        this._unschedule(result.key);
        this.stats.evictions++;
        evicted++;
        slice++;
        this.emit('evicted', result.key);
        this._hook('onEvict', result.key, result.record, 'prune');
      }
      if ((this.store.map?.size || 0) <= targetItems && (!Number.isFinite(this.store.currentSize) || this.store.currentSize <= targetBytes)) break;
      if (slice === 0) break;
      yields++;
      await new Promise((resolve) => setImmediate(resolve));
    }

    const result = {
      evicted,
      yields,
      durationMs: performance.now() - startedAt,
      before: { items: beforeItems, bytes: beforeBytes },
      after: { items: this.store.map?.size || 0, bytes: Number.isFinite(this.store.currentSize) ? this.store.currentSize : 0 },
      target: { items: targetItems, bytes: targetBytes },
      l2Preserved: true,
    };
    this.flightRecorder?.record('memory:prune', { store: this.options.storeName, value: evicted, durationMs: result.durationMs });
    this._hook('onPrune', result);
    return result;
  }

  _startHousekeeping() {
    this._housekeepingInterval = setInterval(() => {
      this._checkExpiryBudgeted();
      this._maybeCompact(false);
      if (this.store.policyName === 'lfu' && this.options.lfu?.ageOnHousekeeping) this.store.age();
      if (this.memoryPressure.enabled) this._sampleMemoryPressure();
    }, this.options.checkperiod * 1000);
    if (this._autoUnref) this._housekeepingInterval.unref?.();
  }

  _pruneHeapTop() {
    let node = this.ttlHeap.peek();
    while (node && (this._ttlIndex.get(node.key) !== node.expiry || !this._ttlHeapKeys.has(node.key))) {
      this.ttlHeap.pop();
      node = this.ttlHeap.peek();
    }
    return node;
  }

  _armExpiryTimer(force = false) {
    const next = this._pruneHeapTop();
    if (!next) return;
    const dueAt = next.expiry;
    if (this._expiryTimer) {
      if (!force && this._expiryTimerDueAt && this._expiryTimerDueAt <= dueAt) return;
      clearTimeout(this._expiryTimer);
      this._expiryTimer = null;
      this._expiryTimerDueAt = 0;
    }
    this._expiryTimerDueAt = dueAt;
    this._expiryTimer = setTimeout(this._expiryTimerCb, Math.max(0, dueAt - this._now()));
    if (this._autoUnref) this._expiryTimer.unref?.();
  }

  _scheduleImmediateSweep() {
    if (this._sweepScheduled) return;
    this._sweepScheduled = true;
    this._sweepImmediate = setImmediate(this._sweepImmediateCb);
    if (this._autoUnref) this._sweepImmediate.unref?.();
  }

  _checkExpiryBudgeted() {
    const deadline = performance.now() + this.options.ttlBudgetMs;
    let processed = 0;
    let node = this._pruneHeapTop();
    while (node && node.expiry <= this._now()) {
      this.ttlHeap.pop();
      if (this._ttlIndex.get(node.key) !== node.expiry || !this._ttlHeapKeys.has(node.key)) { node = this._pruneHeapTop(); continue; }
      const record = this.store.peek(node.key);
      if (record) {
        const finalExpiry = record.staleUntil || record.expiry || 0;
        if (finalExpiry > 0 && finalExpiry <= this._now()) this._deleteInternal(node.key, 'expired', { l2: false });
      } else this._unschedule(node.key);
      processed++;
      if (processed >= this.options.ttlMaxPerTick || performance.now() >= deadline) break;
      node = this._pruneHeapTop();
    }
    const next = this._pruneHeapTop();
    if (next && next.expiry <= this._now()) this._scheduleImmediateSweep();
  }

  // -------------------------------------------------------------------------
  // L2 queue compatibility helpers
  // -------------------------------------------------------------------------

  _enqueueL2Command(args, options = {}) {
    if (!this.useRedis || !this.l2Writer || this.options.l2.writeMode === 'disabled') return false;
    return this.l2Writer.enqueue(args, { key: options.key || commandKey(args), kind: options.kind, priority: options.priority, wait: options.wait, epoch: options.epoch });
  }

  _scheduleL2Flush() { this.l2Writer?.schedule?.(); }
  _flushL2Queue(drainAll = false) { return this.l2Writer?.flush?.({ drainAll }) || Promise.resolve(); }
  _writeL2(l2Key, payloadBuffer, expiryMs) {
    const envelope = CacheEnvelope.encodeLegacy(payloadBuffer, expiryMs);
    const args = ['SET', l2Key, envelope];
    if (expiryMs > 0) {
      const ttlMs = expiryMs - this._now();
      if (ttlMs <= 0) return null;
      args.push('PX', ttlMs);
    }
    return this._enqueueL2Command(args, { kind: 'SET' });
  }
  _packEnvelope(payloadBuffer, expiryMs) { return CacheEnvelope.encodeLegacy(payloadBuffer, expiryMs); }
  _unpackEnvelope(buffer) { return CacheEnvelope.decode(buffer); }
  _readL2(key, options = null) { return this._readL2Meta(key, options || {}).then((meta) => meta.hit ? meta.value : undefined); }

  // -------------------------------------------------------------------------
  // Legacy value markers
  // -------------------------------------------------------------------------

  _pack(value, forceBuffer = false) { return forceBuffer || this.options.useBuffer ? this._packLegacy(value) : value; }

  _packLegacy(value) {
    if (Buffer.isBuffer(value)) { const out = Buffer.allocUnsafe(1 + value.length); out[0] = M_BUF; value.copy(out, 1); return out; }
    if (value === null) return Buffer.from([M_NULL]);
    const type = typeof value;
    if (type === 'string') { const out = Buffer.allocUnsafe(1 + Buffer.byteLength(value)); out[0] = M_STR; out.write(value, 1, 'utf8'); return out; }
    if (type === 'number') { const out = Buffer.allocUnsafe(9); out[0] = M_NUM; out.writeDoubleBE(value, 1); return out; }
    if (type === 'boolean') return Buffer.from([M_BOOL, value ? 1 : 0]);
    if (type === 'bigint') { const text = value.toString(); const out = Buffer.allocUnsafe(1 + Buffer.byteLength(text)); out[0] = M_BIGINT; out.write(text, 1, 'utf8'); return out; }
    if (value instanceof Date) { const out = Buffer.allocUnsafe(9); out[0] = M_DATE; out.writeDoubleBE(value.getTime(), 1); return out; }
    try { const text = JSON.stringify(value); const out = Buffer.allocUnsafe(1 + Buffer.byteLength(text)); out[0] = M_JSON; out.write(text, 1, 'utf8'); return out; }
    catch (jsonError) {
      try { const payload = v8.serialize(value); const out = Buffer.allocUnsafe(1 + payload.length); out[0] = M_STRUCTURED; payload.copy(out, 1); return out; }
      catch (cause) {
        throw new CacheSerializationError('Cache value cannot be serialized by JSON or Node structured serialization.', { cause, details: { jsonError: jsonError.message } });
      }
    }
  }

  _unpack(value, encoded = this.options.useBuffer) { return this._unpackLegacy(value, encoded); }

  _unpackLegacy(value, encoded = true) {
    if (!encoded || !Buffer.isBuffer(value) || value.length === 0) return value;
    const marker = value[0];
    const data = value.subarray(1);
    if (marker === M_BUF) return Buffer.from(data);
    if (marker === M_JSON) { try { return JSON.parse(data.toString('utf8')); } catch { return value; } }
    if (marker === M_STR) return data.toString('utf8');
    if (marker === M_NUM) return data.length >= 8 ? data.readDoubleBE(0) : NaN;
    if (marker === M_BOOL) return data[0] === 1;
    if (marker === M_NULL) return null;
    if (marker === M_BIGINT) { try { return BigInt(data.toString('utf8')); } catch { return value; } }
    if (marker === M_DATE) return data.length >= 8 ? new Date(data.readDoubleBE(0)) : new Date(NaN);
    if (marker === M_STRUCTURED) { try { return v8.deserialize(data); } catch { return value; } }
    // Atomic counters intentionally live as plain integer strings in Redis.
    const text = value.toString('utf8');
    if (/^-?\d+(?:\.\d+)?$/.test(text)) return Number(text);
    return value;
  }

  // -------------------------------------------------------------------------
  // Diagnostics
  // -------------------------------------------------------------------------

  info(options = null) {
    const opts = options || {};
    const limit = typeof opts.limit === 'number' ? opts.limit : 10_000;
    const output = { ...this.getStats() };
    if (opts.keys === true || (opts.keys !== false && this.options.profile === 'compat')) {
      const keys = [];
      for (const key of this.store.keys()) { keys.push(opts.redactKeys ? '[redacted]' : key); if (keys.length >= limit) break; }
      output.keys = keys;
    }
    return output;
  }

  getStats() {
    const writer = this.l2Writer?.snapshot?.();
    const inflight = this.inflight.snapshot();
    return {
      ...this.stats,
      ...this.store.stats(),
      state: this.state,
      pendingFetches: this.inflight.size,
      pendingFetchWaiters: Array.from(this.inflight.entries.values()).reduce((sum, entry) => sum + entry.waiters, 0),
      l2WriteQueue: writer?.depth || 0,
      l2WriteQueueBytes: writer?.bytes || 0,
      l2OldestWriteAgeMs: writer?.oldestAgeMs || 0,
      ttlHeapSize: this.ttlHeap.size(),
      ttlIndexSize: this._ttlIndex.size,
      ttlWheelSize: this.ttlWheel?.size?.() || 0,
      l2CircuitOpen: writer?.circuit?.state === 'open',
      l2CircuitState: writer?.circuit?.state || 'disabled',
      inflight: inflight.stats,
      l2Writer: writer?.stats || null,
      codecWorkers: this.codecWorkers.snapshot(),
      encryption: this.encryption.snapshot(),
      backgroundTasks: this._backgroundTasks.size,
    };
  }

  metrics() { return this.metricsCollector.snapshot(this); }
  prometheus(prefix = 'rawnode_cache', labels = {}, options = {}) { return this.metricsCollector.prometheus(this, labels, prefix, options); }
  health(extra = null) { return CacheHealth.snapshot(this, extra ? { extra } : {}); }

  diagnostics() {
    return {
      health: this.health(),
      stats: this.getStats(),
      configuration: this.configuration.toJSON(),
      explanation: this.configuration.explain(),
      ttlWheel: this.ttlWheel?.stats?.() || null,
      l2Writer: this.l2Writer?.snapshot?.() || null,
      inflight: this.inflight.snapshot(),
      codecs: { names: this.codecs.names(), frozen: this.codecs.frozen },
      codecWorkers: this.codecWorkers.snapshot(),
      encryption: this.encryption.snapshot(),
      flightRecorder: this.flightRecorder?.snapshot?.() || [],
      memoryPressure: this.memoryPressure.snapshot(),
      background: { pending: this._backgroundTasks.size },
    };
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close(options) {
    if (this.state === 'closed') return this.health();
    this.state = 'closing';
    this.inflight.close('cache closed');
    this.pending.clear();
    if (this._expiryTimer) clearTimeout(this._expiryTimer);
    if (this._housekeepingInterval) clearInterval(this._housekeepingInterval);
    if (this._sweepImmediate) clearImmediate(this._sweepImmediate);
    if (this._compactionImmediate) clearImmediate(this._compactionImmediate);
    this._expiryTimer = null;
    this._housekeepingInterval = null;
    this._sweepImmediate = null;
    this._compactionImmediate = null;
    this.ttlWheel?.close?.();

    const closeTimeoutMs = parseDurationMs(options.timeoutMs ?? this.options.lifecycle.closeTimeoutMs, this.options.lifecycle.closeTimeoutMs, { numberUnit: 'ms' });
    try { await this.drainBackground({ timeoutMs: closeTimeoutMs }); }
    catch (error) { this._recordError(error, 'close:background'); }
    try { await this.l2Writer?.close?.({ timeoutMs: Math.min(closeTimeoutMs, this.options.l2.shutdownTimeoutMs) }); }
    catch (error) { this._recordError(error, 'close:l2'); }
    try { await this.codecWorkers.close(); }
    catch (error) { this._recordError(error, 'close:codec-workers'); }
    try { if (this.ownsEncryption || options.closeEncryption === true) this.encryption.close(); }
    catch (error) { this._recordError(error, 'close:encryption'); }

    this.store.clear();
    this.ttlHeap.clear();
    this._ttlIndex.clear();
    this._ttlHeapKeys.clear();
    this.flightRecorder?.clear?.();
    this.memoryPressure.close();
    if (this.useRedis && this.redis && this.ownsRedis && options.closeRedis !== false) {
      try { await this.redis.quit?.(); } catch (error) { this._recordError(error, 'close:redis'); }
    }
    this.state = 'closed';
    this.closedAt = this._now();
    this.emit('closed', this.health());
    return this.health();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default RawNodeCache;
