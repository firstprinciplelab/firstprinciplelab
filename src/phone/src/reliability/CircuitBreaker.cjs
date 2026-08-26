"use strict";

const { CircuitOpenError } = require('../errors/index.cjs');

class CircuitBreaker {
  constructor(provider, options = {}) {
    this.provider = provider;
    this.options = { enabled: true, failureThreshold: 5, openMs: 30_000, halfOpenMax: 1, ...options };
    this.state = 'closed';
    this.failures = 0;
    this.openedAt = 0;
    this.halfOpenActive = 0;
    this.lastError = null;
  }

  beforeRequest() {
    if (this.options.enabled === false) return;
    if (this.state === 'open') {
      if (Date.now() - this.openedAt >= this.options.openMs) this.state = 'half-open';
      else throw new CircuitOpenError(this.provider, { details: { retryAfterMs: this.options.openMs - (Date.now() - this.openedAt) } });
    }
    if (this.state === 'half-open') {
      if (this.halfOpenActive >= this.options.halfOpenMax) throw new CircuitOpenError(this.provider);
      this.halfOpenActive++;
    }
  }

  success() {
    this.state = 'closed';
    this.failures = 0;
    this.openedAt = 0;
    this.halfOpenActive = 0;
    this.lastError = null;
  }

  failure(error, classification = {}) {
    this.lastError = { code: error?.code || null, message: error?.message || String(error), at: Date.now() };
    if (this.state === 'half-open') this.halfOpenActive = Math.max(0, this.halfOpenActive - 1);
    if (classification.retryable !== true && classification.classification !== 'provider_unavailable') return;
    this.failures++;
    if (this.state === 'half-open' || this.failures >= this.options.failureThreshold) {
      this.state = 'open';
      this.openedAt = Date.now();
      this.halfOpenActive = 0;
    }
  }

  snapshot() {
    return { provider: this.provider, state: this.state, failures: this.failures, openedAt: this.openedAt || null, lastError: this.lastError };
  }
}

module.exports = { CircuitBreaker };
