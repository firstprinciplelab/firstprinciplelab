'use strict';

import { CircuitOpenError } from '../errors/PaymentError.mjs';

export class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = Math.max(1, Number(options.failureThreshold ?? 5));
    this.resetTimeoutMs = Math.max(1, Number(options.resetTimeoutMs ?? 15_000));
    this.halfOpenMaxCalls = Math.max(1, Number(options.halfOpenMaxCalls ?? 1));
    this.classifier = options.classifier || ((error) => error?.retryable === true || Number(error?.status || error?.statusCode) >= 500);
    this.clock = options.clock || Date;
    this.state = 'closed';
    this.failures = 0;
    this.openedAt = 0;
    this.halfOpenCalls = 0;
    this.lastError = null;
  }

  async execute(callback, context = {}) {
    this.#refresh();
    if (this.state === 'open' || (this.state === 'half-open' && this.halfOpenCalls >= this.halfOpenMaxCalls)) {
      throw new CircuitOpenError(`Payment circuit [${context.key || 'default'}] is open.`, { provider: context.provider, operation: context.operation, details: this.snapshot() });
    }
    if (this.state === 'half-open') this.halfOpenCalls++;
    try {
      const value = await callback();
      this.#success();
      return value;
    } catch (error) {
      if (this.classifier(error, context)) this.#failure(error);
      throw error;
    } finally {
      if (this.state === 'half-open' && this.halfOpenCalls > 0) this.halfOpenCalls--;
    }
  }

  #refresh() {
    if (this.state === 'open' && this.clock.now() - this.openedAt >= this.resetTimeoutMs) {
      this.state = 'half-open';
      this.halfOpenCalls = 0;
    }
  }
  #success() { this.state = 'closed'; this.failures = 0; this.openedAt = 0; this.lastError = null; }
  #failure(error) {
    this.failures++;
    this.lastError = { code: error?.code || null, message: error?.message || String(error), at: this.clock.now() };
    if (this.state === 'half-open' || this.failures >= this.failureThreshold) { this.state = 'open'; this.openedAt = this.clock.now(); }
  }
  snapshot() { this.#refresh(); return { state: this.state, failures: this.failures, openedAt: this.openedAt || null, halfOpenCalls: this.halfOpenCalls, lastError: this.lastError }; }
  reset() { this.#success(); }
}

export class CircuitBreakerRegistry {
  constructor(options = {}) { this.options = options; this.breakers = new Map(); }
  get(key) { const normalized = String(key || 'default'); if (!this.breakers.has(normalized)) this.breakers.set(normalized, new CircuitBreaker(this.options)); return this.breakers.get(normalized); }
  snapshot() { return Object.fromEntries(Array.from(this.breakers, ([key, breaker]) => [key, breaker.snapshot()])); }
  clear() { this.breakers.clear(); }
}

export default CircuitBreaker;
