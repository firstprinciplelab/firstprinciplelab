'use strict';

import { CacheOperationAbortedError, CacheOperationTimeoutError, CacheQueueOverflowError } from '../errors.js';

function abortError(signal, key) {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  return new CacheOperationAbortedError(`Cache producer for [${String(key)}] was aborted.`, { details: { key: String(key), reason: reason ?? null } });
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/**
 * Bounded single-flight registry with deadlines, cancellation, waiter counts,
 * background rejection isolation and invalidation-safe commits.
 */
export class InFlightRegistry {
  constructor(options = {}) {
    this.maxPending = Math.max(1, Number(options.maxPending) || 10_000);
    this.maxWaitersPerKey = Math.max(1, Number(options.maxWaitersPerKey) || 10_000);
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 30_000);
    this.cancelOnClose = options.cancelOnClose !== false;
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : Date;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;
    this.entries = new Map();
    this.closed = false;
    this.stats = {
      created: 0,
      joined: 0,
      completed: 0,
      failed: 0,
      timedOut: 0,
      aborted: 0,
      invalidated: 0,
      overflows: 0,
      maxPendingSeen: 0,
      maxWaitersSeen: 0,
    };
  }

  get size() { return this.entries.size; }
  has(key) { return this.entries.has(key); }
  get(key) { return this.entries.get(key)?.promise; }
  entry(key) { return this.entries.get(key) || null; }

  run(key, producer, options = {}) {
    if (typeof producer !== 'function') throw new TypeError('InFlightRegistry.run() requires a producer function.');
    const existing = this.entries.get(key);
    if (existing) return this._join(existing, key, options.signal);
    if (this.closed) return Promise.reject(new CacheOperationAbortedError('In-flight registry is closed.'));
    if (this.entries.size >= this.maxPending) {
      this.stats.overflows++;
      return Promise.reject(new CacheQueueOverflowError(`Pending cache producers exceed maxPending [${this.maxPending}].`, {
        details: { maxPending: this.maxPending },
      }));
    }

    const controller = new AbortController();
    const entry = {
      key,
      controller,
      startedAt: Number(this.clock.now()),
      waiters: 1,
      invalidated: false,
      background: options.background === true,
      timeout: null,
      promise: null,
      producerPromise: null,
    };

    const timeoutMs = options.timeoutMs == null ? this.timeoutMs : Math.max(0, Number(options.timeoutMs));
    const externalSignal = options.signal;
    const onExternalAbort = () => controller.abort(externalSignal.reason || abortError(externalSignal, key));
    if (externalSignal?.aborted) onExternalAbort();
    else externalSignal?.addEventListener?.('abort', onExternalAbort, { once: true });

    if (timeoutMs > 0) {
      entry.timeout = setTimeout(() => {
        this.stats.timedOut++;
        controller.abort(new CacheOperationTimeoutError(`Cache producer for [${String(key)}] exceeded ${timeoutMs}ms.`, {
          details: { key: String(key), timeoutMs },
        }));
      }, timeoutMs);
      entry.timeout.unref?.();
    }

    this.entries.set(key, entry);
    this.stats.created++;
    this.stats.maxPendingSeen = Math.max(this.stats.maxPendingSeen, this.entries.size);
    this._event('created', entry);

    const run = async () => {
      try {
        if (controller.signal.aborted) throw abortError(controller.signal, key);
        const value = await producer({ signal: controller.signal, entry });
        if (entry.invalidated) {
          throw new CacheOperationAbortedError(`Cache producer for [${String(key)}] was invalidated before commit.`, {
            code: 'CACHE_PRODUCER_INVALIDATED',
            details: { key: String(key) },
          });
        }
        this.stats.completed++;
        this._event('completed', entry);
        return value;
      } catch (error) {
        if (controller.signal.aborted) this.stats.aborted++;
        this.stats.failed++;
        this._event('failed', entry, error);
        throw error;
      } finally {
        if (entry.timeout) clearTimeout(entry.timeout);
        externalSignal?.removeEventListener?.('abort', onExternalAbort);
        if (this.entries.get(key) === entry) this.entries.delete(key);
      }
    };

    entry.producerPromise = run();
    entry.promise = entry.producerPromise;

    // A detached SWR refresh must never become an unhandled rejection.
    if (entry.background) entry.promise.catch((error) => this._event('backgroundError', entry, error));
    return entry.promise;
  }

  _join(entry, key, signal) {
    if (entry.waiters >= this.maxWaitersPerKey) {
      this.stats.overflows++;
      return Promise.reject(new CacheQueueOverflowError(`Cache producer waiters for [${String(key)}] exceed maxWaitersPerKey [${this.maxWaitersPerKey}].`, {
        details: { key: String(key), maxWaitersPerKey: this.maxWaitersPerKey },
      }));
    }
    entry.waiters++;
    this.stats.joined++;
    this.stats.maxWaitersSeen = Math.max(this.stats.maxWaitersSeen, entry.waiters);
    this._event('joined', entry);
    if (!signal) return entry.promise;
    if (signal.aborted) return Promise.reject(abortError(signal, key));

    const gate = deferred();
    const onAbort = () => gate.reject(abortError(signal, key));
    signal.addEventListener('abort', onAbort, { once: true });
    entry.promise.then(gate.resolve, gate.reject).finally(() => signal.removeEventListener('abort', onAbort));
    return gate.promise;
  }

  invalidate(key, reason = 'invalidated') {
    const entry = this.entries.get(key);
    if (!entry) return false;
    entry.invalidated = true;
    this.stats.invalidated++;
    entry.controller.abort(new CacheOperationAbortedError(`Cache producer for [${String(key)}] was ${reason}.`, {
      code: 'CACHE_PRODUCER_INVALIDATED',
      details: { key: String(key), reason },
    }));
    this._event('invalidated', entry);
    return true;
  }

  invalidateAll(reason = 'cache cleared') {
    let count = 0;
    for (const key of this.entries.keys()) if (this.invalidate(key, reason)) count++;
    return count;
  }

  snapshot() {
    return {
      pending: this.entries.size,
      maxPending: this.maxPending,
      maxWaitersPerKey: this.maxWaitersPerKey,
      timeoutMs: this.timeoutMs,
      closed: this.closed,
      stats: { ...this.stats },
      entries: Array.from(this.entries.values(), (entry) => ({
        key: String(entry.key),
        ageMs: Math.max(0, Number(this.clock.now()) - entry.startedAt),
        waiters: entry.waiters,
        background: entry.background,
        invalidated: entry.invalidated,
      })),
    };
  }

  close(reason = 'cache closed') {
    if (this.closed) return;
    this.closed = true;
    if (this.cancelOnClose) this.invalidateAll(reason);
  }

  _event(type, entry, error = null) {
    try {
      this.onEvent?.(type, {
        key: entry?.key,
        waiters: entry?.waiters || 0,
        ageMs: entry ? Math.max(0, Number(this.clock.now()) - entry.startedAt) : 0,
        error,
      });
    } catch {}
  }
}

export default InFlightRegistry;
