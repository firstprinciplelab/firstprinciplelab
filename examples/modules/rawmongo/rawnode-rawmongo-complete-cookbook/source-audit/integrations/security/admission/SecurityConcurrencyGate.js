'use strict';

import { SecurityAdmissionError } from '../support/errors.js';
import { boundedInteger, throwIfAborted } from '../support/safe.js';

export class SecurityConcurrencyGate {
  constructor(options = {}) {
    this.defaultLimit = boundedInteger(options.defaultLimit, 64, 1, 100_000);
    this.maxKeys = boundedInteger(options.maxKeys, 10_000, 1, 1_000_000);
    this.maxQueuedPerKey = boundedInteger(options.maxQueuedPerKey, 1_000, 0, 1_000_000);
    this.defaultTimeoutMs = boundedInteger(options.defaultTimeoutMs, 10_000, 1, 24 * 60 * 60_000);
    this.states = new Map();
    this.closed = false;
    this.stats = {
      acquired: 0,
      queued: 0,
      rejected: 0,
      released: 0,
      timedOut: 0,
      aborted: 0,
      highWater: 0,
    };
  }

  acquire(key, options = {}) {
    if (this.closed) {
      return Promise.reject(new SecurityAdmissionError('Security concurrency gate is closed.', {
        code: 'SECURITY_CONCURRENCY_CLOSED',
      }));
    }
    try { throwIfAborted(options.signal, 'security concurrency acquisition'); }
    catch (error) { return Promise.reject(error); }

    const id = String(key);
    let state = this.states.get(id);
    if (!state) {
      if (this.states.size >= this.maxKeys) this.evictIdle();
      if (this.states.size >= this.maxKeys) {
        this.stats.rejected++;
        return Promise.reject(new SecurityAdmissionError('Security concurrency key capacity is exhausted.', {
          code: 'SECURITY_CONCURRENCY_KEY_LIMIT',
          details: { maxKeys: this.maxKeys },
        }));
      }
      state = {
        active: 0,
        queue: [],
        limit: boundedInteger(options.limit, this.defaultLimit, 1, 100_000),
        lastUsedAt: Date.now(),
      };
      this.states.set(id, state);
    }

    state.limit = boundedInteger(options.limit, state.limit || this.defaultLimit, 1, 100_000);
    state.lastUsedAt = Date.now();
    if (state.active < state.limit) return Promise.resolve(this._lease(id, state));

    const maxQueued = boundedInteger(options.maxQueued, this.maxQueuedPerKey, 0, 1_000_000);
    if (state.queue.length >= maxQueued) {
      this.stats.rejected++;
      return Promise.reject(new SecurityAdmissionError(`Concurrency queue for '${id}' is full.`, {
        code: 'SECURITY_CONCURRENCY_QUEUE_FULL',
        details: { key: id, queued: state.queue.length, maxQueued },
      }));
    }

    this.stats.queued++;
    this.stats.highWater = Math.max(this.stats.highWater, state.queue.length + 1);
    return new Promise((resolve, reject) => {
      const timeoutMs = boundedInteger(options.timeoutMs, this.defaultTimeoutMs, 1, 24 * 60 * 60_000);
      const entry = {
        resolve,
        reject,
        signal: options.signal || null,
        timer: null,
        abort: null,
        settled: false,
      };
      const cleanup = () => {
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = null;
        entry.signal?.removeEventListener?.('abort', entry.abort);
      };
      const remove = () => {
        const index = state.queue.indexOf(entry);
        if (index !== -1) state.queue.splice(index, 1);
      };
      const fail = (error, counter = null) => {
        if (entry.settled) return;
        entry.settled = true;
        remove();
        cleanup();
        if (counter) this.stats[counter]++;
        reject(error);
      };
      entry.resolveLease = (lease) => {
        if (entry.settled) {
          lease?.release?.();
          return;
        }
        entry.settled = true;
        cleanup();
        resolve(lease);
      };
      entry.abort = () => fail(
        entry.signal?.reason instanceof Error
          ? entry.signal.reason
          : new SecurityAdmissionError(`Concurrency acquisition for '${id}' was aborted.`, {
              code: 'SECURITY_CONCURRENCY_ABORTED',
              retryable: true,
            }),
        'aborted',
      );
      entry.timer = setTimeout(() => fail(
        new SecurityAdmissionError(`Timed out waiting for concurrency budget '${id}'.`, {
          code: 'SECURITY_CONCURRENCY_TIMEOUT',
          retryAfterMs: timeoutMs,
          retryable: true,
        }),
        'timedOut',
      ), timeoutMs);
      entry.timer.unref?.();
      entry.signal?.addEventListener?.('abort', entry.abort, { once: true });
      state.queue.push(entry);
    });
  }

  _lease(key, state) {
    state.active++;
    state.lastUsedAt = Date.now();
    this.stats.acquired++;
    let released = false;
    const gate = this;
    return Object.freeze({
      key,
      release() {
        if (released) return false;
        released = true;
        gate.release(key, state);
        return true;
      },
      [Symbol.dispose]() { this.release(); },
      async [Symbol.asyncDispose]() { this.release(); },
    });
  }

  release(key, state = this.states.get(String(key))) {
    if (!state) return false;
    state.active = Math.max(0, state.active - 1);
    state.lastUsedAt = Date.now();
    this.stats.released++;

    while (state.queue.length) {
      const entry = state.queue.shift();
      if (!entry || entry.settled) continue;
      entry.resolveLease(this._lease(String(key), state));
      return true;
    }
    if (state.active === 0) this.evictIdle();
    return true;
  }

  async run(key, fn, options = {}) {
    const lease = await this.acquire(key, options);
    try { return await fn(lease); }
    finally { lease.release(); }
  }

  evictIdle() {
    for (const [key, state] of this.states) {
      if (state.active !== 0 || state.queue.length !== 0) continue;
      this.states.delete(key);
      if (this.states.size < this.maxKeys) break;
    }
  }

  snapshot() {
    return {
      closed: this.closed,
      keys: this.states.size,
      active: [...this.states.values()].reduce((sum, state) => sum + state.active, 0),
      queued: [...this.states.values()].reduce((sum, state) => sum + state.queue.length, 0),
      stats: { ...this.stats },
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const error = new SecurityAdmissionError('Security concurrency gate closed.', {
      code: 'SECURITY_CONCURRENCY_CLOSED',
      retryable: true,
    });
    for (const state of this.states.values()) {
      for (const entry of state.queue.splice(0)) {
        if (entry.settled) continue;
        entry.settled = true;
        if (entry.timer) clearTimeout(entry.timer);
        entry.signal?.removeEventListener?.('abort', entry.abort);
        entry.reject(error);
      }
    }
    this.states.clear();
  }
}

export default SecurityConcurrencyGate;
