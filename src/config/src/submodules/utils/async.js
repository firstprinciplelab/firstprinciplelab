'use strict';
import { err } from "./errors.js";

// moved import for { err }

function withTimeout(promiseOrFn, ms, opts) {
  const message = (opts && opts.message) || `Operation timed out after ${ms}ms`;
  const isFn = typeof promiseOrFn === 'function';
  const p = isFn ? promiseOrFn() : promiseOrFn;
  if (!p || typeof p.then !== 'function') throw err('ERR_TIMEOUT_ARG', 'withTimeout expects a Promise or function returning a Promise');
  let to;
  const timeout = new Promise((_, reject) => {
    to = setTimeout(() => reject(err('ERR_TIMEOUT', message)), ms);
    if (typeof to.unref === 'function') to.unref();
  });
  return Promise.race([p.finally(() => clearTimeout(to)), timeout]);
}

function withAbort(signal, executor) {
  if (!signal || typeof signal.aborted === 'undefined') {
    throw err('ERR_ABORT_SIGNAL', 'withAbort expects an AbortSignal');
  }
  if (typeof executor !== 'function') throw err('ERR_ABORT_EXEC', 'withAbort expects an executor function');

  if (signal.aborted === true) {
    return Promise.reject(err('ERR_ABORTED', 'Operation aborted'));
  }
  let abortHandler;
  return new Promise((resolve, reject) => {
    abortHandler = () => reject(err('ERR_ABORTED', 'Operation aborted'));
    signal.addEventListener('abort', abortHandler, { once: true });
    Promise.resolve().then(() => executor(resolve, reject, signal)).catch(reject);
  }).finally(() => {
    signal.removeEventListener('abort', abortHandler);
  });
}

function debounce(fn, ms, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const leading = options.leading === true;
  const trailing = options.trailing !== false;
  let timer = null;
  let lastArgs = null;
  let lastThis = null;
  let leadingCalled = false;

  return function debounced() {
    lastArgs = arguments;
    lastThis = this;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    } else if (leading === true && leadingCalled === false) {
      leadingCalled = true;
      fn.apply(lastThis, lastArgs);
    }
    timer = setTimeout(() => {
      timer = null;
      if (trailing === true) fn.apply(lastThis, lastArgs);
      leadingCalled = false;
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
  };
}

function throttle(fn, ms) {
  let last = 0;
  let timer = null;
  let pendingArgs = null;
  let pendingThis = null;

  return function throttled() {
    const now = Date.now();
    const remaining = ms - (now - last);
    if (remaining <= 0) {
      last = now;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      return fn.apply(this, arguments);
    }
    pendingArgs = arguments;
    pendingThis = this;
    if (timer === null) {
      timer = setTimeout(() => {
        last = Date.now();
        timer = null;
        fn.apply(pendingThis, pendingArgs);
        pendingArgs = null; pendingThis = null;
      }, remaining);
      if (typeof timer.unref === 'function') timer.unref();
    }
  };
}

function pQueue(opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const concurrency = Number.isInteger(options.concurrency) && options.concurrency > 0 ? options.concurrency : 4;
  const maxQueue = Number.isInteger(options.maxQueue) && options.maxQueue >= 0 ? options.maxQueue : 1024;
  const onDrop = typeof options.onDrop === 'function' ? options.onDrop : () => {};
  const keyFn = typeof options.keyFn === 'function' ? options.keyFn : null;

  let active = 0;
  const queue = [];
  const keyed = new Map(); // key -> last queued index

  function _runNext() {
    if (active >= concurrency) return;
    const job = queue.shift();
    if (!job) return;
    if (job.key !== null) keyed.delete(job.key);
    active += 1;
    Promise.resolve()
      .then(() => job.fn())
      .then((res) => job.resolve(res), (e) => job.reject(e))
      .finally(() => {
        active -= 1;
        _runNext();
      });
  }

  function add(fn, key) {
    if (typeof fn !== 'function') return Promise.reject(err('ERR_QUEUE_TYPE', 'pQueue.add expects a function'));
    const k = keyFn ? keyFn(key) : (key !== undefined ? key : null);

    // coalesce by key: drop if a job with same key is queued (not running)
    if (k !== null && keyed.has(k) === true) {
      onDrop({ reason: 'coalesced', key: k });
      return Promise.reject(err('ERR_QUEUE_COALESCE', 'Task coalesced by key', { key: k }));
    }

    if (queue.length >= maxQueue) {
      onDrop({ reason: 'maxQueue', key: k });
      return Promise.reject(err('ERR_QUEUE_FULL', 'Queue capacity reached', { maxQueue }));
    }

    return new Promise((resolve, reject) => {
      const job = { fn, resolve, reject, key: k };
      queue.push(job);
      if (k !== null) keyed.set(k, queue.length - 1);
      _runNext();
    });
  }

  function size() { return queue.length; }
  function pending() { return active; }
  function clear() { queue.length = 0; keyed.clear(); }

  return { add, size, pending, clear };
}

export default { withTimeout, withAbort, debounce, throttle, pQueue };
export  { withTimeout, withAbort, debounce, throttle, pQueue };


