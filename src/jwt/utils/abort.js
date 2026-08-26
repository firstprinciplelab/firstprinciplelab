'use strict';

import { JWTTimeoutError } from './errors.js';

export function throwIfAborted(signal, operation = 'jwt') {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new JWTTimeoutError(`${operation} was aborted`, { operation, cause: reason });
}

export function createDeadline(options = {}, operation = 'jwt') {
  const parent = options.signal || null;
  const timeoutMs = Number.isFinite(options.deadlineMs)
    ? Math.max(0, Math.floor(options.deadlineMs))
    : Number.isFinite(options.timeout)
      ? Math.max(0, Math.floor(options.timeout))
      : 0;

  if (!timeoutMs && !parent) return { signal: undefined, cleanup() {} };

  const controller = new AbortController();
  let timer = null;
  let parentHandler = null;

  if (parent) {
    if (parent.aborted) controller.abort(parent.reason);
    else {
      parentHandler = () => controller.abort(parent.reason);
      parent.addEventListener('abort', parentHandler, { once: true });
    }
  }

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      controller.abort(new JWTTimeoutError(`${operation} exceeded ${timeoutMs}ms`, { operation }));
    }, timeoutMs);
    timer.unref?.();
  }

  return {
    signal: controller.signal,
    cleanup() {
      if (timer) clearTimeout(timer);
      if (parent && parentHandler) parent.removeEventListener('abort', parentHandler);
    },
  };
}

export function combineAbortSignals(signals = []) {
  const active = signals.filter(Boolean);
  if (active.length === 0) return { signal: undefined, cleanup() {} };
  if (active.length === 1) return { signal: active[0], cleanup() {} };

  const controller = new AbortController();
  const listeners = [];
  const abortFrom = (signal) => {
    if (!controller.signal.aborted) controller.abort(signal.reason);
  };

  for (const signal of active) {
    if (signal.aborted) {
      abortFrom(signal);
      break;
    }
    const listener = () => abortFrom(signal);
    listeners.push([signal, listener]);
    signal.addEventListener('abort', listener, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup() {
      for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener);
      listeners.length = 0;
    },
  };
}

export async function raceWithSignal(value, signal, operation = 'jwt') {
  throwIfAborted(signal, operation);
  const promise = Promise.resolve(value);
  if (!signal) return await promise;

  let onAbort;
  const abortPromise = new Promise((_, reject) => {
    onAbort = () => {
      const reason = signal.reason;
      reject(reason instanceof Error
        ? reason
        : new JWTTimeoutError(`${operation} was aborted`, { operation }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

  try {
    return await Promise.race([promise, abortPromise]);
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}
