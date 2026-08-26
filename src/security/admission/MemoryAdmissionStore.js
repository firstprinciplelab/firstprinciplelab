'use strict';

import { boundedNumber, nowMs } from '../support/safe.js';

/**
 * Bounded process-local token bucket store.
 *
 * Cardinality exhaustion never resets an actively constrained principal. When
 * capacity is reached the store first removes expired rows, then evicts only a
 * cold fully-refilled bucket. If no safe candidate exists, the new principal is
 * denied until capacity becomes available.
 */
export class MemoryAdmissionStore {
  constructor(options = {}) {
    this.name = options.name || 'memory-admission';
    this.distributed = false;
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 100_000);
    this.pruneIntervalMs = Math.max(1_000, Number(options.pruneIntervalMs) || 30_000);
    this.evictionScanLimit = Math.max(16, Number(options.evictionScanLimit) || 512);
    this.clock = options.clock || Date;
    this.entries = new Map();
    this.lastPruneAt = 0;
    this.stats = { consumed: 0, allowed: 0, denied: 0, evicted: 0, capacityDenied: 0, pruned: 0 };
  }

  async consume(key, options = {}) {
    const now = nowMs(this.clock);
    this.prune(now);
    const capacity = boundedNumber(options.capacity, 1, 0.000001, 1_000_000_000);
    const refillPerSecond = boundedNumber(options.refillPerSecond, 0, 0, 1_000_000_000);
    const cost = boundedNumber(options.cost, 1, 0.000001, 1_000_000_000);
    const ttlMs = Math.max(1_000, Number(options.ttlMs) || Math.ceil((capacity / Math.max(refillPerSecond, 0.000001)) * 2_000));
    let state = this.entries.get(key);
    if (!state) {
      if (this.entries.size >= this.maxEntries) {
        this.prune(now, true);
        if (this.entries.size >= this.maxEntries && !this.evictCold(now)) {
          this.stats.consumed++;
          this.stats.denied++;
          this.stats.capacityDenied++;
          return {
            allowed: false,
            remaining: 0,
            capacity,
            cost,
            retryAfterMs: Math.max(1_000, Math.min(ttlMs, this.pruneIntervalMs)),
            resetAt: new Date(now + Math.max(1_000, Math.min(ttlMs, this.pruneIntervalMs))).toISOString(),
            distributed: false,
            reason: 'store-capacity',
          };
        }
      }
      state = { tokens: capacity, capacity, refillPerSecond, updatedAt: now, expiresAt: now + ttlMs, denied: 0 };
    }
    const elapsed = Math.max(0, now - state.updatedAt);
    const tokens = Math.min(capacity, state.tokens + (elapsed / 1000) * refillPerSecond);
    const allowed = tokens >= cost;
    state.tokens = allowed ? tokens - cost : tokens;
    state.capacity = capacity;
    state.refillPerSecond = refillPerSecond;
    state.updatedAt = now;
    state.expiresAt = now + ttlMs;
    if (!allowed) state.denied++;
    this.entries.delete(key);
    this.entries.set(key, state);
    this.stats.consumed++;
    this.stats[allowed ? 'allowed' : 'denied']++;
    const deficit = allowed ? 0 : Math.max(0, cost - tokens);
    const retryAfterMs = refillPerSecond > 0 ? Math.ceil((deficit / refillPerSecond) * 1000) : ttlMs;
    return {
      allowed,
      remaining: Math.max(0, state.tokens),
      capacity,
      cost,
      retryAfterMs,
      resetAt: new Date(now + (refillPerSecond > 0 ? Math.ceil(((capacity - state.tokens) / refillPerSecond) * 1000) : ttlMs)).toISOString(),
      distributed: false,
    };
  }

  async reset(key) { return this.entries.delete(String(key)); }

  prune(now = nowMs(this.clock), force = false) {
    if (!force && now - this.lastPruneAt < this.pruneIntervalMs) return 0;
    this.lastPruneAt = now;
    let count = 0;
    for (const [key, state] of this.entries) {
      if (state.expiresAt <= now) {
        this.entries.delete(key);
        count++;
      }
    }
    this.stats.pruned += count;
    return count;
  }

  evictCold(now = nowMs(this.clock)) {
    let candidate = null;
    let scanned = 0;
    for (const [key, state] of this.entries) {
      if (++scanned > this.evictionScanLimit) break;
      const elapsed = Math.max(0, now - state.updatedAt);
      const refilled = Math.min(
        Number(state.capacity) || 0,
        Number(state.tokens) + (elapsed / 1000) * (Number(state.refillPerSecond) || 0),
      );
      const cold = state.denied === 0 && refilled >= (Number(state.capacity) || 0);
      if (!cold) continue;
      if (!candidate || state.updatedAt < candidate.state.updatedAt) candidate = { key, state };
    }
    if (!candidate) return false;
    this.entries.delete(candidate.key);
    this.stats.evicted++;
    return true;
  }

  health() {
    const saturated = this.entries.size >= this.maxEntries;
    return {
      ok: !saturated || this.stats.capacityDenied === 0,
      ready: !saturated || this.stats.capacityDenied === 0,
      live: true,
      name: this.name,
      distributed: false,
      entries: this.entries.size,
      saturated,
      stats: { ...this.stats },
    };
  }

  snapshot() { return { name: this.name, distributed: false, entries: this.entries.size, maxEntries: this.maxEntries, evictionScanLimit: this.evictionScanLimit, stats: { ...this.stats } }; }
  async close() { this.entries.clear(); }
}

export default MemoryAdmissionStore;
