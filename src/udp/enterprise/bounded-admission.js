import { UdpErrorCode } from './errors.js';

function finitePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new TypeError(`${name} must be > 0`);
  return value;
}

/**
 * A token-bucket admission table whose maintenance work is strictly bounded per
 * call. It never performs a full table sweep from a packet receive callback.
 */
export class BoundedAdmissionController {
  #entries = new Map();
  #maxEntries;
  #ttlMs;
  #ratePerSecond;
  #burst;
  #cleanupBudget;
  #cursor = null;
  #stats = {
    accepted: 0,
    rateRejected: 0,
    capacityRejected: 0,
    expired: 0,
    evicted: 0,
    cleanupVisited: 0,
  };

  constructor({
    maxEntries = 65_536,
    ttlMs = 60_000,
    ratePerSecond = 200,
    burst = 400,
    cleanupBudget = 16,
  } = {}) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
      throw new TypeError('maxEntries must be a positive safe integer');
    }
    if (!Number.isSafeInteger(cleanupBudget) || cleanupBudget < 1) {
      throw new TypeError('cleanupBudget must be a positive safe integer');
    }
    this.#maxEntries = maxEntries;
    this.#ttlMs = finitePositive(ttlMs, 'ttlMs');
    this.#ratePerSecond = finitePositive(ratePerSecond, 'ratePerSecond');
    this.#burst = finitePositive(burst, 'burst');
    this.#cleanupBudget = cleanupBudget;
  }

  get size() { return this.#entries.size; }
  get maxEntries() { return this.#maxEntries; }

  snapshot() {
    return Object.freeze({
      size: this.#entries.size,
      maxEntries: this.#maxEntries,
      ...this.#stats,
    });
  }

  check(key, { cost = 1, now = Date.now() } = {}) {
    if (key === undefined || key === null || key === '') {
      throw new TypeError('key is required');
    }
    finitePositive(cost, 'cost');
    if (!Number.isFinite(now)) throw new TypeError('now must be finite');

    this.sweep(now, this.#cleanupBudget);
    let entry = this.#entries.get(key);

    if (!entry) {
      if (this.#entries.size >= this.#maxEntries) {
        // One bounded LRU eviction is permitted; never scan the table here.
        const oldest = this.#entries.keys().next();
        if (!oldest.done) {
          this.#entries.delete(oldest.value);
          this.#stats.evicted += 1;
        }
      }
      if (this.#entries.size >= this.#maxEntries) {
        this.#stats.capacityRejected += 1;
        return Object.freeze({
          accepted: false,
          code: UdpErrorCode.ADMISSION_REJECTED,
          reason: 'capacity',
          retryAfterMs: this.#ttlMs,
        });
      }
      entry = { tokens: this.#burst, updatedAt: now, expiresAt: now + this.#ttlMs };
    } else {
      const elapsedSeconds = Math.max(0, now - entry.updatedAt) / 1000;
      entry.tokens = Math.min(this.#burst, entry.tokens + elapsedSeconds * this.#ratePerSecond);
      entry.updatedAt = now;
      entry.expiresAt = now + this.#ttlMs;
      // Refresh insertion order to keep capacity eviction approximately LRU.
      this.#entries.delete(key);
    }

    if (entry.tokens < cost) {
      this.#entries.set(key, entry);
      this.#stats.rateRejected += 1;
      const deficit = cost - entry.tokens;
      return Object.freeze({
        accepted: false,
        code: UdpErrorCode.ADMISSION_REJECTED,
        reason: 'rate',
        retryAfterMs: Math.ceil((deficit / this.#ratePerSecond) * 1000),
      });
    }

    entry.tokens -= cost;
    this.#entries.set(key, entry);
    this.#stats.accepted += 1;
    return Object.freeze({
      accepted: true,
      code: null,
      reason: null,
      remaining: entry.tokens,
      retryAfterMs: 0,
    });
  }

  sweep(now = Date.now(), budget = this.#cleanupBudget) {
    if (!Number.isSafeInteger(budget) || budget < 0) {
      throw new TypeError('budget must be a non-negative safe integer');
    }
    if (budget === 0 || this.#entries.size === 0) return 0;

    let removed = 0;
    let visited = 0;
    if (!this.#cursor) this.#cursor = this.#entries.entries();

    while (visited < budget) {
      let next = this.#cursor.next();
      if (next.done) {
        this.#cursor = this.#entries.entries();
        next = this.#cursor.next();
        if (next.done) break;
      }
      const [key, entry] = next.value;
      visited += 1;
      if (entry.expiresAt <= now) {
        this.#entries.delete(key);
        removed += 1;
        this.#stats.expired += 1;
      }
    }
    this.#stats.cleanupVisited += visited;
    return removed;
  }

  delete(key) { return this.#entries.delete(key); }

  clear() {
    const count = this.#entries.size;
    this.#entries.clear();
    this.#cursor = null;
    return count;
  }
}
