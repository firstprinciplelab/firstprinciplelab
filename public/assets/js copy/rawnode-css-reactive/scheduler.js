'use strict';

// resources/assets/js/rawnode-css-reactive/scheduler.js

const _microtask =
  (typeof queueMicrotask === "function")
    ? (fn) => queueMicrotask(fn)
    : (fn) => Promise.resolve().then(fn);

// Default: RAF when available, otherwise a small timeout.
// (Microtasks are great for batching, but dangerous for endless loops.)
let _schedule =
  (typeof requestAnimationFrame === "function")
    ? (fn) => requestAnimationFrame(fn)
    : (fn) => setTimeout(fn, 16);

export function configureScheduler(modeOrFn) {
  if (typeof modeOrFn === "function") {
    _schedule = modeOrFn;
    return;
  }

  // allow configureScheduler(16) as a timeout ms
  if (typeof modeOrFn === "number" && Number.isFinite(modeOrFn) && modeOrFn >= 0) {
    _schedule = (fn) => setTimeout(fn, modeOrFn);
    return;
  }

  if (modeOrFn === "microtask") {
    _schedule = _microtask;
    return;
  }

  if (modeOrFn === "raf" && typeof requestAnimationFrame === "function") {
    _schedule = (fn) => requestAnimationFrame(fn);
    return;
  }

  if (modeOrFn === "idle" && typeof requestIdleCallback === "function") {
    _schedule = (fn) => requestIdleCallback(fn, { timeout: 50 });
    return;
  }

  // fallback: safe timeout (not microtask)
  _schedule = (fn) => setTimeout(fn, 16);
}

export function schedule(fn) {
  _schedule(fn);
}


/**
 * Configure scheduler.
 *
 * Accepted forms:
 * - 'microtask'
 * - 'raf'
 * - 'idle'
 * - function(fn)
 */
export function configureScheduler(modeOrFn) {
  if (typeof modeOrFn === "function") {
    _schedule = modeOrFn;
    return;
  }

  if (modeOrFn === "raf" && typeof requestAnimationFrame === "function") {
    _schedule = (fn) => requestAnimationFrame(fn);
    return;
  }

  if (modeOrFn === "idle" && typeof requestIdleCallback === "function") {
    _schedule = (fn) => requestIdleCallback(fn, { timeout: 50 });
    return;
  }

  // fallback
  _schedule = (fn) => queueMicrotask(fn);
}

export function schedule(fn) {
  _schedule(fn);
}
