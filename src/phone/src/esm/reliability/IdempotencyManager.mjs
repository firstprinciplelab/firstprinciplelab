'use strict';

import { createId, safeClone, sleep } from '../support/utilities.mjs';

export class MemoryIdempotencyStore {
  constructor(options = {}) {
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 24 * 60 * 60 * 1000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 120_000));
    this.maxEntries = Math.max(1, Number(options.maxEntries || 100_000));
    this.entries = new Map();
  }

  async get(key) {
    return this.inspect(key);
  }

  async inspect(key) {
    const normalized = String(key);
    const entry = this.entries.get(normalized);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(normalized);
      return null;
    }
    return safeClone(entry);
  }

  async set(key, entry, ttlMs = this.ttlMs) {
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    const record = entry?.state
      ? safeClone(entry)
      : {
          state: 'fulfilled',
          value: safeClone(entry),
          completedAt: Date.now(),
        };
    record.expiresAt ||= Date.now() + duration;
    this.entries.set(String(key), record);
    this._trim();
    return entry;
  }

  async begin(key, owner, leaseMs = this.leaseMs) {
    const normalized = String(key);
    let existing = this.entries.get(normalized) || null;
    if (existing?.expiresAt <= Date.now()) {
      this.entries.delete(normalized);
      existing = null;
    }
    if (existing) return { acquired: false, record: safeClone(existing) };
    const duration = Math.max(1_000, Number(leaseMs || this.leaseMs));
    const now = Date.now();
    const record = {
      state: 'pending',
      owner: String(owner),
      startedAt: now,
      expiresAt: now + duration,
    };
    this.entries.set(normalized, record);
    this._trim();
    return { acquired: true, record: safeClone(record) };
  }

  async complete(key, owner, value, ttlMs = this.ttlMs) {
    const current = await this.inspect(key);
    if (!current || current.state !== 'pending' || current.owner !== String(owner)) return false;
    const duration = Math.max(1_000, Number(ttlMs || this.ttlMs));
    this.entries.set(String(key), {
      state: 'fulfilled',
      value: safeClone(value),
      completedAt: Date.now(),
      expiresAt: Date.now() + duration,
    });
    return true;
  }

  async extend(key, owner, leaseMs = this.leaseMs) {
    const current = this.entries.get(String(key));
    if (!current || current.state !== 'pending' || current.owner !== String(owner)) return false;
    current.expiresAt = Date.now() + Math.max(1_000, Number(leaseMs || this.leaseMs));
    return true;
  }

  async release(key, owner) {
    const current = await this.inspect(key);
    if (!current || current.state !== 'pending' || current.owner !== String(owner)) return false;
    return this.entries.delete(String(key));
  }

  async delete(key) {
    return this.entries.delete(String(key));
  }

  _trim() {
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value);
    }
  }

  clear() {
    this.entries.clear();
  }

  snapshot() {
    return {
      type: 'memory',
      entries: this.entries.size,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      leaseMs: this.leaseMs,
    };
  }

  async close() {
    this.clear();
  }
}

export class IdempotencyManager {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.required = options.required === true;
    this.prefix = options.prefix || 'phone:';
    this.ttlMs = Math.max(1_000, Number(options.ttlMs || 24 * 60 * 60 * 1000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 120_000));
    this.pollMs = Math.max(5, Number(options.pollMs || 50));
    this.maxWaitMs = Math.max(this.pollMs, Number(options.maxWaitMs || 5 * 60_000));
    this.store = options.store || new MemoryIdempotencyStore(options);
    this.inflight = new Map();
    this.metrics = options.metrics || null;
  }

  async execute(key, operation, options = {}) {
    if (typeof operation !== 'function') throw new TypeError('Idempotency operation must be a function');
    if (!key) {
      if (this.required) {
        throw Object.assign(
          new Error('Phone idempotency key is required'),
          { code: 'PHONE_IDEMPOTENCY_KEY_REQUIRED' },
        );
      }
      return operation();
    }
    if (!this.enabled) return operation();

    const scoped = `${this.prefix}${String(key)}`;
    if (this.inflight.has(scoped)) {
      this.metrics?.recordIdempotencyHit?.();
      return this.inflight.get(scoped);
    }

    const promise = (async () => {
      const existing = await this._inspect(scoped);
      if (existing?.state === 'fulfilled') {
        this.metrics?.recordIdempotencyHit?.();
        return existing.value;
      }
      return this._executeReserved(scoped, operation, options);
    })().finally(() => this.inflight.delete(scoped));

    this.inflight.set(scoped, promise);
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
      await this.store.set(key, { state: 'fulfilled', value: safeClone(value) }, this.ttlMs);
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
        throw Object.assign(
          new Error('Timed out waiting for an in-progress idempotent phone operation'),
          { code: 'PHONE_IDEMPOTENCY_WAIT_TIMEOUT', retryable: true },
        );
      }

      const remainingLease = Number(record?.expiresAt || 0) - Date.now();
      await sleep(
        Math.max(5, Math.min(this.pollMs, remainingLease > 0 ? remainingLease : this.pollMs)),
        { signal: options.signal },
      );
    }

    const renewal = this._renewLease(key, owner);
    try {
      const value = await operation();
      let completed;
      try {
        completed = await this.store.complete(key, owner, value, this.ttlMs);
      } catch (commitError) {
        const record = await this._inspect(key).catch(() => null);
        if (record?.state === 'fulfilled') return record.value;
        throw commitError;
      }

      if (!completed) {
        const record = await this._inspect(key);
        if (record?.state === 'fulfilled') return record.value;
        throw Object.assign(
          new Error('Idempotency lease was lost before completion'),
          { code: 'PHONE_IDEMPOTENCY_LEASE_LOST', retryable: true },
        );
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

  clear() {
    return this.store.clear?.();
  }

  async close() {
    this.inflight.clear();
    await this.store.close?.();
  }
}

export default IdempotencyManager;
