'use strict';

import { CircuitOpenError } from '../errors/MicroserviceError.js';

/**
 * Constant-time rolling-window circuit breaker.
 *
 * The original implementation retained every sample and repeatedly filtered the
 * complete window. That is correct but turns the request hot path into O(n).
 * This implementation uses fixed time buckets and running totals, so allow()
 * and record() remain O(1) regardless of request volume.
 */
export class CircuitBreaker {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.minimumRequests = Math.max(1, Number(options.minimumRequests) || 20);
    this.failureThreshold = clamp(options.failureThreshold, 0.5);
    this.slowThresholdMs = Math.max(0, Number(options.slowThresholdMs ?? 2_000));
    this.slowThreshold = clamp(options.slowThreshold, 0.5);
    this.windowMs = Math.max(1, Number(options.windowMs) || 30_000);
    this.openMs = Math.max(1, Number(options.openMs) || 10_000);
    this.halfOpenMaxCalls = Math.max(1, Number(options.halfOpenMaxCalls) || 3);
    this.bucketCount = Math.max(2, Math.min(256, Number(options.bucketCount) || 20));
    this.bucketMs = Math.max(1, Math.ceil(this.windowMs / this.bucketCount));

    this.state = 'closed';
    this.openedAt = 0;
    this.halfOpenCalls = 0;

    this._epochs = new Float64Array(this.bucketCount);
    this._requests = new Uint32Array(this.bucketCount);
    this._failures = new Uint32Array(this.bucketCount);
    this._slow = new Uint32Array(this.bucketCount);
    this._currentEpoch = -1;
    this._totalRequests = 0;
    this._totalFailures = 0;
    this._totalSlow = 0;

    this.stats = {
      accepted: 0,
      rejected: 0,
      opened: 0,
      halfOpened: 0,
      closed: 0,
    };
  }

  allow(now = Date.now()) {
    if (!this.enabled) return true;
    this._advance(now);

    if (this.state === 'open') {
      if (now - this.openedAt >= this.openMs) {
        this.state = 'half-open';
        this.halfOpenCalls = 0;
        this.stats.halfOpened++;
      } else {
        this.stats.rejected++;
        throw new CircuitOpenError();
      }
    }

    if (this.state === 'half-open') {
      if (this.halfOpenCalls >= this.halfOpenMaxCalls) {
        this.stats.rejected++;
        throw new CircuitOpenError(
          'Microservice circuit is half-open and probe capacity is exhausted.',
        );
      }
      this.halfOpenCalls++;
    }

    this.stats.accepted++;
    return true;
  }

  record(result = {}, now = Date.now()) {
    const ok = result.ok !== false;
    const slow = Number(result.durationMs || 0) >= this.slowThresholdMs;

    if (this.state === 'half-open') {
      this.halfOpenCalls = Math.max(0, this.halfOpenCalls - 1);
      if (ok && !slow) this.close();
      else this.open(now);
      return;
    }

    this._advance(now);
    const index = this._index(this._currentEpoch);
    this._requests[index]++;
    this._totalRequests++;
    if (!ok) {
      this._failures[index]++;
      this._totalFailures++;
    }
    if (slow) {
      this._slow[index]++;
      this._totalSlow++;
    }

    if (this._totalRequests < this.minimumRequests) return;
    if (
      this._totalFailures / this._totalRequests >= this.failureThreshold ||
      this._totalSlow / this._totalRequests >= this.slowThreshold
    ) {
      this.open(now);
    }
  }

  open(now = Date.now()) {
    if (this.state !== 'open') this.stats.opened++;
    this.state = 'open';
    this.openedAt = now;
  }

  close() {
    if (this.state !== 'closed') this.stats.closed++;
    this.state = 'closed';
    this.openedAt = 0;
    this.halfOpenCalls = 0;
    this._resetWindow();
  }

  snapshot(now = Date.now()) {
    this._advance(now);
    return {
      enabled: this.enabled,
      state: this.state,
      sampleCount: this._totalRequests,
      failureCount: this._totalFailures,
      slowCount: this._totalSlow,
      failureRate: this._totalRequests ? this._totalFailures / this._totalRequests : 0,
      slowRate: this._totalRequests ? this._totalSlow / this._totalRequests : 0,
      windowMs: this.windowMs,
      bucketCount: this.bucketCount,
      openedAt: this.openedAt,
      halfOpenCalls: this.halfOpenCalls,
      stats: { ...this.stats },
    };
  }

  _advance(now) {
    const epoch = Math.floor(now / this.bucketMs);
    if (this._currentEpoch === epoch) return;

    if (
      this._currentEpoch < 0 ||
      epoch < this._currentEpoch ||
      epoch - this._currentEpoch >= this.bucketCount
    ) {
      this._resetWindow();
      this._currentEpoch = epoch;
      this._epochs[this._index(epoch)] = epoch;
      return;
    }

    for (let next = this._currentEpoch + 1; next <= epoch; next++) {
      const index = this._index(next);
      this._removeBucket(index);
      this._epochs[index] = next;
    }
    this._currentEpoch = epoch;
  }

  _removeBucket(index) {
    this._totalRequests -= this._requests[index];
    this._totalFailures -= this._failures[index];
    this._totalSlow -= this._slow[index];
    this._requests[index] = 0;
    this._failures[index] = 0;
    this._slow[index] = 0;
  }

  _resetWindow() {
    this._epochs.fill(0);
    this._requests.fill(0);
    this._failures.fill(0);
    this._slow.fill(0);
    this._currentEpoch = -1;
    this._totalRequests = 0;
    this._totalFailures = 0;
    this._totalSlow = 0;
  }

  _index(epoch) {
    const value = epoch % this.bucketCount;
    return value < 0 ? value + this.bucketCount : value;
  }
}

function clamp(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(0, Math.min(1, number))
    : fallback;
}

export default CircuitBreaker;
