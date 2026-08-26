'use strict';

import { HttpAbortError, HttpTimeoutError } from '../errors/index.js';

export class Deadline {
  constructor(timeoutMs = 0, options = {}) {
    this.startedAt = options.startedAt || Date.now();
    this.timeoutMs = Math.max(0, Number(timeoutMs) || 0);
    this.expiresAt = this.timeoutMs > 0 ? this.startedAt + this.timeoutMs : Number.POSITIVE_INFINITY;
  }
  remaining(now = Date.now()) { return this.expiresAt === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : Math.max(0, this.expiresAt - now); }
  expired(now = Date.now()) { return this.remaining(now) <= 0; }
  assert(phase = 'total') {
    if (this.expired()) throw new HttpTimeoutError(`HTTP ${phase} deadline exceeded.`, { phase, code: `HTTP_${String(phase).toUpperCase()}_TIMEOUT` });
  }
  cap(value) {
    const timeout = Math.max(0, Number(value) || 0);
    const remaining = this.remaining();
    if (remaining === Number.POSITIVE_INFINITY) return timeout;
    if (timeout === 0) return remaining;
    return Math.min(timeout, remaining);
  }
}

export function composeAbortSignal(signals = [], timeoutMs = 0, phase = 'total') {
  const controller = new AbortController();
  const cleanups = [];
  let timer = null;
  const abort = (reason) => {
    if (!controller.signal.aborted) controller.abort(reason);
  };
  for (const signal of signals.filter(Boolean)) {
    if (signal.aborted) abort(signal.reason instanceof Error ? signal.reason : new HttpAbortError('HTTP operation aborted.', { details: { reason: signal.reason ?? null } }));
    else {
      const handler = () => abort(signal.reason instanceof Error ? signal.reason : new HttpAbortError('HTTP operation aborted.', { details: { reason: signal.reason ?? null } }));
      signal.addEventListener('abort', handler, { once: true });
      cleanups.push(() => signal.removeEventListener('abort', handler));
    }
  }
  if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
    timer = setTimeout(() => abort(new HttpTimeoutError(`HTTP ${phase} timeout after ${timeoutMs}ms.`, { phase, code: `HTTP_${String(phase).toUpperCase()}_TIMEOUT` })), timeoutMs);
    timer.unref?.();
  }
  return {
    signal: controller.signal,
    abort,
    cleanup() {
      if (timer) clearTimeout(timer);
      timer = null;
      for (const cleanup of cleanups) cleanup();
    },
  };
}

export function abortableSleep(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(signal.reason instanceof Error ? signal.reason : new HttpAbortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); resolve(); }, ms);
    const onAbort = () => { cleanup(); reject(signal.reason instanceof Error ? signal.reason : new HttpAbortError()); };
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}
