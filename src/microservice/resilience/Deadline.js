'use strict';

import { DeadlineExceededError } from '../errors/MicroserviceError.js';
import { deadlineScheduler } from './DeadlineScheduler.js';

export class Deadline {
  constructor(input = {}, options = {}) {
    const now = Number(options.now || Date.now());
    const timeoutMs = typeof input === 'number'
      ? input
      : Number(input.timeoutMs || options.timeoutMs || 15_000);
    this.deadlineAt = Number(
      typeof input === 'object' && input.deadlineAt
        ? input.deadlineAt
        : now + timeoutMs,
    );
    this.controller = new AbortController();
    this.parent = typeof input === 'object' ? input.signal : options.signal;
    this.cancelScheduled = null;
    this.onParentAbort = null;

    if (this.parent?.aborted) this.controller.abort(this.parent.reason);
    else if (this.parent) {
      this.onParentAbort = () => this.controller.abort(this.parent.reason);
      this.parent.addEventListener('abort', this.onParentAbort, { once: true });
    }

    const remaining = this.remainingMs(now);
    if (remaining <= 0) this.controller.abort(new DeadlineExceededError());
    else {
      this.cancelScheduled = deadlineScheduler().schedule(
        this.deadlineAt,
        () => this.controller.abort(new DeadlineExceededError()),
      );
    }
  }

  get signal() { return this.controller.signal; }
  remainingMs(now = Date.now()) { return Math.max(0, this.deadlineAt - now); }
  throwIfExpired() {
    if (this.signal.aborted || this.remainingMs() <= 0) {
      throw this.signal.reason instanceof Error
        ? this.signal.reason
        : new DeadlineExceededError();
    }
  }
  child(timeoutMs) {
    return new Deadline({
      deadlineAt: Math.min(
        this.deadlineAt,
        Date.now() + Math.max(1, Number(timeoutMs) || this.remainingMs()),
      ),
      signal: this.signal,
    });
  }
  close() {
    this.cancelScheduled?.();
    this.cancelScheduled = null;
    this.parent?.removeEventListener?.('abort', this.onParentAbort);
    this.onParentAbort = null;
  }
  async [Symbol.asyncDispose]() { this.close(); }
}

export default Deadline;
