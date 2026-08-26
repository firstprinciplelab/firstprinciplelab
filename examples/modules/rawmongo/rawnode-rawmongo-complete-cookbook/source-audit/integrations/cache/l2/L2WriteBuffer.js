'use strict';

import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { CacheL2UnavailableError, CacheQueueOverflowError } from '../errors.js';

function commandBytes(args) {
  let total = 32;
  for (const value of args || []) {
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) total += value.byteLength;
    else total += Buffer.byteLength(String(value ?? ''));
  }
  return total;
}

function commandKind(args) {
  return String(args?.[0] || '').toUpperCase();
}

function commandKey(args) {
  const value = args?.[1];
  if (value == null) return null;
  return Buffer.isBuffer(value) ? `b:${value.toString('base64')}` : `s:${String(value)}`;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/**
 * Serialized, bounded and coalescing Redis write-behind worker. Exactly one
 * flush loop may execute at a time, so per-key SET/DEL ordering cannot be
 * inverted by overlapping Promise.all batches.
 */
export class L2WriteBuffer {
  constructor(redis, options = {}) {
    this.redis = redis;
    this.options = options;
    this.maxPendingWrites = Math.max(0, Number(options.maxPendingWrites) || 0);
    this.maxPendingBytes = Math.max(0, Number(options.maxPendingBytes) || 0);
    this.overflow = options.overflow || 'drop-oldest';
    this.batchSize = Math.max(1, Number(options.batchSize) || 256);
    this.retryMax = Math.max(0, Number(options.retryMax) || 0);
    this.retryBaseMs = Math.max(1, Number(options.retryBaseMs) || 25);
    this.retryMaxMs = Math.max(this.retryBaseMs, Number(options.retryMaxMs) || 1_000);
    this.coalesce = options.coalesce !== false;
    this.priorityDeletes = options.priorityDeletes !== false;
    this.circuitBreaker = options.circuitBreaker !== false;
    this.circuitFailureThreshold = Math.max(1, Number(options.circuitFailureThreshold) || 3);
    this.circuitOpenMs = Math.max(1, Number(options.circuitOpenMs) || 2_000);
    this.circuitHalfOpenMax = Math.max(1, Number(options.circuitHalfOpenMax) || 1);
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : Date;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;

    this.queue = [];
    this.pendingByKey = new Map();
    this.pendingCount = 0;
    this.pendingBytes = 0;
    this.sequence = 0;
    this.flushing = null;
    this.scheduled = false;
    this.closed = false;
    this.closing = false;
    this.circuitState = 'closed';
    this.circuitOpenUntil = 0;
    this.consecutiveErrors = 0;
    this.halfOpenInFlight = 0;
    this._scheduleHandle = null;
    this._scheduleKind = null;
    this._barriers = new Set();
    this.stats = {
      queued: 0,
      executed: 0,
      coalesced: 0,
      dropped: 0,
      rejected: 0,
      retries: 0,
      errors: 0,
      batches: 0,
      maxDepth: 0,
      maxBytes: 0,
      circuitOpens: 0,
      circuitHalfOpens: 0,
      circuitCloses: 0,
      lastError: null,
      lastFlushMs: 0,
      oldestAgeMs: 0,
    };
  }

  get length() { return this.pendingCount; }

  enqueue(args, options = {}) {
    if (this.closed || this.closing) return options.wait ? Promise.reject(new CacheL2UnavailableError('L2 write buffer is closed.')) : false;
    if (!Array.isArray(args) || !args.length) throw new TypeError('L2WriteBuffer.enqueue() requires a Redis command array.');

    const kind = options.kind || commandKind(args);
    const key = options.key || commandKey(args);
    const bytes = commandBytes(args);
    const wait = options.wait === true;
    const waiter = wait ? deferred() : null;
    const entry = {
      id: ++this.sequence,
      args,
      kind,
      key,
      bytes,
      priority: options.priority ?? ((this.priorityDeletes && (kind === 'DEL' || kind === 'UNLINK')) ? 10 : 0),
      createdAt: Number(this.clock.now()),
      attempt: 0,
      cancelled: false,
      waiter,
      epoch: options.epoch ?? 0,
    };

    const prior = this.coalesce && key ? this.pendingByKey.get(key) : null;

    if (!this._admit(entry, prior && !prior.cancelled ? prior : null)) {
      waiter?.reject?.(new CacheQueueOverflowError('L2 write buffer capacity was exceeded.', {
        details: { maxPendingWrites: this.maxPendingWrites, maxPendingBytes: this.maxPendingBytes, overflow: this.overflow },
      }));
      return wait ? waiter.promise : false;
    }

    if (prior && !prior.cancelled) {
      this._cancelQueued(prior);
      prior.waiter?.resolve?.({ coalesced: true, sequence: entry.id });
      this.stats.coalesced++;
    }
    if (key) this.pendingByKey.set(key, entry);

    this.queue.push(entry);
    this.pendingCount++;
    this.pendingBytes += bytes;
    this.stats.queued++;
    this.stats.maxDepth = Math.max(this.stats.maxDepth, this.length);
    this.stats.maxBytes = Math.max(this.stats.maxBytes, this.pendingBytes);
    this._event('queued', { entry });
    this.schedule();
    return wait ? waiter.promise : true;
  }

  _admit(entry, replacing = null) {
    const baseCount = this.pendingCount - (replacing ? 1 : 0);
    const baseBytes = this.pendingBytes - (replacing ? replacing.bytes : 0);
    const wouldCount = baseCount + 1;
    const wouldBytes = baseBytes + entry.bytes;
    const overCount = this.maxPendingWrites > 0 && wouldCount > this.maxPendingWrites;
    const overBytes = this.maxPendingBytes > 0 && wouldBytes > this.maxPendingBytes;
    if (!overCount && !overBytes) return true;

    if (this.overflow === 'reject') {
      this.stats.rejected++;
      return false;
    }
    if (this.overflow === 'drop-new' || this.overflow === 'memory-only') {
      this.stats.dropped++;
      return false;
    }

    // If the new command cannot fit even in an otherwise empty queue, preserve
    // the command it would have replaced and reject the new mutation.
    if ((this.maxPendingWrites > 0 && 1 > this.maxPendingWrites)
      || (this.maxPendingBytes > 0 && entry.bytes > this.maxPendingBytes)) {
      this.stats.dropped++;
      return false;
    }

    while ((this.maxPendingWrites > 0 && (this.pendingCount - (replacing && !replacing.cancelled ? 1 : 0)) + 1 > this.maxPendingWrites)
      || (this.maxPendingBytes > 0 && (this.pendingBytes - (replacing && !replacing.cancelled ? replacing.bytes : 0)) + entry.bytes > this.maxPendingBytes)) {
      const dropped = this._shiftLive(replacing);
      if (!dropped) break;
      this.stats.dropped++;
      dropped.waiter?.reject?.(new CacheQueueOverflowError('L2 write was evicted by drop-oldest backpressure policy.'));
    }
    return !((this.maxPendingWrites > 0 && (this.pendingCount - (replacing && !replacing.cancelled ? 1 : 0)) + 1 > this.maxPendingWrites)
      || (this.maxPendingBytes > 0 && (this.pendingBytes - (replacing && !replacing.cancelled ? replacing.bytes : 0)) + entry.bytes > this.maxPendingBytes));
  }

  _shiftLive(exclude = null) {
    for (let index = 0; index < this.queue.length; index++) {
      const entry = this.queue[index];
      if (entry.cancelled || entry === exclude) continue;
      this.queue.splice(index, 1);
      this._cancelQueued(entry);
      return entry;
    }
    return null;
  }

  _cancelQueued(entry) {
    if (!entry || entry.cancelled) return false;
    entry.cancelled = true;
    this.pendingCount = Math.max(0, this.pendingCount - 1);
    this.pendingBytes = Math.max(0, this.pendingBytes - entry.bytes);
    if (entry.key && this.pendingByKey.get(entry.key) === entry) this.pendingByKey.delete(entry.key);
    return true;
  }

  schedule() {
    if (this.scheduled || this.flushing || this.closed) return;
    this.scheduled = true;
    const now = Number(this.clock.now());
    const delay = this.circuitState === 'open' && this.circuitOpenUntil > now
      ? Math.max(1, this.circuitOpenUntil - now)
      : 0;
    const callback = () => {
      this.scheduled = false;
      this._scheduleHandle = null;
      this._scheduleKind = null;
      this.flush().catch((error) => this._event('error', { error }));
    };
    if (delay > 0) {
      this._scheduleKind = 'timeout';
      this._scheduleHandle = setTimeout(callback, delay);
      if (this.options.autoUnref !== false) this._scheduleHandle.unref?.();
    } else {
      this._scheduleKind = 'immediate';
      this._scheduleHandle = setImmediate(callback);
    }
  }

  flush(options = {}) {
    if (this.flushing) return this.flushing;
    this.flushing = this._drain(options).finally(() => {
      this.flushing = null;
      this._resolveBarriersIfIdle();
      if (!this.closed && this.length) this.schedule();
    });
    return this.flushing;
  }

  async _drain(options) {
    const drainAll = options.drainAll === true;
    do {
      if (!this.length) break;
      if (!this._circuitAllows()) break;
      const batch = this._takeBatch(drainAll ? Number.MAX_SAFE_INTEGER : this.batchSize);
      if (!batch.length) break;
      await this._executeBatch(batch);
    } while (drainAll && this.length);
  }

  _takeBatch(max) {
    const batch = [];
    while (this.queue.length && batch.length < max) {
      const entry = this.queue.shift();
      if (entry.cancelled) continue;
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      this.pendingBytes = Math.max(0, this.pendingBytes - entry.bytes);
      if (entry.key && this.pendingByKey.get(entry.key) === entry) this.pendingByKey.delete(entry.key);
      batch.push(entry);
    }
    if (this.priorityDeletes && batch.length > 1) batch.sort((a, b) => b.priority - a.priority || a.id - b.id);
    return batch;
  }

  async _executeBatch(batch) {
    const started = performance.now();
    try {
      if (!this.redis) throw new CacheL2UnavailableError();
      if (typeof this.redis.pipeline === 'function') {
        const pipeline = this.redis.pipeline();
        for (const entry of batch) {
          if (typeof pipeline.sendCommand === 'function') pipeline.sendCommand(entry.args);
          else if (typeof pipeline.add === 'function') pipeline.add(entry.args);
          else throw new CacheL2UnavailableError('Redis pipeline does not expose sendCommand() or add().');
        }
        await pipeline.exec();
      } else {
        // Sequential fallback preserves Redis command order when no pipeline skin exists.
        for (const entry of batch) await this.redis.sendCommand(entry.args);
      }

      this.stats.executed += batch.length;
      this.stats.batches++;
      this.stats.lastFlushMs = performance.now() - started;
      this.consecutiveErrors = 0;
      this._closeCircuit();
      for (const entry of batch) entry.waiter?.resolve?.({ written: true, sequence: entry.id });
      this._event('flushed', { count: batch.length, durationMs: this.stats.lastFlushMs });
    } catch (error) {
      this.stats.errors++;
      this.stats.lastError = { at: Number(this.clock.now()), code: error?.code || null, message: error?.message || String(error) };
      this.consecutiveErrors++;
      if (this.circuitBreaker && this.consecutiveErrors >= this.circuitFailureThreshold) this._openCircuit(error);

      const retry = [];
      for (const entry of batch) {
        if (entry.attempt < this.retryMax && !this.closed) {
          entry.attempt++;
          entry.cancelled = false;
          retry.push(entry);
          this.stats.retries++;
        } else {
          entry.waiter?.reject?.(error);
        }
      }
      if (retry.length) {
        const attempt = Math.max(...retry.map((entry) => entry.attempt));
        const delay = Math.min(this.retryMaxMs, this.retryBaseMs * (2 ** Math.max(0, attempt - 1)));
        await sleep(delay + Math.floor(Math.random() * Math.max(1, delay / 4)));
        // Prepend in original sequence order so newer queued mutations cannot overtake retries.
        retry.sort((a, b) => a.id - b.id);
        for (let i = retry.length - 1; i >= 0; i--) {
          const entry = retry[i];
          const newer = entry.key ? this.pendingByKey.get(entry.key) : null;
          if (newer && newer !== entry && !newer.cancelled) {
            entry.cancelled = true;
            entry.waiter?.resolve?.({ coalesced: true, sequence: newer.id });
            this.stats.coalesced++;
            continue;
          }
          this.queue.unshift(entry);
          this.pendingCount++;
          this.pendingBytes += entry.bytes;
          if (entry.key) this.pendingByKey.set(entry.key, entry);
        }
      }
      this._event('error', { error, count: batch.length, retrying: retry.length });
    } finally {
      this.halfOpenInFlight = Math.max(0, this.halfOpenInFlight - 1);
    }
  }

  _circuitAllows() {
    if (!this.circuitBreaker) return true;
    const now = Number(this.clock.now());
    if (this.circuitState === 'open') {
      if (now < this.circuitOpenUntil) return false;
      this.circuitState = 'half-open';
      this.stats.circuitHalfOpens++;
      this._event('circuitHalfOpen', {});
    }
    if (this.circuitState === 'half-open') {
      if (this.halfOpenInFlight >= this.circuitHalfOpenMax) return false;
      this.halfOpenInFlight++;
    }
    return true;
  }

  _openCircuit(error) {
    this.circuitState = 'open';
    this.circuitOpenUntil = Number(this.clock.now()) + this.circuitOpenMs;
    this.stats.circuitOpens++;
    this._event('circuitOpen', { error, until: this.circuitOpenUntil });
  }

  _closeCircuit() {
    if (this.circuitState !== 'closed') {
      this.circuitState = 'closed';
      this.circuitOpenUntil = 0;
      this.stats.circuitCloses++;
      this._event('circuitClosed', {});
    }
  }

  invalidateBefore(sequence, reason = 'barrier') {
    let count = 0;
    for (const entry of this.queue) {
      if (!entry.cancelled && entry.id <= sequence) {
        entry.cancelled = true;
        this.pendingCount = Math.max(0, this.pendingCount - 1);
        this.pendingBytes = Math.max(0, this.pendingBytes - entry.bytes);
        if (entry.key && this.pendingByKey.get(entry.key) === entry) this.pendingByKey.delete(entry.key);
        entry.waiter?.resolve?.({ cancelled: true, reason });
        count++;
      }
    }
    return count;
  }

  barrier() {
    if (!this.length && !this.flushing) return Promise.resolve(this.snapshot());
    const gate = deferred();
    this._barriers.add(gate);
    this.flush({ drainAll: true }).catch(gate.reject);
    return gate.promise;
  }

  _resolveBarriersIfIdle() {
    if (this.length || this.flushing) return;
    const snapshot = this.snapshot();
    for (const gate of this._barriers) gate.resolve(snapshot);
    this._barriers.clear();
  }

  snapshot() {
    const oldest = this.queue.find((entry) => !entry.cancelled);
    const oldestAgeMs = oldest ? Math.max(0, Number(this.clock.now()) - oldest.createdAt) : 0;
    this.stats.oldestAgeMs = oldestAgeMs;
    return {
      state: this.closed ? 'closed' : (this.closing ? 'closing' : 'ready'),
      depth: this.length,
      bytes: this.pendingBytes,
      oldestAgeMs,
      circuit: { state: this.circuitState, openUntil: this.circuitOpenUntil, consecutiveErrors: this.consecutiveErrors },
      stats: { ...this.stats },
    };
  }

  async close(options = {}) {
    if (this.closed) return this.snapshot();
    this.closing = true;
    if (this._scheduleHandle) {
      if (this._scheduleKind === 'timeout') clearTimeout(this._scheduleHandle);
      else clearImmediate(this._scheduleHandle);
    }
    this._scheduleHandle = null;
    this._scheduleKind = null;
    this.scheduled = false;
    const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.options.shutdownTimeoutMs ?? 5_000));
    let timeout;
    try {
      if (timeoutMs > 0) {
        await Promise.race([
          this.flush({ drainAll: true }),
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new CacheL2UnavailableError(`Timed out draining L2 writes after ${timeoutMs}ms.`)), timeoutMs);
            timeout.unref?.();
          }),
        ]);
      } else await this.flush({ drainAll: true });
    } finally {
      if (timeout) clearTimeout(timeout);
      this.closing = false;
      this.closed = true;
      for (const entry of this.queue) entry.waiter?.reject?.(new CacheL2UnavailableError('L2 write buffer closed before delivery.'));
      this.queue.length = 0;
      this.pendingByKey.clear();
      this.pendingCount = 0;
      this.pendingBytes = 0;
      this._resolveBarriersIfIdle();
    }
    return this.snapshot();
  }

  _event(type, payload) {
    try { this.onEvent?.(type, payload); } catch {}
  }
}

export default L2WriteBuffer;
