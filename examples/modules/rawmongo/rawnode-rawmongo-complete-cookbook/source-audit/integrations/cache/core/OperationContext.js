'use strict';

import { CacheOperationAbortedError, CacheOperationTimeoutError } from '../errors.js';
import { parseDurationMs } from '../support/duration.js';

export class CacheOperationContext {
  constructor(options = {}, defaults = {}) {
    this.operation = options.operation || defaults.operation || null;
    this.store = options.store || defaults.store || null;
    this.startedAt = Date.now();
    this.timeoutMs = options.timeoutMs == null
      ? parseDurationMs(defaults.timeoutMs ?? 0, 0, { numberUnit: 'ms' })
      : parseDurationMs(options.timeoutMs, 0, { numberUnit: 'ms' });
    this.deadlineAt = options.deadlineAt || (this.timeoutMs > 0 ? this.startedAt + this.timeoutMs : 0);
    this.signal = options.signal || defaults.signal || null;
    this.consistency = options.consistency || defaults.consistency || 'eventual';
    this.metadata = Object.freeze({ ...(defaults.metadata || {}), ...(options.metadata || {}) });
  }

  get remainingMs() {
    return this.deadlineAt > 0 ? Math.max(0, this.deadlineAt - Date.now()) : Infinity;
  }

  throwIfAborted() {
    if (this.signal?.aborted) {
      const reason = this.signal.reason;
      if (reason instanceof Error) throw reason;
      throw new CacheOperationAbortedError('Cache operation was aborted.', {
        operation: this.operation,
        store: this.store,
        details: { reason: reason ?? null },
      });
    }
    if (this.deadlineAt > 0 && Date.now() >= this.deadlineAt) {
      throw new CacheOperationTimeoutError('Cache operation exceeded its deadline.', {
        operation: this.operation,
        store: this.store,
        details: { timeoutMs: this.timeoutMs },
      });
    }
  }

  child(overrides = {}) {
    return new CacheOperationContext({
      operation: overrides.operation || this.operation,
      store: overrides.store || this.store,
      deadlineAt: overrides.deadlineAt || this.deadlineAt,
      signal: overrides.signal || this.signal,
      consistency: overrides.consistency || this.consistency,
      metadata: { ...this.metadata, ...(overrides.metadata || {}) },
    });
  }
}

export default CacheOperationContext;
