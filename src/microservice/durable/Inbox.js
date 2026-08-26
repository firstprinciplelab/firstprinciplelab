'use strict';

import { randomId, sleep } from '../support/safe.js';

export class MemoryInbox {
  constructor(options = {}) {
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.processingTtlMs = Math.max(1, Number(options.processingTtlMs) || 60_000);
    this.renewProcessing = options.renewProcessing !== false;
    this.renewEveryMs = Math.max(10, Number(options.renewEveryMs) || Math.floor(this.processingTtlMs / 3));
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000);
    this.pollMs = Math.max(1, Number(options.pollMs) || 10);
    this.entries = new Map();
    this.closed = false;
    this.stats = {
      admitted: 0, duplicates: 0, reclaimed: 0, completed: 0, failed: 0,
      waited: 0, waitTimeouts: 0, evicted: 0, renewals: 0,
      renewalFailures: 0, leaseLost: 0,
    };
  }

  has(id) { this.prune(); return this.entries.has(String(id)); }
  get(id) { this.prune(); return publicRecord(this.entries.get(String(id))); }

  begin(id, metadata = {}) { return this.claim(id, metadata).acquired; }

  claim(id, metadata = {}) {
    if (this.closed) throw inboxError('Inbox is closed.', 'MICROSERVICE_INBOX_CLOSED');
    this.prune();
    const key = String(id);
    const now = Date.now();
    const current = this.entries.get(key);

    if (current) {
      if (!reclaimable(current, now)) {
        this.stats.duplicates++;
        return claimResult(false, current, { duplicate: true });
      }
      const reclaimed = inboxError(
        'Inbox processing lease was reclaimed by a newer owner.',
        'MICROSERVICE_INBOX_LEASE_RECLAIMED',
        true,
      );
      this.markLeaseLost(current, reclaimed);
      this.rejectWaiters(current, reclaimed);
      const record = this.processingRecord(key, metadata, Number(current.fence || 0) + 1, now);
      this.entries.set(key, record);
      this.stats.reclaimed++;
      this.startRenewal(record);
      return claimResult(true, record, { reclaimed: true });
    }

    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      const record = this.entries.get(oldest);
      this.markLeaseLost(record, inboxError('Inbox entry evicted.', 'MICROSERVICE_INBOX_EVICTED'));
      this.rejectWaiters(record, inboxError('Inbox entry evicted.', 'MICROSERVICE_INBOX_EVICTED'));
      this.entries.delete(oldest);
      this.stats.evicted++;
    }

    const record = this.processingRecord(key, metadata, 1, now);
    this.entries.set(key, record);
    this.stats.admitted++;
    this.startRenewal(record);
    return claimResult(true, record);
  }

  processingRecord(id, metadata, fence, now = Date.now()) {
    const repeatable = repeatableDelivery(metadata?.delivery);
    const expiresAt = now + this.ttlMs;
    return {
      id,
      state: 'processing',
      owner: randomId('inbox-owner'),
      fence,
      createdAt: now,
      updatedAt: now,
      expiresAt,
      leaseExpiresAt: repeatable ? now + this.processingTtlMs : expiresAt,
      metadata,
      waiters: new Set(),
      renewalTimer: null,
      controller: new AbortController(),
      lost: false,
    };
  }

  renew(id, options = {}) {
    const record = this.entries.get(String(id));
    if (!record || record.state !== 'processing' || !repeatableDelivery(record.metadata?.delivery)) return false;
    if (!owns(record, options)) return false;
    if (record.leaseExpiresAt <= Date.now()) {
      this.markLeaseLost(record, leaseLostError());
      return false;
    }
    const now = Date.now();
    record.leaseExpiresAt = now + this.processingTtlMs;
    record.updatedAt = now;
    this.stats.renewals++;
    return true;
  }

  complete(id, result = null, options = {}) {
    const record = this.entries.get(String(id));
    if (!record || record.state !== 'processing') return false;
    if (!owns(record, options)) {
      this.stats.leaseLost++;
      return false;
    }
    this.stopRenewal(record);
    record.state = 'completed';
    record.completedAt = Date.now();
    record.updatedAt = Date.now();
    record.result = result;
    record.leaseExpiresAt = 0;
    record.expiresAt = Date.now() + this.ttlMs;
    this.stats.completed++;
    this.resolveWaiters(record);
    return true;
  }

  fail(id, error = null, options = {}) {
    const key = String(id);
    const record = this.entries.get(key);
    if (!record || record.state !== 'processing') return false;
    if (!owns(record, options)) {
      this.stats.leaseLost++;
      return false;
    }
    this.stopRenewal(record);
    this.stats.failed++;
    const failure = normalizeError(error);
    if (options.retain === true) {
      record.state = 'failed';
      record.failedAt = Date.now();
      record.updatedAt = Date.now();
      record.error = failure;
      record.leaseExpiresAt = 0;
      record.expiresAt = Date.now() + this.ttlMs;
      this.resolveWaiters(record);
    } else {
      this.rejectWaiters(record, rehydrateError(failure));
      this.entries.delete(key);
    }
    return true;
  }

  async wait(id, options = {}) {
    const key = String(id);
    const record = this.entries.get(key);
    if (!record) return null;
    if (record.state !== 'processing') return publicRecord(record);
    if (reclaimable(record, Date.now())) return publicRecord(record);
    this.stats.waited++;
    const deadlineAt = Number(options.deadlineAt || Date.now() + this.ttlMs);
    if (deadlineAt <= Date.now()) return this.waitTimeout(key);

    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poll);
        options.signal?.removeEventListener?.('abort', onAbort);
        record.waiters.delete(waiter);
        callback(value);
      };
      const waiter = {
        resolve: (value) => finish(resolve, value),
        reject: (error) => finish(reject, error),
      };
      const onAbort = () => waiter.reject(
        options.signal?.reason instanceof Error
          ? options.signal.reason
          : inboxError('Inbox wait aborted.', 'MICROSERVICE_INBOX_WAIT_ABORTED'),
      );
      const timer = setTimeout(() => {
        this.stats.waitTimeouts++;
        waiter.reject(inboxError(
          `Timed out waiting for inbox message '${key}'.`,
          'MICROSERVICE_INBOX_WAIT_TIMEOUT',
          true,
        ));
      }, Math.max(1, deadlineAt - Date.now()));
      const poll = setInterval(() => {
        if (reclaimable(record, Date.now())) waiter.resolve(publicRecord(record));
      }, this.pollMs);
      if (options.ref === false) { timer.unref?.(); poll.unref?.(); }
      if (options.signal?.aborted) return onAbort();
      options.signal?.addEventListener?.('abort', onAbort, { once: true });
      record.waiters.add(waiter);
    });
  }

  startRenewal(record) {
    if (!record || !this.renewProcessing || !repeatableDelivery(record.metadata?.delivery)) return;
    const tick = () => {
      record.renewalTimer = null;
      if (!this.renew(record.id, { owner: record.owner, fencingToken: record.fence })) return;
      record.renewalTimer = setTimeout(tick, this.renewEveryMs);
      record.renewalTimer.unref?.();
    };
    record.renewalTimer = setTimeout(tick, this.renewEveryMs);
    record.renewalTimer.unref?.();
  }

  stopRenewal(record) {
    if (record?.renewalTimer) clearTimeout(record.renewalTimer);
    if (record) record.renewalTimer = null;
  }

  markLeaseLost(record, error = leaseLostError()) {
    if (!record || record.lost) return;
    record.lost = true;
    this.stopRenewal(record);
    this.stats.leaseLost++;
    if (!record.controller.signal.aborted) record.controller.abort(error);
  }

  waitTimeout(key) {
    this.stats.waitTimeouts++;
    throw inboxError(`Timed out waiting for inbox message '${key}'.`, 'MICROSERVICE_INBOX_WAIT_TIMEOUT', true);
  }
  resolveWaiters(record) { const value = publicRecord(record); for (const waiter of record.waiters || []) waiter.resolve(value); record.waiters?.clear?.(); }
  rejectWaiters(record, error) { for (const waiter of record?.waiters || []) waiter.reject(error); record?.waiters?.clear?.(); }

  prune(now = Date.now()) {
    for (const [key, record] of this.entries) {
      if (record.expiresAt <= now) {
        this.markLeaseLost(record, inboxError('Inbox entry expired.', 'MICROSERVICE_INBOX_EXPIRED', true));
        this.rejectWaiters(record, inboxError('Inbox entry expired.', 'MICROSERVICE_INBOX_EXPIRED', true));
        this.entries.delete(key);
      }
    }
  }
  snapshot() { this.prune(); return { driver: 'memory', entries: this.entries.size, maxEntries: this.maxEntries, ttlMs: this.ttlMs, processingTtlMs: this.processingTtlMs, renewProcessing: this.renewProcessing, renewEveryMs: this.renewEveryMs, stats: { ...this.stats } }; }
  async close() {
    this.closed = true;
    for (const record of this.entries.values()) {
      this.markLeaseLost(record, inboxError('Inbox closed.', 'MICROSERVICE_INBOX_CLOSED'));
      this.rejectWaiters(record, inboxError('Inbox closed.', 'MICROSERVICE_INBOX_CLOSED'));
    }
    this.entries.clear();
    await sleep(0);
  }
}

function claimResult(acquired, record, extra = {}) {
  return Object.freeze({
    acquired,
    duplicate: acquired !== true,
    reclaimed: extra.reclaimed === true,
    owner: acquired ? record.owner : null,
    fencingToken: Number(record?.fence || 0),
    signal: acquired ? record.controller.signal : null,
    record: acquired ? null : publicRecord(record),
  });
}
function owns(record, options = {}) {
  const owner = options.owner ?? options.lease?.owner;
  const fence = options.fencingToken ?? options.fence ?? options.lease?.fencingToken;
  if (owner != null && String(owner) !== String(record.owner)) return false;
  if (fence != null && Number(fence) !== Number(record.fence)) return false;
  return true;
}
function reclaimable(record, now) { return record?.state === 'processing' && repeatableDelivery(record.metadata?.delivery) && Number(record.leaseExpiresAt || 0) <= now; }
function repeatableDelivery(mode) { return mode === 'at-least-once' || mode === 'request-ack'; }
function publicRecord(record) {
  if (!record) return null;
  const { waiters, renewalTimer, owner, controller, lost, ...value } = record;
  return structuredClone(value);
}
function normalizeError(error) { return { code: error?.code || null, message: error?.message || String(error), retryable: error?.retryable === true, delivery: error?.delivery || null }; }
function rehydrateError(value) { const error = new Error(value?.message || 'Inbox operation failed.'); Object.assign(error, value || {}); return error; }
function leaseLostError() { return inboxError('Inbox ownership lease was lost before completion.', 'MICROSERVICE_INBOX_LEASE_LOST', true); }
function inboxError(message, code, retryable = false) { return Object.assign(new Error(message), { code, retryable }); }

export default MemoryInbox;
