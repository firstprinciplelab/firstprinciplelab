'use strict';

import { HttpCircuitOpenError } from '../errors/index.js';

export class CircuitBreaker {
  constructor(origin, options = {}) {
    this.origin = origin;
    this.options = {
      enabled: options.enabled === true,
      minimumRequests: Math.max(1, Number(options.minimumRequests) || 10),
      windowSize: Math.max(1, Number(options.windowSize) || 50),
      failureRate: Number(options.failureRate) || 0.5,
      slowRequestMs: Math.max(0, Number(options.slowRequestMs) || 5_000),
      slowRate: Number(options.slowRate) || 0.8,
      openMs: Math.max(1, Number(options.openMs) || 30_000),
      halfOpenMax: Math.max(1, Number(options.halfOpenMax) || 2),
    };
    this.state = 'closed';
    this.openedAt = 0;
    this.halfOpenActive = 0;
    this.outcomes = [];
    this.stats = { successes: 0, failures: 0, rejected: 0, opened: 0, halfOpened: 0, closed: 0 };
  }

  beforeRequest() {
    if (!this.options.enabled) return;
    if (this.state === 'open') {
      if (Date.now() - this.openedAt >= this.options.openMs) { this.state = 'half-open'; this.stats.halfOpened++; }
      else { this.stats.rejected++; throw new HttpCircuitOpenError(this.origin, { details: { retryAt: this.openedAt + this.options.openMs } }); }
    }
    if (this.state === 'half-open') {
      if (this.halfOpenActive >= this.options.halfOpenMax) { this.stats.rejected++; throw new HttpCircuitOpenError(this.origin, { code: 'HTTP_CIRCUIT_HALF_OPEN_LIMIT' }); }
      this.halfOpenActive++;
    }
  }

  recordSuccess(durationMs = 0) { this._record(false, durationMs); this.stats.successes++; if (this.state === 'half-open') this._close(); }
  recordFailure(durationMs = 0) { this._record(true, durationMs); this.stats.failures++; if (this.state === 'half-open') this._open(); else this._evaluate(); }

  _record(failed, durationMs) {
    if (!this.options.enabled) return;
    if (this.state === 'half-open' && this.halfOpenActive > 0) this.halfOpenActive--;
    this.outcomes.push({ failed, slow: durationMs >= this.options.slowRequestMs });
    if (this.outcomes.length > this.options.windowSize) this.outcomes.shift();
  }
  _evaluate() {
    if (this.outcomes.length < this.options.minimumRequests) return;
    const failures = this.outcomes.filter((outcome) => outcome.failed).length / this.outcomes.length;
    const slow = this.outcomes.filter((outcome) => outcome.slow).length / this.outcomes.length;
    if (failures >= this.options.failureRate || slow >= this.options.slowRate) this._open();
  }
  _open() { this.state = 'open'; this.openedAt = Date.now(); this.halfOpenActive = 0; this.stats.opened++; }
  _close() { this.state = 'closed'; this.openedAt = 0; this.halfOpenActive = 0; this.outcomes = []; this.stats.closed++; }
  forceOpen() { this._open(); }
  forceClose() { this._close(); }
  snapshot() { return { origin: this.origin, state: this.state, openedAt: this.openedAt, halfOpenActive: this.halfOpenActive, window: this.outcomes.length, stats: { ...this.stats } }; }
}

export class CircuitBreakerRegistry {
  constructor(options = {}) { this.options = options; this.breakers = new Map(); }
  get(origin) { let breaker = this.breakers.get(origin); if (!breaker) { breaker = new CircuitBreaker(origin, this.options); this.breakers.set(origin, breaker); } return breaker; }
  snapshot() {
    const entries = Object.fromEntries(Array.from(this.breakers, ([origin, breaker]) => [origin, breaker.snapshot()]));
    return { open: Object.values(entries).filter((entry) => entry.state === 'open').length, halfOpen: Object.values(entries).filter((entry) => entry.state === 'half-open').length, entries };
  }
}
