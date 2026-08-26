'use strict';

import { RNFSDeadlineExceededError, RNFSOperationAbortedError } from '../errors.js';

function abortReason(signal, fallback = 'Filesystem operation aborted') {
  if (signal?.reason instanceof Error) return signal.reason;
  return new RNFSOperationAbortedError(fallback, {
    details: signal?.reason == null ? null : { reason: String(signal.reason) },
  });
}

export class OperationDeadline {
  constructor(options = {}) {
    this.startedAt = Number(options.startedAt || Date.now());
    const requestedDeadline = options.deadlineAt == null ? null : Number(options.deadlineAt);
    const requestedTimeout = options.timeoutMs == null ? null : Number(options.timeoutMs);
    this.deadlineAt = Number.isFinite(requestedDeadline)
      ? Math.max(this.startedAt, requestedDeadline)
      : Number.isFinite(requestedTimeout) && requestedTimeout > 0
        ? this.startedAt + requestedTimeout
        : null;
    this.controller = new AbortController();
    this.signal = this.controller.signal;
    this._listeners = [];
    this._timer = null;
    this._disposed = false;

    for (const signal of [options.signal, ...(options.signals || [])].filter(Boolean)) {
      this.link(signal);
    }

    if (this.deadlineAt != null && !this.signal.aborted) {
      const remaining = this.deadlineAt - Date.now();
      if (remaining <= 0) this.controller.abort(this._deadlineError());
      else {
        this._timer = setTimeout(() => this.controller.abort(this._deadlineError()), remaining);
      }
    }
  }

  static from(options = {}) {
    if (options instanceof OperationDeadline) return options;
    return new OperationDeadline(options);
  }

  link(signal) {
    if (!signal || signal === this.signal || this._disposed) return this;
    if (signal.aborted) {
      if (!this.signal.aborted) this.controller.abort(abortReason(signal));
      return this;
    }
    const onAbort = () => {
      if (!this.signal.aborted) this.controller.abort(abortReason(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    this._listeners.push([signal, onAbort]);
    return this;
  }

  remainingMs() {
    return this.deadlineAt == null ? Number.POSITIVE_INFINITY : Math.max(0, this.deadlineAt - Date.now());
  }

  throwIfAborted(phase = null) {
    if (!this.signal.aborted) return;
    const reason = this.signal.reason;
    if (reason instanceof Error) throw reason;
    throw new RNFSOperationAbortedError('Filesystem operation aborted', {
      details: phase ? { phase } : null,
    });
  }

  phaseOptions(phase, options = {}) {
    return {
      ...options,
      phase,
      signal: this.signal,
      timeoutMs: Number.isFinite(this.remainingMs()) ? this.remainingMs() : options.timeoutMs,
      deadlineAt: this.deadlineAt,
    };
  }

  abort(reason = null) {
    if (!this.signal.aborted) {
      this.controller.abort(reason instanceof Error ? reason : new RNFSOperationAbortedError(
        reason ? String(reason) : 'Filesystem operation aborted',
      ));
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    for (const [signal, listener] of this._listeners.splice(0)) {
      signal.removeEventListener('abort', listener);
    }
  }

  _deadlineError() {
    return new RNFSDeadlineExceededError('Filesystem operation deadline exceeded', {
      details: {
        startedAt: new Date(this.startedAt).toISOString(),
        deadlineAt: this.deadlineAt == null ? null : new Date(this.deadlineAt).toISOString(),
      },
    });
  }
}

export async function abortableSleep(ms, options = {}) {
  const duration = Math.max(0, Number(ms) || 0);
  const deadline = options.deadline instanceof OperationDeadline
    ? options.deadline
    : new OperationDeadline({ signal: options.signal, timeoutMs: options.timeoutMs });
  let timer;
  try {
    deadline.throwIfAborted(options.phase || 'sleep');
    await new Promise((resolve, reject) => {
      const onAbort = () => reject(abortReason(deadline.signal));
      deadline.signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        deadline.signal.removeEventListener('abort', onAbort);
        resolve();
      }, duration);
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (!(options.deadline instanceof OperationDeadline)) deadline.dispose();
  }
}

export default OperationDeadline;
