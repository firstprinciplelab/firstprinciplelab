'use strict';

export class ReconnectPolicy {
  constructor(options = {}) {
    const enabled = options === true || (options && options.enabled === true);
    const source = options === true ? {} : (options || {});
    this.enabled = enabled;
    this.minDelayMs = Math.max(0, Number(source.minDelayMs) || 250);
    this.maxDelayMs = Math.max(this.minDelayMs, Number(source.maxDelayMs) || 30_000);
    this.factor = Math.max(1, Number(source.factor) || 2);
    this.jitter = Math.min(1, Math.max(0, Number(source.jitter) || 0.2));
    this.maxAttempts = source.maxAttempts == null ? Infinity : Math.max(0, Number(source.maxAttempts) || 0);
  }

  delay(attempt) {
    const base = Math.min(this.maxDelayMs, this.minDelayMs * (this.factor ** Math.max(0, attempt - 1)));
    if (!this.jitter) return Math.round(base);
    const spread = base * this.jitter;
    return Math.max(0, Math.round(base - spread + Math.random() * spread * 2));
  }

  allows(attempt) {
    return this.enabled && attempt <= this.maxAttempts;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      minDelayMs: this.minDelayMs,
      maxDelayMs: this.maxDelayMs,
      factor: this.factor,
      jitter: this.jitter,
      maxAttempts: Number.isFinite(this.maxAttempts) ? this.maxAttempts : null,
    };
  }
}

export default ReconnectPolicy;
