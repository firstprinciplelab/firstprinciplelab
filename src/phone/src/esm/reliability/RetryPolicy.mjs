
'use strict';

import { sleep } from '../support/utilities.mjs';

export class RetryPolicy {
  constructor(options = {}, profile = {}) {
    this.attempts = Math.max(1, Number(options.attempts || options.maxAttempts || 3));
    this.delay = Math.max(0, Number(options.delay ?? options.baseDelayMs ?? 1000));
    this.maxDelayMs = Math.max(this.delay, Number(options.maxDelayMs || 30_000));
    this.strategy = options.strategy || profile.retryStrategy || 'exponential';
    this.jitter = options.jitter ?? (profile.name === 'v1' ? 0 : 0.2);
    this.maxElapsedMs = Math.max(0, Number(options.maxElapsedMs || 0));
    this.profile = profile;
  }

  shouldRetry(error, attempt, elapsedMs = 0) {
    if (attempt >= this.attempts) return false;
    if (this.maxElapsedMs > 0 && elapsedMs >= this.maxElapsedMs) return false;
    if (error?.ambiguous && this.profile.retryAmbiguous !== true) return false;
    if (this.profile.retryAllErrors === true) return true;
    return error?.retryable === true;
  }

  delayFor(attempt, error = null, previousDelay = this.delay) {
    if (Number.isFinite(error?.retryAfterMs) && error.retryAfterMs >= 0) return Math.min(this.maxDelayMs, error.retryAfterMs);
    let value;
    if (this.strategy === 'linear') value = this.delay * attempt;
    else if (this.strategy === 'decorrelated') value = Math.min(this.maxDelayMs, this.delay + Math.random() * Math.max(this.delay, previousDelay * 3 - this.delay));
    else value = Math.min(this.maxDelayMs, this.delay * (2 ** Math.max(0, attempt - 1)));
    if (this.jitter > 0) {
      const spread = value * Math.min(1, Math.max(0, Number(this.jitter)));
      value = value - spread + Math.random() * spread * 2;
    }
    return Math.max(0, Math.round(value));
  }

  async wait(attempt, error, options = {}) {
    const delay = this.delayFor(attempt, error, options.previousDelay);
    await sleep(delay, { signal: options.signal });
    return delay;
  }
}

export default RetryPolicy;
