'use strict';
import { setTimeout as delay } from 'node:timers/promises';
import { parseDurationMs } from '../fluent/Duration.js';
import { HelperOperationAbortedError, HelperOperationTimeoutError } from '../errors/HelperError.js';
export const DELIVERY_UNCERTAIN = new Set(['written', 'possiblyExecuted', 'outcomeUnknown', 'acknowledged']);
export function combineSignals(...signals) {
  const values = signals.flat().filter(Boolean); if (!values.length) return { signal: null, close() {} }; if (values.length === 1) return { signal: values[0], close() {} };
  const controller = new AbortController(); const listeners = new Map();
  const abort = (signal) => { if (!controller.signal.aborted) controller.abort(signal.reason); };
  for (const signal of values) { if (signal.aborted) { abort(signal); break; } const listener = () => abort(signal); signal.addEventListener('abort', listener, { once: true }); listeners.set(signal, listener); }
  return { signal: controller.signal, close() { for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener); listeners.clear(); } };
}
export async function sleep(value, options = {}) {
  const milliseconds = Math.max(0, parseDurationMs(value, Number(value) || 0, options));
  try { await delay(milliseconds, options.value, { signal: options.signal, ref: options.ref !== false }); return options.value; }
  catch (error) { if (error?.name === 'AbortError') throw options.signal?.reason instanceof Error ? options.signal.reason : new HelperOperationAbortedError('Sleep was aborted.', { cause: error }); throw error; }
}
export async function timeout(value, operation, options = {}) {
  const timeoutMs = Math.max(0, parseDurationMs(value, Number(value) || 0, options));
  if (typeof operation !== 'function') throw new TypeError('timeout() requires an operation callback so cancellation can be propagated.');
  const controller = new AbortController();
  const combined = combineSignals(options.signal, controller.signal);
  let timer = null;
  let onAbort = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new HelperOperationTimeoutError(
        options.message || `Operation exceeded ${timeoutMs}ms.`,
        { details: { timeoutMs } },
      );
      controller.abort(error);
      reject(error);
    }, timeoutMs);
    if (options.ref === false) timer.unref?.();
  });
  const abortPromise = new Promise((_, reject) => {
    if (!combined.signal) return;
    onAbort = () => reject(abortReason(combined.signal));
    if (combined.signal.aborted) onAbort();
    else combined.signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([
      Promise.resolve().then(() => {
        if (combined.signal?.aborted) throw abortReason(combined.signal);
        return operation(combined.signal);
      }),
      timeoutPromise,
      abortPromise,
    ]);
  } finally {
    clearTimeout(timer);
    if (onAbort) combined.signal?.removeEventListener?.('abort', onAbort);
    combined.close();
  }
}
export async function retry(operation, options = {}) {
  if (typeof operation !== 'function') throw new TypeError('retry() requires a callback.');
  const attempts = Math.max(1, Math.trunc(Number(options.attempts ?? options.times ?? 3) || 3)); const baseDelay = Math.max(0, parseDurationMs(options.delay ?? '25ms', 25)); const maximumDelay = Math.max(baseDelay, parseDurationMs(options.maxDelay ?? '5s', 5000)); const factor = Math.max(1, Number(options.factor ?? 2)); const jitter = Math.max(0, Math.min(1, Number(options.jitter ?? 0.2))); const deadlineAt = options.deadlineAt || (options.deadline ? Date.now() + parseDurationMs(options.deadline, 0) : null);
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : new HelperOperationAbortedError();
    if (deadlineAt && Date.now() >= deadlineAt) throw new HelperOperationTimeoutError('Retry deadline expired.', { details: { attempt, attempts } });
    try { return await operation({ attempt, attempts, signal: options.signal, deadlineAt }); }
    catch (error) {
      lastError = error; const delivery = error?.delivery || error?.details?.delivery; const uncertain = DELIVERY_UNCERTAIN.has(delivery); const safe = options.idempotent === true || options.retrySafe === true || options.retryUnsafe === true;
      if (uncertain && !safe) throw error;
      if (attempt >= attempts || (typeof options.when === 'function' && await options.when(error, attempt) !== true)) throw error;
      const computed = Math.min(maximumDelay, baseDelay * factor ** (attempt - 1)); const wait = Math.max(0, Math.round(computed * (1 + ((Math.random() * 2 - 1) * jitter)))); const remaining = deadlineAt ? deadlineAt - Date.now() : Infinity;
      if (remaining <= 0) throw new HelperOperationTimeoutError('Retry deadline expired.', { cause: error });
      await sleep(Math.min(wait, remaining), { signal: options.signal, ref: options.ref });
    }
  }
  throw lastError;
}
export function defer(callback, options = {}) { return new Promise((resolve, reject) => { const run = () => Promise.resolve().then(callback).then(resolve, reject); if (options.mode === 'immediate' && typeof setImmediate === 'function') setImmediate(run); else queueMicrotask(run); }); }
export function onceAsync(callback) { let promise = null; return (...args) => promise ||= Promise.resolve().then(() => callback(...args)); }

function abortReason(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : new HelperOperationAbortedError('Operation was aborted.', { details: { reason: signal?.reason ?? null } });
}
