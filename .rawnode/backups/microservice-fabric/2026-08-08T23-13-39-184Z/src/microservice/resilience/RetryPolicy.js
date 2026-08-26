'use strict';

import { sleep } from '../support/safe.js';
import { DeliveryState, writeWasAttempted } from '../delivery/DeliveryState.js';
import { RetryBudget } from './RetryBudget.js';

export class RetryPolicy {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxAttempts = Math.max(1, Number(options.maxAttempts ?? 3));
    this.baseDelayMs = Math.max(0, Number(options.baseDelayMs ?? 25));
    this.maxDelayMs = Math.max(this.baseDelayMs, Number(options.maxDelayMs ?? 1_000));
    this.jitter = Math.max(0, Math.min(1, Number(options.jitter ?? 0.2)));
    this.budget = options.budget instanceof RetryBudget
      ? options.budget
      : new RetryBudget(options.budget || {});
  }

  canRetry(error, context = {}) {
    if (!this.enabled || context.attempt >= (context.maxAttempts || this.maxAttempts)) return false;
    if (
      error?.retryable !== true &&
      ![
        'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN',
        'MICROSERVICE_CIRCUIT_OPEN', 'MICROSERVICE_BULKHEAD_REJECTED',
        'MICROSERVICE_NOT_FOUND', 'MICROSERVICE_NO_SELECTABLE_ENDPOINTS',
      ].includes(error?.code)
    ) return false;

    if (context.idempotent !== true) {
      const delivery = error?.delivery || null;
      if (delivery && delivery !== DeliveryState.NOT_ADMITTED) return false;
      if (writeWasAttempted(error)) return false;
    }

    return this.budget.take(1);
  }

  delay(attempt) {
    const exponential = Math.min(
      this.maxDelayMs,
      this.baseDelayMs * (2 ** Math.max(0, attempt - 1)),
    );
    const variance = exponential * this.jitter;
    return Math.max(
      0,
      Math.floor(exponential - variance + Math.random() * variance * 2),
    );
  }

  async wait(attempt, options = {}) {
    const remaining = Number(options.remainingMs ?? Number.MAX_SAFE_INTEGER);
    const delayMs = Math.min(this.delay(attempt), Math.max(0, remaining));
    if (delayMs > 0) {
      // A foreground RPC awaiting a retry must keep the process alive. Only
      // explicit background callers may opt out with { ref: false }.
      await sleep(delayMs, { signal: options.signal, ref: options.ref !== false });
    }
    return delayMs;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      maxAttempts: this.maxAttempts,
      baseDelayMs: this.baseDelayMs,
      maxDelayMs: this.maxDelayMs,
      jitter: this.jitter,
      budget: this.budget.snapshot(),
    };
  }
}

export default RetryPolicy;
