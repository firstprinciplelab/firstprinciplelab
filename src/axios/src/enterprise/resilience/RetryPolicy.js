'use strict';

import { parseRetryAfter } from '../support/duration.js';
import { bodyMayHaveExecuted } from '../operation/DeliveryState.js';

export class RetryPolicy {
  constructor(options = {}) {
    this.options = {
      enabled: options.enabled !== false,
      maxAttempts: Math.max(1, Number(options.maxAttempts) || 3),
      baseDelayMs: Math.max(0, Number(options.baseDelayMs) || 100),
      maxDelayMs: Math.max(0, Number(options.maxDelayMs) || 5_000),
      jitter: options.jitter || 'full',
      honorRetryAfter: options.honorRetryAfter !== false,
      methods: new Set((options.methods || ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']).map((value) => String(value).toUpperCase())),
      statuses: new Set((options.statuses || []).map(Number)),
      codes: new Set((options.codes || []).map(String)),
      retryNonIdempotentWithKey: options.retryNonIdempotentWithKey !== false,
    };
  }

  classify({ request, response, error, attempt, delivery, replayable }) {
    if (!this.options.enabled || attempt >= this.options.maxAttempts) return { retry: false, reason: 'attempt-limit' };
    const method = request.method.toUpperCase();
    const idempotencyKey = request.headers?.get?.('idempotency-key') || request.headers?.get?.('x-idempotency-key');
    const methodAllowed = this.options.methods.has(method) || (this.options.retryNonIdempotentWithKey && !!idempotencyKey);
    if (!methodAllowed) return { retry: false, reason: 'method-not-retryable' };
    if (!replayable && bodyMayHaveExecuted(delivery)) return { retry: false, reason: 'body-not-replayable' };
    if (response && this.options.statuses.has(Number(response.status))) {
      return { retry: true, reason: `status-${response.status}`, delayMs: this.delay(attempt, response.headers?.get?.('retry-after')) };
    }
    const code = error?.code;
    if (error?.retryable === true || this.options.codes.has(String(code))) {
      return { retry: true, reason: code || 'retryable-error', delayMs: this.delay(attempt, error?.response?.headers?.get?.('retry-after')) };
    }
    return { retry: false, reason: 'not-classified' };
  }

  delay(attempt, retryAfter = null) {
    if (this.options.honorRetryAfter) {
      const value = parseRetryAfter(retryAfter);
      if (value != null) return Math.min(value, this.options.maxDelayMs || value);
    }
    const ceiling = Math.min(this.options.maxDelayMs, this.options.baseDelayMs * (2 ** Math.max(0, attempt - 1)));
    if (this.options.jitter === 'none') return ceiling;
    if (this.options.jitter === 'equal') return Math.floor(ceiling / 2 + Math.random() * ceiling / 2);
    return Math.floor(Math.random() * Math.max(1, ceiling));
  }
}
