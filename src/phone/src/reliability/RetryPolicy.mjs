'use strict';

import { sleep } from '../support/utilities.mjs';
import { ErrorClassifier } from './ErrorClassifier.mjs';

export class RetryPolicy {
  constructor(options = {}) {
    this.attempts = Math.max(1, Number(options.attempts) || 3);
    this.baseDelayMs = Math.max(0, Number(options.baseDelayMs ?? options.delay) || 1000);
    this.maxDelayMs = Math.max(this.baseDelayMs, Number(options.maxDelayMs) || 30_000);
    this.factor = Math.max(1, Number(options.factor) || 2);
    this.jitter = Math.max(0, Math.min(1, Number(options.jitter ?? 0.2)));
    this.strategy = options.strategy || 'exponential';
    this.maxElapsedMs = Math.max(0, Number(options.maxElapsedMs) || 0);
    this.classifier = options.classifier || new ErrorClassifier({ mode: options.classification || 'safe' });
    this.random = options.random || Math.random;
  }

  delayFor(attempt, previousDelay = this.baseDelayMs) {
    let delay;
    if (this.strategy === 'linear') delay = this.baseDelayMs * attempt;
    else if (this.strategy === 'decorrelated') delay = Math.min(this.maxDelayMs, this.baseDelayMs + this.random() * Math.max(this.baseDelayMs, previousDelay * 3 - this.baseDelayMs));
    else delay = Math.min(this.maxDelayMs, this.baseDelayMs * (this.factor ** Math.max(0, attempt - 1)));
    if (this.jitter > 0 && this.strategy !== 'decorrelated') delay *= 1 - this.jitter + this.random() * this.jitter * 2;
    return Math.max(0, Math.round(delay));
  }

  async execute(operation, context = {}) {
    const started = Date.now(); const attempts = []; let previousDelay = this.baseDelayMs;
    for (let number = 1; number <= this.attempts; number++) {
      const attemptStarted = Date.now();
      try {
        const value = await operation({ attempt: number, signal: context.signal });
        attempts.push({ attempt: number, success: true, durationMs: Date.now() - attemptStarted });
        return { value, attempts };
      } catch (error) {
        const classification = this.classifier.classify(error);
        attempts.push({ attempt: number, success: false, durationMs: Date.now() - attemptStarted, code: error?.code || null, message: error?.message || String(error), ...classification });
        const elapsed = Date.now() - started;
        if (!classification.retryable || number >= this.attempts || (this.maxElapsedMs && elapsed >= this.maxElapsedMs)) {
          error.retryAttempts = attempts;
          throw error;
        }
        let delay = classification.retryAfterMs ?? this.delayFor(number, previousDelay);
        previousDelay = delay;
        if (this.maxElapsedMs) delay = Math.min(delay, Math.max(0, this.maxElapsedMs - elapsed));
        context.onRetry?.({ error, attempt: number, delayMs: delay, classification });
        await sleep(delay, context.signal);
      }
    }
    throw new Error('Retry policy exhausted unexpectedly');
  }
}

export default RetryPolicy;
