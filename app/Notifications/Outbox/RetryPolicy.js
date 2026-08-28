'use strict';

export class RetryPolicy {
  constructor(options = {}) {
    this.maxAttempts = Math.max(1, Number(options.maxAttempts) || 8);
    this.baseDelayMs = Math.max(1, Number(options.baseDelayMs) || 1_000);
    this.maxDelayMs = Math.max(this.baseDelayMs, Number(options.maxDelayMs) || 15 * 60_000);
    this.jitter = Math.max(0, Math.min(1, Number(options.jitter) || 0.2));
    this.random = typeof options.random === 'function' ? options.random : Math.random;
  }

  exhausted(attempts) { return Number(attempts) >= this.maxAttempts; }

  delay(attempts) {
    const exponent = Math.max(0, Number(attempts) - 1);
    const base = Math.min(this.maxDelayMs, this.baseDelayMs * (2 ** exponent));
    const spread = base * this.jitter;
    return Math.max(1, Math.round(base - spread + this.random() * spread * 2));
  }

  nextAttemptAt(attempts, now = Date.now()) {
    return new Date(Number(now) + this.delay(attempts)).toISOString();
  }
}

export default RetryPolicy;
