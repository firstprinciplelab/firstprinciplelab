'use strict';

import { setTimeout as delayTimer } from 'node:timers/promises';

export async function delay(milliseconds, { signal } = {}) {
  if (!milliseconds || milliseconds <= 0) return;
  await delayTimer(milliseconds, undefined, { signal });
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function abortError(signal) {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  const error = new Error(reason == null ? 'Operation aborted.' : String(reason));
  error.name = 'AbortError';
  error.code = 'RNT_ABORTED';
  return error;
}

export async function withTimeout(task, milliseconds, options = {}) {
  if (typeof task !== 'function') throw new TypeError('withTimeout(task, milliseconds) requires a task function.');

  const timeoutMs = Number(milliseconds);
  const controller = options.controller instanceof AbortController ? options.controller : new AbortController();
  const external = options.signal;
  let externalAbort = null;

  if (external && external !== controller.signal) {
    if (external.aborted) controller.abort(external.reason);
    else {
      externalAbort = () => controller.abort(external.reason);
      external.addEventListener('abort', externalAbort, { once: true });
    }
  }

  if (controller.signal.aborted) {
    if (externalAbort) external.removeEventListener('abort', externalAbort);
    throw abortError(controller.signal);
  }

  let timer = null;
  let rejectAbort;
  const aborted = new Promise((_, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(abortError(controller.signal));
  controller.signal.addEventListener('abort', onAbort, { once: true });

  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      if (controller.signal.aborted) return;
      const error = options.errorFactory
        ? options.errorFactory(timeoutMs)
        : Object.assign(new Error(`Operation timed out after ${timeoutMs}ms`), { code: 'RNT_TIMEOUT' });
      controller.abort(error);
    }, timeoutMs);
  }

  try {
    return await Promise.race([
      Promise.resolve().then(() => task(controller.signal)),
      aborted,
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
    controller.signal.removeEventListener('abort', onAbort);
    if (externalAbort) external.removeEventListener('abort', externalAbort);
  }
}

export async function mapLimit(values, concurrency, mapper) {
  const list = Array.from(values || []);
  const output = new Array(list.length);
  let cursor = 0;
  const count = Math.max(1, Math.min(Number(concurrency) || 1, list.length || 1));
  await Promise.all(Array.from({ length: count }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= list.length) return;
      output[index] = await mapper(list[index], index);
    }
  }));
  return output;
}

export class AsyncQueue {
  constructor({ maxItems = Number.MAX_SAFE_INTEGER } = {}) {
    this.maxItems = maxItems;
    this.items = [];
    this.waiters = [];
    this.closed = false;
    this.error = null;
  }

  push(value) {
    if (this.closed) throw this.error || new Error('Queue is closed.');
    if (this.waiters.length) this.waiters.shift().resolve({ value, done: false });
    else {
      if (this.items.length >= this.maxItems) throw Object.assign(new Error('Queue capacity exceeded.'), { code: 'RNT_QUEUE_OVERFLOW' });
      this.items.push(value);
    }
  }

  close(error = null) {
    if (this.closed) return;
    this.closed = true;
    this.error = error;
    for (const waiter of this.waiters.splice(0)) {
      if (error) waiter.reject(error);
      else waiter.resolve({ value: undefined, done: true });
    }
  }

  [Symbol.asyncIterator]() { return this; }

  next() {
    if (this.items.length) return Promise.resolve({ value: this.items.shift(), done: false });
    if (this.closed) return this.error ? Promise.reject(this.error) : Promise.resolve({ value: undefined, done: true });
    const pending = deferred();
    this.waiters.push(pending);
    return pending.promise;
  }
}
