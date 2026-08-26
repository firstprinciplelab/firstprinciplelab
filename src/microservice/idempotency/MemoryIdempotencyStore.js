'use strict';

import { IdempotencyConflictError } from '../errors/MicroserviceError.js';
import { randomId, sha256, stableStringify } from '../support/safe.js';

export class MemoryIdempotencyStore {
  constructor(options = {}) {
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.pendingTtlMs = Math.max(1, Number(options.pendingTtlMs) || 60_000);
    this.renewPending = options.renewPending !== false;
    this.renewEveryMs = Math.max(
      10,
      Number(options.renewEveryMs) || Math.floor(this.pendingTtlMs / 3),
    );
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000);
    this.entries = new Map();
    this.closed = false;
    this.fence = 0;
    this.stats = {
      hits: 0,
      misses: 0,
      conflicts: 0,
      pendingJoins: 0,
      completed: 0,
      failed: 0,
      evicted: 0,
      renewals: 0,
      leaseLosses: 0,
    };
  }

  fingerprint(payload) { return sha256(stableStringify(payload)); }

  async run(key, payload, work, options = {}) {
    if (this.closed) throw closedError();
    const id = String(key || '');
    if (!id) return await work({ signal: options.signal || null, fencingToken: null });

    this.prune();
    const fingerprint = options.fingerprint || this.fingerprint(payload);
    const existing = this.entries.get(id);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        this.stats.conflicts++;
        throw new IdempotencyConflictError();
      }
      if (existing.state === 'completed') {
        this.stats.hits++;
        return existing.value;
      }
      if (existing.state === 'pending') {
        this.stats.pendingJoins++;
        return await existing.promise;
      }
    }

    this.stats.misses++;
    this.ensureCapacity();

    let resolve;
    let reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    promise.catch(() => {});

    const owner = randomId('idem-memory');
    const now = Date.now();
    const record = {
      key: id,
      owner,
      fence: ++this.fence,
      fingerprint,
      state: 'pending',
      active: true,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + Number(options.pendingTtlMs || this.pendingTtlMs),
      promise,
      resolve,
      reject,
      value: undefined,
      error: null,
    };
    this.entries.set(id, record);

    const lease = this.startLease(record, options);
    try {
      const value = await work({
        signal: lease.signal,
        owner,
        fencingToken: record.fence,
      });
      lease.assertOwned();
      record.active = false;
      record.state = 'completed';
      record.value = value;
      record.updatedAt = Date.now();
      record.expiresAt = record.updatedAt + Number(options.ttlMs || this.ttlMs);
      record.resolve(value);
      this.stats.completed++;
      return value;
    } catch (error) {
      record.active = false;
      record.state = 'failed';
      record.error = { code: error?.code || null, message: error?.message || String(error) };
      record.updatedAt = Date.now();
      record.expiresAt = record.updatedAt + Math.min(this.ttlMs, 60_000);
      record.reject(error);
      // A failed operation is not replayed as a successful idempotent result.
      // Removing the record allows an explicitly safe retry to acquire ownership.
      if (this.entries.get(id) === record) this.entries.delete(id);
      this.stats.failed++;
      throw error;
    } finally {
      lease.close();
    }
  }

  startLease(record, options = {}) {
    const parentSignal = options.signal || null;
    const controller = new AbortController();
    let lost = null;
    let timer = null;

    const abortFromParent = () => controller.abort(parentSignal.reason);
    if (parentSignal?.aborted) controller.abort(parentSignal.reason);
    else parentSignal?.addEventListener?.('abort', abortFromParent, { once: true });

    const assertOwned = () => {
      if (lost) throw lost;
      if (controller.signal.aborted) throw controller.signal.reason || leaseLost();
      if (this.entries.get(record.key) !== record || record.state !== 'pending') {
        lost = leaseLost();
        this.stats.leaseLosses++;
        throw lost;
      }
    };

    const renew = () => {
      timer = null;
      if (controller.signal.aborted || this.closed || !record.active) return;
      try {
        assertOwned();
        record.updatedAt = Date.now();
        record.expiresAt = record.updatedAt + Number(options.pendingTtlMs || this.pendingTtlMs);
        this.stats.renewals++;
      } catch (error) {
        lost = error;
        controller.abort(error);
        return;
      }
      timer = setTimeout(renew, this.renewEveryMs);
      timer.unref?.();
    };

    if (this.renewPending) {
      timer = setTimeout(renew, this.renewEveryMs);
      timer.unref?.();
    }

    return {
      signal: controller.signal,
      assertOwned,
      close: () => {
        if (timer) clearTimeout(timer);
        timer = null;
        parentSignal?.removeEventListener?.('abort', abortFromParent);
      },
    };
  }

  get(key) { this.prune(); return this.entries.get(String(key)) || null; }
  delete(key) { return this.entries.delete(String(key)); }

  ensureCapacity() {
    while (this.entries.size >= this.maxEntries) {
      const candidate = [...this.entries].find(([, record]) => record.state !== 'pending');
      if (!candidate) {
        throw Object.assign(
          new Error('All in-memory idempotency entries are active.'),
          { code: 'MICROSERVICE_IDEMPOTENCY_CAPACITY', retryable: true },
        );
      }
      this.entries.delete(candidate[0]);
      this.stats.evicted++;
    }
  }

  prune(now = Date.now()) {
    for (const [key, record] of this.entries) {
      if (record.state === 'pending' && record.active) continue;
      if (record.expiresAt <= now) this.entries.delete(key);
    }
  }

  snapshot() {
    this.prune();
    return {
      driver: 'memory',
      entries: this.entries.size,
      ttlMs: this.ttlMs,
      pendingTtlMs: this.pendingTtlMs,
      renewPending: this.renewPending,
      renewEveryMs: this.renewEveryMs,
      maxEntries: this.maxEntries,
      stats: { ...this.stats },
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const record of this.entries.values()) {
      if (record.state === 'pending') record.reject(closedError());
    }
    this.entries.clear();
  }
}

function leaseLost(cause = null) {
  return Object.assign(new Error('Idempotency lease was lost before completion.'), {
    code: 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST',
    retryable: true,
    cause,
  });
}

function closedError() {
  return Object.assign(new Error('Idempotency store is closed.'), {
    code: 'MICROSERVICE_IDEMPOTENCY_STORE_CLOSED',
  });
}

export default MemoryIdempotencyStore;
