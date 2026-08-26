'use strict';

import { performance } from 'node:perf_hooks';
import { RawMongoAbortError, RawMongoTimeoutError } from '../errors.js';

const now = () => performance.now();

/**
 * Absolute operation deadline shared by server selection, checkout, socket I/O,
 * retries, cursors, change streams, transactions, and authentication.
 */
export class Deadline {
  constructor(options = {}) {
    this.startedAt = Number.isFinite(options.startedAt) ? options.startedAt : now();
    const explicit = Number(options.deadlineAt);
    const timeoutMS = Number(options.timeoutMS ?? options.timeoutMs ?? 0);
    this.deadlineAt = Number.isFinite(explicit)
      ? explicit
      : timeoutMS > 0 ? this.startedAt + timeoutMS : Number.POSITIVE_INFINITY;
    this.signal = options.signal || null;
    this.operationId = options.operationId || null;
  }

  static from(options = {}, fallbackTimeoutMS = 0) {
    if (options instanceof Deadline) return options;
    if (options.deadline instanceof Deadline) return options.deadline;
    return new Deadline({
      timeoutMS: options.timeoutMS ?? options.timeoutMs ?? fallbackTimeoutMS,
      deadlineAt: options.deadlineAt,
      signal: options.signal,
      operationId: options.operationId,
    });
  }

  get expired() { return this.signal?.aborted === true || (this.finite && now() >= this.deadlineAt); }
  get finite() { return Number.isFinite(this.deadlineAt); }
  get enabled() { return this.finite; }

  elapsedMS() { return Math.max(0, now() - this.startedAt); }

  remainingMS() {
    if (this.signal?.aborted) return 0;
    if (!this.finite) return 0;
    return Math.max(0, Math.ceil(this.deadlineAt - now()));
  }

  throwIfExpired(phase = 'operation', details = null) {
    if (this.signal?.aborted) {
      throw new RawMongoAbortError(`MongoDB ${phase} aborted`, {
        phase,
        operationId: this.operationId,
        delivery: 'notAdmitted',
        details: details || undefined,
      });
    }
    if (this.finite && now() >= this.deadlineAt) {
      throw new RawMongoTimeoutError(`MongoDB ${phase} exceeded its deadline`, {
        code: 'RAWMONGO_DEADLINE_EXCEEDED',
        phase,
        operationId: this.operationId,
        delivery: 'notAdmitted',
        retryable: false,
        details: details || undefined,
      });
    }
    return this;
  }

  assert(phase = 'operation', details = null) {
    return this.throwIfExpired(phase, details);
  }

  cap(timeoutMS = 0, options = {}) {
    const timeout = Number(timeoutMS);
    if (!Number.isFinite(timeout) || timeout <= 0) return this;
    const cappedAt = now() + timeout;
    return new Deadline({
      startedAt: this.startedAt,
      deadlineAt: this.finite ? Math.min(this.deadlineAt, cappedAt) : cappedAt,
      signal: options.signal || this.signal,
      operationId: options.operationId || this.operationId,
    });
  }

  child(timeoutMS = 0, options = {}) { return this.cap(timeoutMS, options); }

  phaseOptions(phaseOrOptions = 'operation', maybeOptions = {}) {
    const phase = typeof phaseOrOptions === 'string'
      ? phaseOrOptions
      : phaseOrOptions?.phase || maybeOptions?.phase || 'operation';
    const extra = typeof phaseOrOptions === 'object' && phaseOrOptions !== null
      ? phaseOrOptions
      : maybeOptions;

    this.throwIfExpired(phase, extra.details);
    const remaining = this.remainingMS();
    return {
      ...extra,
      deadline: this,
      deadlineAt: this.deadlineAt,
      signal: extra.signal || this.signal,
      ...(this.finite ? { timeoutMS: remaining } : {}),
      phase,
    };
  }

  toJSON() {
    return Object.freeze({
      operationId: this.operationId,
      finite: this.finite,
      deadlineAt: this.finite ? this.deadlineAt : null,
      elapsedMS: this.elapsedMS(),
      remainingMS: this.remainingMS(),
      aborted: this.signal?.aborted === true,
    });
  }
}

export function abortableSleep(ms, options = {}) {
  const deadline = Deadline.from(options);
  deadline.throwIfExpired(options.phase || 'backoff');
  const duration = deadline.finite ? Math.min(ms, deadline.remainingMS()) : ms;
  if (duration <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      deadline.signal?.removeEventListener?.('abort', onAbort);
      fn(value);
    };
    const onAbort = () => finish(reject, new RawMongoAbortError('MongoDB backoff aborted', {
      phase: options.phase || 'backoff', operationId: deadline.operationId,
    }));
    timer = setTimeout(() => finish(resolve), duration);
    timer.unref?.();
    deadline.signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

export { Deadline as OperationDeadline };
