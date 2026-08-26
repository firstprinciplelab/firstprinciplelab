'use strict';

import { RateLimitError, QueueOverflowError } from '../errors/index.mjs';
import { sleep } from '../support/utilities.mjs';
import { MemoryRateLimitStore } from './MemoryRateLimitStore.mjs';

export class RateLimiter {
  constructor(options = {}, intervalArg = undefined) {
    if (typeof options === 'number') options = { limit: options, intervalMs: intervalArg };
    this.limit = Math.max(1, Number(options.limit) || 60);
    this.intervalMs = Math.max(1, Number(options.intervalMs ?? options.interval) || 60_000);
    this.maxWaitMs = Math.max(0, Number(options.maxWaitMs) || 0);
    this.maxPending = Math.max(0, Number(options.maxPending) || 10_000);
    this.key = options.key || 'global';
    this.store = options.store || new MemoryRateLimitStore(options.memory || {});
    this.pending = 0; this.closed = false;
  }
  async schedule(options = {}) {
    if (this.closed) throw new RateLimitError('Phone rate limiter is closed', { retryable: true });
    if (this.pending >= this.maxPending) throw new QueueOverflowError('Phone rate-limit waiting queue is full');
    const started = Date.now(); this.pending += 1;
    try {
      while (true) {
        const result = await this.store.acquire(options.key || this.key, { limit: options.limit || this.limit, intervalMs: options.intervalMs || this.intervalMs, now: Date.now() });
        if (result.allowed) return result;
        if (options.wait === false) throw new RateLimitError('Phone delivery is rate limited', { details: result });
        if (this.maxWaitMs && Date.now() - started + result.retryAfterMs > this.maxWaitMs) throw new RateLimitError('Phone delivery rate-limit wait exceeded', { details: result });
        options.onWait?.(result);
        await sleep(result.retryAfterMs, options.signal);
      }
    } finally { this.pending = Math.max(0, this.pending - 1); }
  }
  snapshot() { return { limit: this.limit, intervalMs: this.intervalMs, pending: this.pending, maxPending: this.maxPending, store: this.store.snapshot?.() || null }; }
  close() { this.closed = true; this.store.close?.(); }
}
export default RateLimiter;
