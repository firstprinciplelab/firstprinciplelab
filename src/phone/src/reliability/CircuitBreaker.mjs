'use strict';

import { CircuitOpenError } from '../errors/index.mjs';

export class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = Math.max(1, Number(options.failureThreshold) || 5);
    this.successThreshold = Math.max(1, Number(options.successThreshold) || 2);
    this.openMs = Math.max(100, Number(options.openMs) || 30_000);
    this.halfOpenMaxCalls = Math.max(1, Number(options.halfOpenMaxCalls) || 1);
    this.clock = options.clock || Date;
    this.state = 'closed'; this.failures = 0; this.successes = 0; this.openedAt = 0; this.halfOpenCalls = 0;
  }
  canRequest(provider = 'provider') {
    if (this.state === 'open') {
      if (this.clock.now() - this.openedAt >= this.openMs) { this.state = 'half-open'; this.halfOpenCalls = 0; this.successes = 0; }
      else throw new CircuitOpenError(provider, { details: { retryAfterMs: this.openMs - (this.clock.now() - this.openedAt) } });
    }
    if (this.state === 'half-open' && this.halfOpenCalls >= this.halfOpenMaxCalls) throw new CircuitOpenError(provider, { details: { halfOpen: true } });
    if (this.state === 'half-open') this.halfOpenCalls += 1;
    return true;
  }
  success() {
    if (this.state === 'half-open') { this.successes += 1; if (this.successes >= this.successThreshold) this.reset(); }
    else { this.failures = 0; }
  }
  failure(options = {}) {
    if (options.permanent && options.countPermanent !== true) return;
    this.failures += 1;
    if (this.state === 'half-open' || this.failures >= this.failureThreshold) { this.state = 'open'; this.openedAt = this.clock.now(); this.halfOpenCalls = 0; }
  }
  reset() { this.state = 'closed'; this.failures = 0; this.successes = 0; this.openedAt = 0; this.halfOpenCalls = 0; }
  snapshot() { return { state: this.state, failures: this.failures, successes: this.successes, openedAt: this.openedAt, openMs: this.openMs }; }
}

export default CircuitBreaker;
