'use strict';

const { createId, sleep } = require('../support/utilities.cjs');

class MemoryIdempotencyStore {
  constructor(options = {}) {
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 24 * 60 * 60 * 1000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 120_000));
    this.maxEntries = Math.max(1, Number(options.maxEntries || 100_000));
    this.values = new Map();
  }

  async get(key) {
    const record = await this.inspect(key);
    return record?.state === 'fulfilled' ? record.value : null;
  }

  async inspect(key) {
    const normalized = String(key);
    const record = this.values.get(normalized);
    if (!record) return null;
    if (record.expiresAt <= Date.now()) {
      this.values.delete(normalized);
      return null;
    }
    return record;
  }

  async set(key, value, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    this.values.set(String(key), {
      state: 'fulfilled',
      value,
      expiresAt: Date.now() + duration,
      completedAt: Date.now(),
    });
    this._trim();
    return value;
  }

  async begin(key, owner, leaseMs = this.leaseMs) {
    const normalized = String(key);
    let existing = this.values.get(normalized) || null;
    if (existing?.expiresAt <= Date.now()) {
      this.values.delete(normalized);
      existing = null;
    }
    if (existing) return { acquired: false, record: existing };
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));
    const now = Date.now();
    const record = {
      state: 'pending',
      owner: String(owner),
      startedAt: now,
      expiresAt: now + duration,
    };
    this.values.set(normalized, record);
    this._trim();
    return { acquired: true, record };
  }

  async complete(key, owner, value, ttlMs = this.ttlMs) {
    const normalized = String(key);
    const current = await this.inspect(normalized);
    if (!current || current.state !== 'pending' || current.owner !== String(owner)) return false;
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    this.values.set(normalized, {
      state: 'fulfilled',
      value,
      completedAt: Date.now(),
      expiresAt: Date.now() + duration,
    });
    return true;
  }

  async extend(key, owner, leaseMs = this.leaseMs) {
    const record = await this.inspect(key);
    if (!record || record.state !== 'pending' || record.owner !== String(owner)) return false;
    record.expiresAt = Date.now() + Math.max(1_000, Number(leaseMs || this.leaseMs));
    return true;
  }

  async release(key, owner) {
    const record = await this.inspect(key);
    if (!record || record.state !== 'pending' || record.owner !== String(owner)) return false;
    return this.values.delete(String(key));
  }

  async delete(key) {
    return this.values.delete(String(key));
  }

  _trim() {
    while (this.values.size > this.maxEntries) {
      this.values.delete(this.values.keys().next().value);
    }
  }

  clear() {
    this.values.clear();
  }

  snapshot() {
    return {
      type: 'memory',
      entries: this.values.size,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      leaseMs: this.leaseMs,
    };
  }

  async close() {
    this.clear();
  }
}

class IdempotencyManager {
  constructor(options = {}, dependencies = {}) {
    this.enabled = options.enabled !== false;
    this.required = options.required === true;
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 24 * 60 * 60 * 1000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 120_000));
    this.pollMs = Math.max(5, Number(options.pollMs || 50));
    this.maxWaitMs = Math.max(this.pollMs, Number(options.maxWaitMs || 5 * 60_000));
    this.prefix = options.prefix || '';
    this.store = dependencies.store || options.store || new MemoryIdempotencyStore(options);
    this.inflight = new Map();
    this.metrics = dependencies.metrics || options.metrics || null;
  }

  async execute(key, operation, options = {}) {
    if (typeof operation !== 'function') throw new TypeError('Idempotency operation must be a function.');
    if (!key) {
      if (this.required) {
        const error = new Error('Phone idempotency key is required.');
        error.code = 'PHONE_IDEMPOTENCY_KEY_REQUIRED';
        throw error;
      }
      return operation();
    }
    if (!this.enabled) return operation();

    const normalized = `${this.prefix}${String(key)}`;
    if (this.inflight.has(normalized)) {
      this.metrics?.recordIdempotencyHit?.();
      return this.inflight.get(normalized);
    }

    const promise = (async () => {
      const existing = await this._inspect(normalized);
      if (existing?.state === 'fulfilled') {
        this.metrics?.recordIdempotencyHit?.();
        return existing.value;
      }
      return this._executeReserved(normalized, operation, options);
    })().finally(() => this.inflight.delete(normalized));

    // Publish the promise before any continuation can enter after the first
    // awaited store read. Concurrent callers now share one local operation.
    this.inflight.set(normalized, promise);
    return promise;
  }

  async _executeReserved(key, operation, options) {
    if (typeof this.store.begin !== 'function' || typeof this.store.complete !== 'function') {
      const existing = await this._inspect(key);
      if (existing?.state === 'fulfilled') {
        this.metrics?.recordIdempotencyHit?.();
        return existing.value;
      }
      const value = await operation();
      await this.store.set(key, value, this.ttlMs);
      return value;
    }

    const owner = createId('idem');
    const started = Date.now();
    const waitLimit = Math.max(this.pollMs, Number(options.maxWaitMs || this.maxWaitMs));

    for (;;) {
      const reservation = await this.store.begin(key, owner, this.leaseMs);
      if (reservation?.acquired) break;

      const record = reservation?.record || await this._inspect(key);
      if (record?.state === 'fulfilled') {
        this.metrics?.recordIdempotencyHit?.();
        return record.value;
      }

      if (Date.now() - started >= waitLimit) {
        const error = new Error('Timed out waiting for an in-progress idempotent phone operation.');
        error.code = 'PHONE_IDEMPOTENCY_WAIT_TIMEOUT';
        error.retryable = true;
        throw error;
      }

      const remainingLease = Number(record?.expiresAt || 0) - Date.now();
      const waitMs = Math.max(
        5,
        Math.min(this.pollMs, remainingLease > 0 ? remainingLease : this.pollMs),
      );
      await sleep(waitMs, options.signal);
    }

    const renewal = this._renewLease(key, owner);
    try {
      const value = await operation();
      let completed;
      try {
        completed = await this.store.complete(key, owner, value, this.ttlMs);
      } catch (commitError) {
        // The commit may have reached the store even when the response was lost.
        // Re-read before surfacing an error so a successful delivery is not retried.
        const record = await this._inspect(key).catch(() => null);
        if (record?.state === 'fulfilled') return record.value;
        throw commitError;
      }

      if (!completed) {
        const record = await this._inspect(key);
        if (record?.state === 'fulfilled') return record.value;
        const error = new Error('Idempotency lease was lost before the phone result could be committed.');
        error.code = 'PHONE_IDEMPOTENCY_LEASE_LOST';
        error.retryable = true;
        throw error;
      }
      return value;
    } catch (error) {
      try {
        await this.store.release?.(key, owner);
      } catch {}
      throw error;
    } finally {
      renewal.stop();
    }
  }

  _renewLease(key, owner) {
    let stopped = false;
    let timer = null;
    const interval = Math.max(500, Math.floor(this.leaseMs / 3));

    const run = async () => {
      if (stopped) return;
      try {
        await this.store.extend?.(key, owner, this.leaseMs);
      } catch {}
      if (!stopped) {
        timer = setTimeout(run, interval);
        timer.unref?.();
      }
    };

    timer = setTimeout(run, interval);
    timer.unref?.();
    return {
      stop() {
        stopped = true;
        if (timer) clearTimeout(timer);
      },
    };
  }

  async _inspect(key) {
    if (typeof this.store.inspect === 'function') return this.store.inspect(key);
    const value = await this.store.get(key);
    if (value == null) return null;
    return value?.state ? value : { state: 'fulfilled', value };
  }

  clear() {
    return this.store.clear?.();
  }

  snapshot() {
    return {
      enabled: this.enabled,
      required: this.required,
      inflight: this.inflight.size,
      ttlMs: this.ttlMs,
      leaseMs: this.leaseMs,
      maxWaitMs: this.maxWaitMs,
      store: this.store.snapshot?.() || null,
    };
  }

  async close() {
    this.inflight.clear();
    await this.store.close?.();
  }
}

module.exports = { IdempotencyManager, MemoryIdempotencyStore };
